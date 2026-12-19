import { describe, expect, it, vi } from 'vitest'
import { LlmError } from '@deepseek-ai/dsh-llm'
import { NeuralwattAdapter, buildRetryPolicy } from '../src/host/adapter.ts'
import type { AccountService } from '../src/host/accounts.ts'
import type { ModelCatalog } from '../src/host/catalog.ts'
import type { HttpTransport } from '../src/host/http.ts'
import type { UsageLedger } from '../src/host/usage.ts'
import type { UsageRecord } from '../src/shared/types.ts'
import { makeConfig, sampleModel } from './support/fixtures.ts'

function sseResponse(events: unknown[]): Response {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const event of events) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
      controller.enqueue(encoder.encode('data: [DONE]\n\n'))
      controller.close()
    },
  })
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

const successEvents = [
  { choices: [{ index: 0, delta: { reasoning_content: 'Let me think. ' }, finish_reason: null }] },
  { choices: [{ index: 0, delta: { content: 'Hello ' }, finish_reason: null }] },
  { choices: [{ index: 0, delta: { content: 'world' }, finish_reason: null }] },
  {
    choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
    usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120, prompt_tokens_details: { cached_tokens: 40 } },
    energy: { energy_joules: 12.5, energy_kwh: 0.00000347, measurement_available: true },
  },
]

function harness(response: (url: string, init: RequestInit) => Promise<Response> | Response, patch: Parameters<typeof makeConfig>[0] = {}) {
  const records: UsageRecord[] = []
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => response(url, init))
  const config = makeConfig({ transport: 'http', baseURL: 'https://api.test/v1', ...patch })
  const accounts = {
    candidateOrder: vi.fn((sessionId?: string) => config.accounts.filter(a => a.enabled).map(a => a.id)),
    bindSession: vi.fn(),
    markUsed: vi.fn(),
    refreshQuota: vi.fn(),
  }
  const catalog = {
    getSnapshot: () => ({ models: [sampleModel], fetchedAt: Date.now(), stale: false }),
    enabledModels: () => [sampleModel].filter(m => config.modelVisibility[m.id] !== false),
    ensureFresh: vi.fn(async () => {}),
    invalidate: vi.fn(),
  }
  const adapter = new NeuralwattAdapter({
    config: () => config,
    http: { fetch: fetchMock } as unknown as HttpTransport,
    accounts: accounts as unknown as AccountService,
    catalog: catalog as unknown as ModelCatalog,
    usage: { record: (record: UsageRecord) => records.push(record) } as unknown as UsageLedger,
    resolveKey: async ref => `sk-test-${ref}`,
  })
  return { adapter, fetchMock, records, accounts, catalog, config }
}

async function collect(adapter: NeuralwattAdapter, options: Record<string, unknown> = {}) {
  const chunks = []
  for await (const chunk of adapter.stream({
    provider: 'neuralwatt', model: 'deepseek-v4.1-flash', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } }],
    sessionId: 'session-1', reasoningEffort: 'high', maxTokens: 100, ...options,
  } as never)) chunks.push(chunk)
  return chunks
}

