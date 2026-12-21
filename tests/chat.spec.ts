import { describe, expect, it } from 'vitest'
import {
  buildChatPayload, ChatStreamDecoder, decodeCompleteResponse, normalizeEnergy, normalizeUsage, SseParser,
} from '../src/host/chat.ts'

function req(messages: unknown[], extra: Record<string, unknown> = {}) {
  return { provider: 'neuralwatt', model: 'deepseek-v4.1-flash', messages, ...extra } as never
}

const textDelta = (value: string, extra: Record<string, unknown> = {}) => ({
  choices: [{ index: 0, delta: { content: value }, finish_reason: null }],
  ...extra,
})

describe('chat payload conversion', () => {
  it('maps roles, tool calls, tool results and options', async () => {
    const payload = await buildChatPayload(req([
      { role: 'system', content: [{ type: 'text', text: 'Rules' }] },
      { role: 'user', content: [{ type: 'text', text: 'Hi' }] },
      {
        role: 'assistant',
        content: [
          { type: 'reasoning', text: 'thinking' },
          { type: 'text', text: 'Calling a tool' },
          { type: 'tool-call', id: 'call_1', name: 'read', arguments: '{"path":"a.txt"}' },
        ],
      },
      { role: 'tool', toolCallId: 'call_1', source: { kind: 'tool', callId: 'call_1' }, content: [{ type: 'text', text: 'file body' }] },
    ], {
      temperature: 0.3, maxTokens: 512, stop: ['END'], reasoningEffort: 'high',
      tools: [{ name: 'read', description: 'Read a file', parameters: { type: 'object', properties: { path: { type: 'string' } } } }],
    }), { supportsVision: true })
    expect(payload.model).toBe('deepseek-v4.1-flash')
    expect(payload.stream).toBe(true)
    expect(payload.stream_options).toEqual({ include_usage: true })
    expect(payload.temperature).toBe(0.3)
    expect(payload.max_tokens).toBe(512)
    expect(payload.stop).toEqual(['END'])
    expect(payload.reasoning_effort).toBe('high')
    expect(payload.tools).toEqual([{ type: 'function', function: { name: 'read', description: 'Read a file', parameters: { type: 'object', properties: { path: { type: 'string' } } } } }])
    const messages = payload.messages as Array<Record<string, unknown>>
    expect(messages[0]).toEqual({ role: 'system', content: 'Rules' })
    expect(messages[1]).toEqual({ role: 'user', content: 'Hi' })
    expect(messages[2]).toMatchObject({ role: 'assistant', content: 'Calling a tool', reasoning_content: 'thinking' })
    expect((messages[2]!.tool_calls as unknown[])[0]).toMatchObject({ id: 'call_1', type: 'function', function: { name: 'read' } })
    expect(messages[3]).toEqual({ role: 'tool', tool_call_id: 'call_1', content: 'file body' })
  })

  it('replaces images with inline data for vision models and placeholders for text-only models', async () => {
    const attachment = { attachmentId: 'att1', mediaType: 'image/png', bytes: 4, width: 2, height: 2, name: 'shot.png' }
    const messages = [{ role: 'user', content: [{ type: 'text', text: 'look' }, { type: 'image', attachment }] }]
    const store = { readImageRequest: async () => ({ data: new Uint8Array([1, 2, 3, 4]), mediaType: 'image/png' }) }
    const vision = await buildChatPayload(req(messages), { supportsVision: true, attachments: () => store as never })
    const parts = (vision.messages as Array<{ content: Array<Record<string, unknown>> }>)[0]!.content
    expect(parts[0]).toEqual({ type: 'text', text: 'look' })
    expect(parts[1]).toEqual({ type: 'image_url', image_url: { url: 'data:image/png;base64,AQIDBA==', detail: 'auto' } })
    const textOnly = await buildChatPayload(req(messages), { supportsVision: false, attachments: () => store as never })
    expect((textOnly.messages as Array<{ content: string }>)[0]!.content).toBe('look[Image attachment omitted (shot.png)]')
    const noStore = await buildChatPayload(req(messages), { supportsVision: true })
    expect((noStore.messages as Array<{ content: Array<{ type: string; text?: string }> }>)[0]!.content[1]).toEqual({ type: 'text', text: '[Image attachment omitted (shot.png)]' })
  })

  it('prepends one-shot system prompts and omits empty system messages', async () => {
    const payload = await buildChatPayload(req([{ role: 'user', content: [{ type: 'text', text: 'yo' }] }], { system: 'Be brief' }), { supportsVision: false })
    expect((payload.messages as Array<Record<string, unknown>>)[0]).toEqual({ role: 'system', content: 'Be brief' })
  })
})

