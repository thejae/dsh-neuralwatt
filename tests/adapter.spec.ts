import { afterEach, describe, expect, it, vi } from 'vitest'
import { LlmError } from '@deepseek-ai/dsh-llm'
import { NeuralwattAdapter, buildRetryPolicy } from '../src/host/adapter.ts'
import type { AccountService } from '../src/host/accounts.ts'
import type { ModelCatalog } from '../src/host/catalog.ts'
import type { HttpTransport } from '../src/host/http.ts'
import type { UsageLedger } from '../src/host/usage.ts'
import type { UsageRecord } from '../src/shared/types.ts'
import { makeConfig, sampleModel } from './support/fixtures.ts'

function sseResponse(events: unknown[], commentsBeforeDone: string[] = [], requestId?: string): Response {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const event of events) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
      for (const comment of commentsBeforeDone) controller.enqueue(encoder.encode(`${comment}\n\n`))
      controller.enqueue(encoder.encode('data: [DONE]\n\n'))
      controller.close()
    },
  })
  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'text/event-stream', ...(requestId ? { 'x-request-id': requestId } : {}) },
  })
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

function harness(
  response: (url: string, init: RequestInit) => Promise<Response> | Response,
  patch: Parameters<typeof makeConfig>[0] = {},
  now?: () => number,
) {
  const records: UsageRecord[] = []
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => response(url, init))
  const onUsage = vi.fn()
  const usage = {
    record: (record: UsageRecord) => records.push(record),
    addEnergy: vi.fn((record: UsageRecord, energy: { energyKwh: number; energyJoules: number }) => {
      if (!records.includes(record)) return false
      record.energyKwh = energy.energyKwh
      record.energyJoules = energy.energyJoules
      return true
    }),
  }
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
    usage: usage as unknown as UsageLedger,
    resolveKey: async ref => `sk-test-${ref}`,
    onUsage,
    ...(now ? { now } : {}),
  })
  return { adapter, fetchMock, records, accounts, catalog, config, usage, onUsage }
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
  afterEach(() => {
    vi.useRealTimers()
  })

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
    expect(rec.ttftMs).toBeGreaterThanOrEqual(0)
    expect(rec.durationMs).toBeGreaterThanOrEqual(rec.ttftMs ?? 0)
    if (rec.decodeMs !== undefined) expect(rec.durationMs).toBeGreaterThanOrEqual((rec.ttftMs ?? 0) + rec.decodeMs)
    expect(accounts.bindSession).toHaveBeenCalledWith('session-1', 'acc1')
    expect(accounts.markUsed).toHaveBeenCalledWith('acc1')
  })

  it('records energy from the SSE comment sent before [DONE]', async () => {
    const events = successEvents.map(({ energy: _inlineEnergy, ...event }) => event)
    const { adapter, records } = harness(() => sseResponse(events, [
      ': energy {"energy_joules":12.5,"energy_kwh":0.00000347,"measurement_available":true}',
      ': cost {"request_cost_usd":0.0000347,"cache_savings_usd":0.001}',
    ]))
    const chunks = await collect(adapter)
    expect(chunks.at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({ energyJoules: 12.5, energyKwh: 0.00000347 })
  })

  it('recovers energy from per-request usage when the stream has no energy telemetry', async () => {
    vi.useFakeTimers()
    const events = successEvents.map(({ energy: _inlineEnergy, ...event }) => event)
    const { adapter, fetchMock, records, onUsage } = harness(url => {
      if (url.includes('/usage/requests')) {
        return new Response(JSON.stringify({
          requests: [{ request_id: 'req-123', energy_kwh: 0.000048547, energy_joules: 174.76872 }],
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return sseResponse(events, [], 'req-123')
    })
    await collect(adapter)
    expect(records).toHaveLength(1)
    expect(records[0]!.energyKwh).toBeUndefined()
    expect(records[0]!.energyJoules).toBeUndefined()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    onUsage.mockClear()

    await vi.advanceTimersByTimeAsync(2_500)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [usageUrl, usageInit] = fetchMock.mock.calls[1]!
    expect(usageUrl).toContain('https://api.test/v1/usage/requests?start_date=')
    expect(usageUrl).toContain('limit=200')
    expect(usageInit.method).toBe('GET')
    expect((usageInit.headers as Record<string, string>).Authorization).toBe('Bearer sk-test-DSH_NEURALWATT_ACCOUNT_ACC1')
    expect(records[0]).toMatchObject({ energyKwh: 0.000048547, energyJoules: 174.76872 })
    expect(records[0]!.costUsd).toBeCloseTo((60 * 0.15 + 40 * 0.015 + 20 * 0.6) / 1_000_000)
    expect(onUsage).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    adapter.dispose()
  })

  it('does not query usage when the stream already reported measured energy', async () => {
    vi.useFakeTimers()
    const { adapter, fetchMock, records } = harness(() => sseResponse(successEvents, [], 'req-inline'))
    await collect(adapter)
    expect(records[0]).toMatchObject({ energyKwh: 0.00000347, energyJoules: 12.5 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    adapter.dispose()
  })

  it('retries until the usage row appears and coalesces lookup pacing', async () => {
    vi.useFakeTimers()
    const events = successEvents.map(({ energy: _inlineEnergy, ...event }) => event)
    let lookups = 0
    const { adapter, fetchMock, records, onUsage } = harness(url => {
      if (url.includes('/usage/requests')) {
        lookups += 1
        return new Response(JSON.stringify({
          requests: lookups === 1 ? [] : [{ request_id: 'req-456', energy_kwh: 0.0000123, energy_joules: 44.28 }],
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return sseResponse(events, [], 'req-456')
    })
    await collect(adapter)
    onUsage.mockClear()
    await vi.advanceTimersByTimeAsync(2_500)
    expect(lookups).toBe(1)
    expect(records[0]!.energyKwh).toBeUndefined()
    // The first successful but empty lookup backs off for four seconds.
    await vi.advanceTimersByTimeAsync(3_500)
    expect(lookups).toBe(1)
    await vi.advanceTimersByTimeAsync(500)
    expect(lookups).toBe(2)
    expect(records[0]).toMatchObject({ energyKwh: 0.0000123, energyJoules: 44.28 })
    expect(onUsage).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(lookups).toBe(2)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    adapter.dispose()
  })

  it('stops asking when per-request usage is not enabled for the account', async () => {
    vi.useFakeTimers()
    const events = successEvents.map(({ energy: _inlineEnergy, ...event }) => event)
    const { adapter, fetchMock, records } = harness(url => {
      if (url.includes('/usage/requests')) return new Response('{"detail":"Not found"}', { status: 404 })
      return sseResponse(events, [], 'req-404')
    })
    await collect(adapter)
    expect(records[0]!.energyKwh).toBeUndefined()
    await vi.advanceTimersByTimeAsync(2_500)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    adapter.dispose()
  })

  it('honours Retry-After from the shared usage API', async () => {
    vi.useFakeTimers()
    const events = successEvents.map(({ energy: _inlineEnergy, ...event }) => event)
    let lookups = 0
    const { adapter, records } = harness(url => {
      if (url.includes('/usage/requests')) {
        lookups += 1
        if (lookups === 1) return new Response('{"detail":"Rate limit exceeded"}', { status: 429, headers: { 'retry-after': '5' } })
        return new Response(JSON.stringify({
          requests: [{ request_id: 'req-429', energy_kwh: 0.000004, energy_joules: 14.4 }],
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return sseResponse(events, [], 'req-429')
    })
    await collect(adapter)
    await vi.advanceTimersByTimeAsync(2_500)
    expect(lookups).toBe(1)
    await vi.advanceTimersByTimeAsync(4_000)
    expect(lookups).toBe(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(lookups).toBe(2)
    expect(records[0]).toMatchObject({ energyKwh: 0.000004, energyJoules: 14.4 })
    adapter.dispose()
  })

  it('measures end-to-end time from request send to last token and decode time between first and last chunk', async () => {
    const encoder = new TextEncoder()
    let controller!: ReadableStreamDefaultController<Uint8Array>
    const body = new ReadableStream<Uint8Array>({ start(c) { controller = c } })
    const send = (event: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
    let clock = 1_000
    const { adapter, fetchMock, records } = harness(
      () => new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
      {},
      () => clock,
    )
    const iterator = adapter.stream({
      provider: 'neuralwatt', model: 'deepseek-v4.1-flash', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } }],
      sessionId: 'session-1', reasoningEffort: 'high', maxTokens: 100,
    } as never)[Symbol.asyncIterator]()
    const until = async (type: string) => {
      for (;;) {
        const next = await iterator.next()
        if (next.done) throw new Error(`stream ended before ${type}`)
        if (next.value.type === type) return next.value
      }
    }
    let settled = false
    const pending = until('reasoning-delta').then(value => { settled = true; return value })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    // Time passes before the first generated token; a role-only frame is not a token.
    clock = 1_200
    send({ choices: [{ index: 0, delta: { role: 'assistant' }, finish_reason: null }] })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(settled).toBe(false)
    clock = 1_400
    send({ choices: [{ index: 0, delta: { reasoning_content: 'Think. ' }, finish_reason: null }] })
    await pending

    clock = 1_900
    send({ choices: [{ index: 0, delta: { content: 'Hello ' }, finish_reason: null }] })
    await until('text-delta')
    clock = 2_100
    send({ choices: [{ index: 0, delta: { content: 'world' }, finish_reason: null }] })
    await until('text-delta')
    // The trailing usage/finish frame and stream close happen well after the last token.
    clock = 3_000
    send({
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
      usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
    })
    clock = 3_500
    controller.enqueue(encoder.encode('data: [DONE]\n\n'))
    controller.close()
    await until('finish')

    expect(records).toHaveLength(1)
    const rec = records[0]!
    // Sent at 1000. First token (reasoning) at 1400 → TTFT 400 ms.
    // Last token at 2100 → decode window 700 ms, end-to-end duration 1100 ms.
    // The role-only frame at 1200 and the trailing frames at 3000–3500 do not count.
    expect(rec.outputTokens).toBe(20)
    expect(rec.ttftMs).toBe(400)
    expect(rec.decodeMs).toBe(700)
    expect(rec.durationMs).toBe(1100)
    expect(rec.durationMs).toBe((rec.ttftMs ?? 0) + (rec.decodeMs ?? 0))
  })

  it('records end-to-end duration but no decode window for a non-streamed JSON response', async () => {
    let clock = 5_000
    const json = {
      id: 'chatcmpl-1',
      choices: [{ index: 0, message: { role: 'assistant', content: 'Hello world' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 },
    }
    const { adapter, records } = harness(
      () => {
        // The request was sent at t = 5000; the complete response arrives at t = 6250.
        clock = 6_250
        return new Response(JSON.stringify(json), { status: 200, headers: { 'content-type': 'application/json' } })
      },
      {},
      () => clock,
    )
    await collect(adapter)
    expect(records).toHaveLength(1)
    const rec = records[0]!
    expect(rec.outputTokens).toBe(8)
    expect(rec.durationMs).toBe(1_250)
    expect(rec.ttftMs).toBeUndefined()
    expect(rec.decodeMs).toBeUndefined()
  })

  it('omits the decode window when all tokens arrive in a short burst', async () => {
    const encoder = new TextEncoder()
    let controller!: ReadableStreamDefaultController<Uint8Array>
    const body = new ReadableStream<Uint8Array>({ start(c) { controller = c } })
    const send = (event: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
    let clock = 10_000
    const { adapter, fetchMock, records } = harness(
      () => new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
      {},
      () => clock,
    )
    const iterator = adapter.stream({
      provider: 'neuralwatt', model: 'deepseek-v4.1-flash', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } }],
      sessionId: 'session-1', reasoningEffort: 'high', maxTokens: 100,
    } as never)[Symbol.asyncIterator]()
    const until = async (type: string) => {
      for (;;) {
        const next = await iterator.next()
        if (next.done) throw new Error(`stream ended before ${type}`)
        if (next.value.type === type) return next.value
      }
    }
    const first = until('text-delta')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    clock = 10_500
    send({ choices: [{ index: 0, delta: { content: 'a' }, finish_reason: null }] })
    await first
    clock = 10_502
    send({ choices: [{ index: 0, delta: { content: 'b' }, finish_reason: null }] })
    await until('text-delta')
    clock = 10_600
    send({
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
    })
    controller.enqueue(encoder.encode('data: [DONE]\n\n'))
    controller.close()
    await until('finish')

    expect(records).toHaveLength(1)
    const rec = records[0]!
    expect(rec.outputTokens).toBe(2)
    expect(rec.ttftMs).toBe(500)
    expect(rec.decodeMs).toBeUndefined()
    expect(rec.durationMs).toBe(502)
  })

  it('keeps usage telemetry separate when two streams overlap', async () => {
    const encoder = new TextEncoder()
    const streams: Array<{ response: Response; send: (event: unknown) => void; end: () => void }> = []
    for (let i = 0; i < 2; i++) {
      let controller!: ReadableStreamDefaultController<Uint8Array>
      const body = new ReadableStream<Uint8Array>({ start(c) { controller = c } })
      streams.push({
        response: new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
        send: event => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)),
        end: () => { controller.enqueue(encoder.encode('data: [DONE]\n\n')); controller.close() },
      })
    }
    const { adapter, fetchMock, records } = harness(() => streams[fetchMock.mock.calls.length - 1]!.response)

    const first = collect(adapter, { sessionId: 'session-a' })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const second = collect(adapter, { sessionId: 'session-b' })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))

    // Finish the first stream while the second one still has no telemetry.
    streams[0]!.send({ choices: [{ index: 0, delta: { content: 'first' }, finish_reason: null }] })
    streams[0]!.send({
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
    })
    streams[0]!.end()
    await first

    streams[1]!.send({ choices: [{ index: 0, delta: { content: 'second' }, finish_reason: null }] })
    streams[1]!.send({
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
      usage: { prompt_tokens: 20, completion_tokens: 7, total_tokens: 27 },
    })
    streams[1]!.end()
    await second

    expect(records).toHaveLength(2)
    expect(records[0]).toMatchObject({ inputTokens: 10, outputTokens: 4, cachedTokens: 0, finishReason: 'stop' })
    expect(records[1]).toMatchObject({ inputTokens: 20, outputTokens: 7, cachedTokens: 0, finishReason: 'stop' })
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

  it('honors a Retry-After longer than the configured max on the next attempt', async () => {
    vi.useFakeTimers()
    const html = '<!DOCTYPE html><html><head><title>neuralwatt.com | 520: Web server is returning an unknown error</title></head></html>'
    let calls = 0
    const { adapter } = harness(
      () => {
        calls += 1
        return calls === 1
          ? new Response(html, { status: 520, headers: { 'retry-after': '60' } })
          : sseResponse(successEvents)
      },
      { retryMode: 'normal', maxRetries: 5, maxRetryDelayMs: 30000 },
    )
    const policy = adapter.providerRetryPolicy('neuralwatt')
    expect(policy).toMatchObject({ mode: 'normal', maxDelayMs: 2_147_483_647 })
    expect(policy?.mode === 'normal' ? policy.retryableCodes : []).toContain('SERVER')
    await expect(collect(adapter)).rejects.toMatchObject({
      code: 'SERVER', failure: { status: 520, providerRetryAfterMs: 60000 },
    })
    // DSH waits the full server-requested delay itself.
    await vi.advanceTimersByTimeAsync(60_000)
    expect((await collect(adapter)).at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
    expect(calls).toBe(2)
    const withinLimit = harness(() => new Response('{"error":{"message":"rate limited"}}', { status: 429, headers: { 'retry-after': '2' } }))
    await expect(collect(withinLimit.adapter)).rejects.toMatchObject({
      code: 'RATE_LIMIT', failure: { status: 429, providerRetryAfterMs: 2000 },
    })
  })

  it('defers the remainder of a Retry-After beyond the always-mode policy ceiling', async () => {
    vi.useFakeTimers()
    const html = '<!DOCTYPE html><html><head><title>520</title></head></html>'
    let calls = 0
    const { adapter } = harness(
      () => {
        calls += 1
        return calls === 1
          ? new Response(html, { status: 520, headers: { 'retry-after': '60' } })
          : sseResponse(successEvents)
      },
      { retryMode: 'always', maxRetryDelayMs: 30000 },
    )
    await expect(collect(adapter)).rejects.toMatchObject({
      code: 'SERVER', failure: { status: 520, providerRetryAfterMs: 30000 },
    })
    // DSH schedules the retry after the reported ceiling (30s).
    await vi.advanceTimersByTimeAsync(30_000)
    const retry = collect(adapter)
    await vi.advanceTimersByTimeAsync(29_999)
    expect(calls).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    expect((await retry).at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
    expect(calls).toBe(2)
  })

  it('cancels a deferred Retry-After wait when the caller aborts', async () => {
    vi.useFakeTimers()
    const html = '<!DOCTYPE html><html><head><title>520</title></head></html>'
    let calls = 0
    const { adapter } = harness(
      () => {
        calls += 1
        return new Response(html, { status: 520, headers: { 'retry-after': '60' } })
      },
      { retryMode: 'always', maxRetryDelayMs: 30000 },
    )
    await expect(collect(adapter)).rejects.toMatchObject({ code: 'SERVER' })
    const controller = new AbortController()
    const retry = collect(adapter, { signal: controller.signal })
    await vi.advanceTimersByTimeAsync(5_000)
    controller.abort()
    await expect(retry).rejects.toMatchObject({ code: 'ABORTED' })
    expect(calls).toBe(1)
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
    expect(buildRetryPolicy({ retryMode: 'normal', maxRetries: 3, maxRetryDelayMs: 30000 })).toMatchObject({ mode: 'normal', maxRetries: 3, backoff: { initialDelayMs: 500, maxDelayMs: 2_147_483_647 } })
    const capped = buildRetryPolicy({ retryMode: 'normal', maxRetries: 10, maxRetryDelayMs: 30000 })
    const worstLocal = (capped.backoff?.initialDelayMs ?? 0) * 2 ** 9 * (1 + (capped.backoff?.jitterRatio ?? 0))
    expect(worstLocal).toBeLessThanOrEqual(30000 * (1 + 1e-9))
    const always = buildRetryPolicy({ retryMode: 'always', maxRetries: 3, maxRetryDelayMs: 200 })
    expect(always.mode).toBe('always')
    expect(always.backoff).toMatchObject({ initialDelayMs: 200, maxDelayMs: 200 })
    const { adapter } = harness(() => sseResponse([]), { retryMode: 'normal', maxRetries: 7, maxRetryDelayMs: 12345 })
    const policy = adapter.providerRetryPolicy('neuralwatt')
    expect(policy).toMatchObject({ mode: 'normal', maxRetries: 7, maxDelayMs: 2_147_483_647 })
  })
})