describe('NeuralwattAdapter', () => {
  it('streams an SSE chat completion into DSH chunks and records usage', async () => {
    const { adapter, fetchMock, records, accounts } = harness(() => sseResponse(successEvents))
    const chunks = await collect(adapter)
    expect(chunks.map(c => c.type)).toEqual([
      'block-start', 'reasoning-delta', 'block-end', 'block-start', 'text-delta', 'text-delta', 'block-end', 'usage', 'finish',
    ])
    expect(chunks.at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
    expect(chunks.at(-2)).toEqual({ type: 'usage', usage: { inputTokens: 60, outputTokens: 20, cacheReadTokens: 40, totalTokens: 120 } })
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://api.test/v1/chat/completions')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk-test-DSH_NEURALWATT_ACCOUNT_ACC1')
    const body = JSON.parse(String(init.body))
    expect(body.model).toBe('deepseek-v4.1-flash')
    expect(body.stream).toBe(true)
    expect(body.max_tokens).toBe(100)
    expect(body.reasoning_effort).toBe('high')
    expect(records).toHaveLength(1)
    const rec = records[0]!
    expect(rec).toMatchObject({ accountId: 'acc1', accountName: 'Main Account', model: 'deepseek-v4.1-flash', inputTokens: 60, outputTokens: 20, cachedTokens: 40, energyKwh: 0.00000347, energyJoules: 12.5, finishReason: 'stop' })
    expect(rec.costUsd).toBeCloseTo((60 * 0.15 + 40 * 0.015 + 20 * 0.6) / 1_000_000)
    expect(rec.durationMs).toBeGreaterThanOrEqual(0)
    expect(accounts.bindSession).toHaveBeenCalledWith('session-1', 'acc1')
    expect(accounts.markUsed).toHaveBeenCalledWith('acc1')
  })

  it('fails over to the next account on HTTP 429 before any output', async () => {
    let call = 0
    const { adapter, records, accounts } = harness(() => {
      call++
      if (call === 1) return new Response('{"error":{"message":"rate limited"}}', { status: 429, headers: { 'retry-after': '2' } })
      return sseResponse(successEvents)
    }, {
      accounts: [
        { id: 'acc1', name: 'First', apiKeyEnv: 'KEY_1', enabled: true },
        { id: 'acc2', name: 'Second', apiKeyEnv: 'KEY_2', enabled: true },
      ],
      knownModelIds: ['deepseek-v4.1-flash'],
    })
    const chunks = await collect(adapter)
    expect(chunks.at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
    expect(call).toBe(2)
    expect(accounts.bindSession).toHaveBeenCalledWith('session-1', 'acc2')
    expect(records[0]!.accountId).toBe('acc2')
  })

  it('surfaces AUTH with HTTP status when the only account is rejected', async () => {
    const { adapter } = harness(() => new Response('{"error":{"message":"bad key"}}', { status: 401 }))
    const attempt = (async () => { for await (const _ of adapter.stream({ provider: 'neuralwatt', model: 'deepseek-v4.1-flash', messages: [] } as never)) { /* noop */ } })()
    await expect(attempt).rejects.toMatchObject({ name: 'LlmError', code: 'AUTH', failure: { status: 401 } })
    try { await attempt } catch (error) { expect(error).toBeInstanceOf(LlmError) }
  })

  it('maps 402 to QUOTA and 400 context errors to CONTEXT_WINDOW_EXCEEDED', async () => {
    const quota = harness(() => new Response('{"error":{"message":"insufficient credits"}}', { status: 402 }))
    await expect(collect(quota.adapter)).rejects.toMatchObject({ code: 'QUOTA', failure: { status: 402 } })
    const context = harness(() => new Response('{"error":{"message":"maximum context length exceeded"}}', { status: 400 }))
    await expect(collect(context.adapter)).rejects.toMatchObject({ code: 'CONTEXT_WINDOW_EXCEEDED' })
  })

  it('throws EMPTY_RESPONSE when the stream finishes without content', async () => {
    const { adapter } = harness(() => sseResponse([{ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]))
    await expect(collect(adapter)).rejects.toMatchObject({ code: 'EMPTY_RESPONSE' })
  })

  it('falls back to SSE when the WebSocket transport cannot connect, then remembers', async () => {
    const { adapter, fetchMock } = harness(() => sseResponse(successEvents), { transport: 'websocket', baseURL: 'http://127.0.0.1:1/v1' })
    const first = await collect(adapter)
    expect(first.at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await collect(adapter)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('lists only enabled models and resolves model metadata', async () => {
    const { adapter } = harness(() => sseResponse([]), { modelVisibility: { 'deepseek-v4.1-flash': false } })
    expect(await adapter.listModels('neuralwatt')).toEqual([])
    const resolved = await adapter.resolveModel('neuralwatt', 'deepseek-v4.1-flash')
    expect(resolved).toMatchObject({ provider: 'neuralwatt', id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', context: { contextWindow: 1048560 }, inputModalities: ['text', 'image'] })
    expect(resolved.reasoning?.efforts.map(e => String(e.id))).toEqual(['max', 'xhigh', 'high', 'low', 'none'])
    expect(String(resolved.reasoning?.defaultEffort)).toBe('high')
  })

  it('builds normal and always retry policies from settings', () => {
    expect(buildRetryPolicy({ retryMode: 'normal', maxRetries: 3, maxRetryDelayMs: 30000 })).toMatchObject({ mode: 'normal', maxRetries: 3, backoff: { maxDelayMs: 30000 } })
    const always = buildRetryPolicy({ retryMode: 'always', maxRetries: 3, maxRetryDelayMs: 200 })
    expect(always.mode).toBe('always')
    expect(always.backoff).toMatchObject({ initialDelayMs: 200, maxDelayMs: 200 })
    const { adapter } = harness(() => sseResponse([]), { retryMode: 'normal', maxRetries: 7, maxRetryDelayMs: 12345 })
    const policy = adapter.providerRetryPolicy('neuralwatt')
    expect(policy).toMatchObject({ mode: 'normal', maxRetries: 7, maxDelayMs: 12345 })
  })
})