describe('SSE parser', () => {
  it('handles split chunks, CRLF, comments and multi-line data', () => {
    const parser = new SseParser()
    const out: string[] = []
    out.push(...parser.push(': keepalive\r\n\r\nda'))
    out.push(...parser.push('ta: {"a":1}\r\n\r\ndata: line1\ndata: line2\n\n'))
    out.push(...parser.flush())
    expect(out).toEqual(['{"a":1}', 'line1\nline2'])
  })

  it('surfaces named comments without treating them as data', () => {
    const comments: string[] = []
    const parser = new SseParser(comment => comments.push(comment))
    const out = [
      ...parser.push(': keepalive\r\n\r\n: energy {"energy_'),
      ...parser.push('joules":12.5}\r\n\r\ndata: {"ok":true}\n\n'),
      ...parser.flush(),
    ]
    expect(out).toEqual(['{"ok":true}'])
    expect(comments).toEqual(['keepalive', 'energy {"energy_joules":12.5}'])
  })
})

describe('stream decoder', () => {
  it('streams reasoning then text blocks and emits usage before finish', () => {
    const decoder = new ChatStreamDecoder()
    const chunks = [
      ...decoder.push({ choices: [{ index: 0, delta: { role: 'assistant', reasoning_content: 'hmm' }, finish_reason: null }] }),
      ...decoder.push({ choices: [{ index: 0, delta: { reasoning_content: ' ok' }, finish_reason: null }] }),
      ...decoder.push(textDelta('Hel')),
      ...decoder.push(textDelta('lo')),
      ...decoder.push({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120, prompt_tokens_details: { cached_tokens: 40 }, completion_tokens_details: { reasoning_tokens: 8 } }, energy: { energy_joules: 12.5, energy_kwh: 0.00000347, measurement_available: true } }),
      ...decoder.finish(),
      ...decoder.finish(),
    ]
    expect(chunks.map(c => c.type)).toEqual([
      'block-start', 'reasoning-delta', 'reasoning-delta', 'block-end',
      'block-start', 'text-delta', 'text-delta', 'block-end', 'usage', 'finish',
    ])
    expect(chunks[3]).toEqual({ type: 'block-end', index: 0, block: { type: 'reasoning', text: 'hmm ok' } })
    expect(chunks[7]).toEqual({ type: 'block-end', index: 1, block: { type: 'text', text: 'Hello' } })
    expect(chunks[8]).toEqual({ type: 'usage', usage: { inputTokens: 60, outputTokens: 20, cacheReadTokens: 40, totalTokens: 120, reasoningTokens: 8 } })
    expect(chunks[9]).toEqual({ type: 'finish', reason: { kind: 'stop' } })
    expect(decoder.getEnergy()).toEqual({ energyJoules: 12.5, energyKwh: 0.00000347, measurementAvailable: true })
  })

  it('buffers tool calls and emits complete tool-call blocks at the end', () => {
    const decoder = new ChatStreamDecoder()
    const out = [
      ...decoder.push({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'call_a', type: 'function', function: { name: 'get_', arguments: '{"x":' } }] }, finish_reason: null }] }),
      ...decoder.push({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { name: 'weather', arguments: '1}' } }] }, finish_reason: null }] }),
      ...decoder.push({ choices: [{ index: 0, delta: { tool_calls: [{ index: 1, id: 'call_b', function: { name: 'time', arguments: '{}' } }] }, finish_reason: null }] }),
      ...decoder.push({ choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }),
      ...decoder.finish(),
    ]
    expect(out.map(c => c.type)).toEqual(['block-start', 'tool-call-delta', 'block-end', 'block-start', 'tool-call-delta', 'block-end', 'finish'])
    expect(out[1]).toMatchObject({ index: 0, id: 'call_a', name: 'get_weather', argumentsDelta: '{"x":1}' })
    expect(out[2]).toEqual({ type: 'block-end', index: 0, block: { type: 'tool-call', id: 'call_a', name: 'get_weather', arguments: '{"x":1}' } })
    expect(out[6]).toEqual({ type: 'finish', reason: { kind: 'tool-calls' } })
  })

  it('maps length to max-tokens and throws EMPTY_RESPONSE for silent streams', () => {
    const decoder = new ChatStreamDecoder()
    decoder.push({ choices: [{ index: 0, delta: { content: 'partial' }, finish_reason: 'length' }] })
    expect(decoder.finish().at(-1)).toEqual({ type: 'finish', reason: { kind: 'max-tokens' } })
    const empty = new ChatStreamDecoder()
    expect(() => empty.finish()).toThrowError(/empty response/)
  })

  it('decodes a complete non-streaming response', () => {
    const { chunks } = decodeCompleteResponse({
      choices: [{ index: 0, message: { role: 'assistant', content: 'Hi there' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
    })
    expect(chunks.some(c => c.type === 'text-delta' && c.text === 'Hi there')).toBe(true)
    expect(chunks.at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
  })

  it('normalizes usage and energy defensively', () => {
    expect(normalizeUsage(null)).toBeNull()
    expect(normalizeUsage({ prompt_tokens: 10, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 50 } })).toEqual({ inputTokens: 0, outputTokens: 5, cachedTokens: 10 })
    expect(normalizeEnergy({ measurement_available: false })).toEqual({ measurementAvailable: false })
    expect(normalizeEnergy('x')).toBeNull()
  })
})
