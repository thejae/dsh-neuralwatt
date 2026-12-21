import { randomUUID } from 'node:crypto'
import type { ContentBlock, GenerateOptions } from '@deepseek-ai/dsh-llm'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'

type Block = ContentBlock & { type: string; text?: string; attachment?: ImageAttachmentRef }

export interface AttachmentsLike {
  readImageRequest(
    ref: ImageAttachmentRef,
    target: { width: number; height: number; maxImageBytes: number; imageTargetBytes: number },
    signal?: AbortSignal,
  ): Promise<{ data: Uint8Array; mediaType: string }>
}

export interface VisionOptions {
  supportsVision: boolean
  attachments?: () => AttachmentsLike | undefined
  signal?: AbortSignal
}

export const MAX_INLINE_IMAGE_BYTES = 20 * 1024 * 1024
export const IMAGE_TARGET_BYTES = 5 * 1024 * 1024

function textOf(content: readonly unknown[], separator = ''): string {
  const parts: string[] = []
  for (const block of content as Block[]) {
    if (block && block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join(separator)
}

async function imageDataUrl(ref: ImageAttachmentRef, vision: VisionOptions): Promise<string | null> {
  const store = vision.attachments?.()
  if (!store || !vision.supportsVision) return null
  try {
    const image = await store.readImageRequest(ref, {
      width: ref.width, height: ref.height, maxImageBytes: MAX_INLINE_IMAGE_BYTES, imageTargetBytes: IMAGE_TARGET_BYTES,
    }, vision.signal)
    if (image.data.byteLength > MAX_INLINE_IMAGE_BYTES) return null
    return `data:${image.mediaType};base64,${Buffer.from(image.data).toString('base64')}`
  } catch {
    return null
  }
}

function imagePlaceholder(block: Block): string {
  const name = block.attachment?.name ? ` (${block.attachment.name})` : ''
  return `[Image attachment omitted${name}]`
}

function toolCallIdOf(message: Record<string, unknown>): string {
  const direct = message.toolCallId ?? (message.source as Record<string, unknown> | undefined)?.callId
  return String(direct ?? 'tool-call')
}

/**
 * Convert a DSH model request into an OpenAI Chat Completions payload for the
 * Neuralwatt gateway. Durable references never leave the Host as references:
 * files become text handles already, images become inline data URLs or a
 * deterministic placeholder for text-only models.
 */
export async function buildChatPayload(options: GenerateOptions, vision: VisionOptions): Promise<Record<string, unknown>> {
  const messages: Array<Record<string, unknown>> = []

  const convertUserOrAssistantContent = async (content: readonly Block[], role: string): Promise<string | Array<Record<string, unknown>>> => {
    const hasImages = vision.supportsVision && content.some(b => b && b.type === 'image' && !b.offloaded)
    if (!hasImages) {
      const text = role === 'system' || role === 'developer' ? textOf(content, '\n') : (() => {
        let out = ''
        for (const block of content) {
          if (!block) continue
          if (block.type === 'text' && typeof block.text === 'string') out += block.text
          else if (block.type === 'image' && role !== 'assistant') out += imagePlaceholder(block)
        }
        return out
      })()
      return text
    }
    const parts: Array<Record<string, unknown>> = []
    for (const block of content) {
      if (!block) continue
      if (block.type === 'text' && typeof block.text === 'string' && block.text.length > 0) {
        parts.push({ type: 'text', text: block.text })
      } else if (block.type === 'image' && block.attachment) {
        const url = block.offloaded ? null : await imageDataUrl(block.attachment, vision)
        if (url) parts.push({ type: 'image_url', image_url: { url, detail: 'auto' } })
        else parts.push({ type: 'text', text: imagePlaceholder(block) })
      }
    }
    if (parts.length === 0) return ''
    return parts
  }

  if (typeof options.system === 'string' && options.system.length > 0) {
    messages.push({ role: 'system', content: options.system })
  }

  for (const raw of options.messages) {
    const message = raw as unknown as Record<string, unknown>
    const role = String(message.role)
    const content = Array.isArray(message.content) ? message.content as Block[] : []
    if (role === 'system' || role === 'developer') {
      const text = textOf(content, '\n')
      if (text.length > 0) messages.push({ role: 'system', content: text })
      continue
    }
    if (role === 'user') {
      const converted = await convertUserOrAssistantContent(content, 'user')
      messages.push({ role: 'user', content: converted })
      continue
    }
    if (role === 'assistant') {
      const text = textOf(content, '')
      const reasoning = content.filter(b => b && b.type === 'reasoning' && typeof b.text === 'string').map(b => b.text as string).join('')
      const calls = content.filter(b => b && b.type === 'tool-call') as Array<Block & { id?: unknown; name?: unknown; arguments?: unknown }>
      const entry: Record<string, unknown> = { role: 'assistant', content: text.length > 0 || calls.length === 0 ? text : null }
      if (reasoning.length > 0) entry.reasoning_content = reasoning
      if (calls.length > 0) {
        entry.tool_calls = calls.map(call => ({
          id: String(call.id ?? 'call_' + randomUUID()),
          type: 'function',
          function: { name: String(call.name ?? ''), arguments: typeof call.arguments === 'string' ? call.arguments : JSON.stringify(call.arguments ?? {}) },
        }))
      }
      messages.push(entry)
      continue
    }
    if (role === 'tool') {
      let text = ''
      for (const block of content) {
        if (!block) continue
        if (block.type === 'text' && typeof block.text === 'string') text += block.text
        else if (block.type === 'image') text += imagePlaceholder(block)
      }
      messages.push({ role: 'tool', tool_call_id: toolCallIdOf(message), content: text })
    }
  }

  const payload: Record<string, unknown> = {
    model: options.model,
    messages,
    stream: true,
    stream_options: { include_usage: true },
  }
  if (options.temperature !== undefined) payload.temperature = options.temperature
  if (options.maxTokens !== undefined && Number.isFinite(options.maxTokens)) payload.max_tokens = Math.max(1, Math.floor(options.maxTokens))
  if (options.stop && options.stop.length > 0) payload.stop = options.stop
  if (options.reasoningEffort !== undefined) payload.reasoning_effort = String(options.reasoningEffort)
  if (options.tools && options.tools.length > 0) {
    payload.tools = options.tools.map(tool => ({
      type: 'function',
      function: { name: tool.name, description: tool.description, parameters: tool.parameters ?? { type: 'object', properties: {} } },
    }))
  }
  return payload
}

/**
 * Incremental Server-Sent Events decoder. Returns complete `data:` payloads.
 * Named comments (for example Neuralwatt's `: energy {...}`) are exposed
 * through the optional handler because they never become `data:` payloads.
 */
export class SseParser {
  private buffer = ''
  private dataLines: string[] = []
  private eventName: string | undefined

  constructor(private readonly onComment?: (comment: string) => void) {}

  push(text: string): string[] {
    const out: string[] = []
    this.buffer += text
    let newline: number
    while ((newline = this.buffer.indexOf('\n')) >= 0) {
      let line = this.buffer.slice(0, newline)
      this.buffer = this.buffer.slice(newline + 1)
      if (line.endsWith('\r')) line = line.slice(0, -1)
      this.line(line, out)
    }
    return out
  }

  flush(): string[] {
    const out: string[] = []
    if (this.buffer.length > 0) {
      this.line(this.buffer, out)
      this.buffer = ''
    }
    this.line('', out)
    return out
  }

  private line(line: string, out: string[]): void {
    if (line.length === 0) {
      if (this.dataLines.length > 0) out.push(this.dataLines.join('\n'))
      this.dataLines = []
      this.eventName = undefined
      return
    }
    if (line.startsWith(':')) {
      this.onComment?.(line.slice(1).trimStart())
      return
    }
    const colon = line.indexOf(':')
    const field = colon < 0 ? line : line.slice(0, colon)
    let value = colon < 0 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'data') this.dataLines.push(value)
    else if (field === 'event') this.eventName = value
  }
}

export interface TokenAccounting {
  inputTokens: number
  outputTokens: number
  cachedTokens: number
  reasoningTokens?: number
  totalTokens?: number
}

export function normalizeUsage(raw: unknown): TokenAccounting | null {
  if (typeof raw !== 'object' || raw === null) return null
  const usage = raw as Record<string, unknown>
  const prompt = typeof usage.prompt_tokens === 'number' ? Math.max(0, usage.prompt_tokens) : 0
  const completion = typeof usage.completion_tokens === 'number' ? Math.max(0, usage.completion_tokens) : 0
  if (prompt === 0 && completion === 0 && typeof usage.total_tokens !== 'number') return null
  const promptDetails = (usage.prompt_tokens_details ?? {}) as Record<string, unknown>
  const completionDetails = (usage.completion_tokens_details ?? {}) as Record<string, unknown>
  const cached = typeof promptDetails.cached_tokens === 'number' ? Math.max(0, Math.min(prompt, promptDetails.cached_tokens)) : 0
  const reasoning = typeof completionDetails.reasoning_tokens === 'number' ? Math.max(0, completionDetails.reasoning_tokens) : undefined
  const totalRaw = typeof usage.total_tokens === 'number' ? usage.total_tokens : undefined
  const accounting: TokenAccounting = {
    inputTokens: prompt - cached,
    outputTokens: completion,
    cachedTokens: cached,
    ...(reasoning !== undefined ? { reasoningTokens: reasoning } : {}),
    ...(totalRaw !== undefined && totalRaw >= prompt + completion ? { totalTokens: totalRaw } : {}),
  }
  return accounting
}

export interface EnergyAccounting {
  energyJoules?: number
  energyKwh?: number
  measurementAvailable?: boolean
}

export function normalizeEnergy(raw: unknown): EnergyAccounting | null {
  if (typeof raw !== 'object' || raw === null) return null
  const energy = raw as Record<string, unknown>
  const joules = typeof energy.energy_joules === 'number' ? energy.energy_joules : undefined
  const kwh = typeof energy.energy_kwh === 'number' ? energy.energy_kwh : undefined
  if (joules === undefined && kwh === undefined && typeof energy.measurement_available !== 'boolean') return null
  return {
    ...(joules !== undefined ? { energyJoules: joules } : {}),
    ...(kwh !== undefined ? { energyKwh: kwh } : {}),
    ...(energy.measurement_available !== undefined ? { measurementAvailable: energy.measurement_available === true } : {}),
  }
}

export function mapFinishReason(reason: unknown): 'stop' | 'tool-calls' | 'max-tokens' {
  switch (String(reason ?? '')) {
    case 'tool_calls':
    case 'function_call':
      return 'tool-calls'
    case 'length':
      return 'max-tokens'
    default:
      return 'stop'
  }
}

export type Chunk = import('@deepseek-ai/dsh-llm').StreamChunk

interface ToolAccumulator {
  id: string
  name: string
  arguments: string
}

/**
 * Turn OpenAI chat-completion stream objects into DSH StreamChunks. Visible
 * text and reasoning stream incrementally; tool calls are buffered and
 * emitted as complete blocks before the terminal finish chunk.
 */
export class ChatStreamDecoder {
  private nextIndex = 0
  private reasoning: { index: number; text: string } | null = null
  private text: { index: number; text: string } | null = null
  private readonly tools = new Map<number, ToolAccumulator>()
  private usage: TokenAccounting | null = null
  private energy: EnergyAccounting | null = null
  private finishReason: string | null = null
  private finished = false
  private malformed = false
  private sawOutput = false

  push(completion: unknown): Chunk[] {
    const chunks: Chunk[] = []
    if (typeof completion !== 'object' || completion === null) return chunks
    const data = completion as Record<string, unknown>
    if (data.energy !== undefined) this.energy = normalizeEnergy(data.energy) ?? this.energy
    if (data.usage !== undefined) this.usage = normalizeUsage(data.usage) ?? this.usage
    const choices = Array.isArray(data.choices) ? data.choices : []
    const choice = choices.find((c: any) => c && (c.index === 0 || c.index === undefined)) as Record<string, unknown> | undefined
    if (!choice) return chunks
    if (typeof choice.finish_reason === 'string' && choice.finish_reason.length > 0) this.finishReason = choice.finish_reason
    const delta = (choice.delta ?? {}) as Record<string, unknown>
    const reasoningDelta = typeof delta.reasoning_content === 'string' ? delta.reasoning_content
      : typeof delta.reasoning === 'string' ? delta.reasoning : ''
    const contentDelta = typeof delta.content === 'string' ? delta.content : ''
    if (reasoningDelta.length > 0) {
      this.sawOutput = true
      if (!this.reasoning) {
        this.closeText(chunks)
        this.reasoning = { index: this.nextIndex++, text: '' }
        chunks.push({ type: 'block-start', index: this.reasoning.index, blockType: 'reasoning' })
      }
      this.reasoning.text += reasoningDelta
      chunks.push({ type: 'reasoning-delta', index: this.reasoning.index, text: reasoningDelta })
    }
    if (contentDelta.length > 0) {
      this.sawOutput = true
      if (!this.text) {
        this.closeReasoning(chunks)
        this.text = { index: this.nextIndex++, text: '' }
        chunks.push({ type: 'block-start', index: this.text.index, blockType: 'text' })
      }
      this.text.text += contentDelta
      chunks.push({ type: 'text-delta', index: this.text.index, text: contentDelta })
    }
    const toolDeltas = Array.isArray(delta.tool_calls) ? delta.tool_calls : []
    for (const raw of toolDeltas as Array<Record<string, unknown>>) {
      if (!raw) continue
      this.sawOutput = true
      const toolIndex = typeof raw.index === 'number' ? raw.index : 0
      let tool = this.tools.get(toolIndex)
      if (!tool) {
        tool = { id: typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : 'call_' + randomUUID(), name: '', arguments: '' }
        this.tools.set(toolIndex, tool)
      } else if (typeof raw.id === 'string' && raw.id.length > 0 && tool.id.startsWith('call_') === false) {
        tool.id = raw.id
      }
      const fn = (raw.function ?? {}) as Record<string, unknown>
      if (typeof fn.name === 'string') tool.name += fn.name
      if (typeof fn.arguments === 'string') tool.arguments += fn.arguments
      // Close any live text/reasoning block when tool calls begin.
      this.closeReasoning(chunks)
      this.closeText(chunks)
    }
    return chunks
  }

  private closeReasoning(chunks: Chunk[]): void {
    if (!this.reasoning) return
    chunks.push({ type: 'block-end', index: this.reasoning.index, block: { type: 'reasoning', text: this.reasoning.text } })
    this.reasoning = null
  }

  private closeText(chunks: Chunk[]): void {
    if (!this.text) return
    chunks.push({ type: 'block-end', index: this.text.index, block: { type: 'text', text: this.text.text } })
    this.text = null
  }

  private hasOutput(): boolean {
    return this.sawOutput
  }

  /** Emit final blocks, usage and the terminal finish chunk. Idempotent. */
  finish(): Chunk[] {
    if (this.finished) return []
    this.finished = true
    const chunks: Chunk[] = []
    this.closeReasoning(chunks)
    this.closeText(chunks)
    const tools = [...this.tools.entries()].sort(([a], [b]) => a - b)
    for (const [, tool] of tools) {
      const index = this.nextIndex++
      const id = tool.id as import('@deepseek-ai/dsh-llm').ToolCallId
      const block = { type: 'tool-call' as const, id, name: tool.name, arguments: tool.arguments }
      chunks.push({ type: 'block-start', index, blockType: 'tool-call' })
      chunks.push({ type: 'tool-call-delta', index, id, name: tool.name, argumentsDelta: tool.arguments })
      chunks.push({ type: 'block-end', index, block })
    }
    if (!this.hasOutput() && !this.malformed) {
      throw Object.assign(new Error('Neuralwatt returned an empty response'), { code: 'EMPTY_RESPONSE' })
    }
    if (this.usage) {
      chunks.push({
        type: 'usage',
        usage: {
          inputTokens: this.usage.inputTokens,
          outputTokens: this.usage.outputTokens,
          cacheReadTokens: this.usage.cachedTokens,
          ...(this.usage.totalTokens !== undefined ? { totalTokens: this.usage.totalTokens } : {}),
          ...(this.usage.reasoningTokens !== undefined ? { reasoningTokens: this.usage.reasoningTokens } : {}),
        },
      })
    }
    chunks.push({ type: 'finish', reason: { kind: mapFinishReason(this.finishReason) } })
    return chunks
  }

  getUsage(): TokenAccounting | null { return this.usage }
  getEnergy(): EnergyAccounting | null { return this.energy }
  getFinishReason(): string | null { return this.finishReason }
  getToolCalls(): Array<{ id: string; name: string; arguments: string }> { return [...this.tools.values()] }
}

/** Convert a complete (non-streaming) chat completion body into a synthetic stream. */
export function decodeCompleteResponse(completion: unknown): { chunks: Chunk[]; decoder: ChatStreamDecoder } {
  const decoder = new ChatStreamDecoder()
  const data = (completion ?? {}) as Record<string, unknown>
  const choices = Array.isArray(data.choices) ? data.choices as Array<Record<string, unknown>> : []
  const choice = choices[0] ?? {}
  const message = (choice.message ?? {}) as Record<string, unknown>
  const delta = {
    role: 'assistant',
    content: typeof message.content === 'string' ? message.content : '',
    reasoning_content: typeof message.reasoning_content === 'string' ? message.reasoning_content
      : typeof message.reasoning === 'string' ? message.reasoning : '',
    tool_calls: Array.isArray(message.tool_calls) ? (message.tool_calls as Array<Record<string, unknown>>).map((call, index) => ({
      index, id: call.id, function: call.function,
    })) : undefined,
  }
  const chunks = decoder.push({ ...data, choices: [{ index: 0, delta, finish_reason: choice.finish_reason ?? 'stop' }] })
  chunks.push(...decoder.finish())
  return { chunks, decoder }
}
