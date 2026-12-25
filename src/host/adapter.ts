import { LlmAdapter, LlmError, resolveRetryPolicy } from '@deepseek-ai/dsh-llm'
import type {
  GenerateOptions, LlmModelInfo, LlmResolvedModelInfo, ModelModality, ReasoningEffortId, RetryPolicyConfig, StreamChunk,
} from '@deepseek-ai/dsh-llm'
import { WebSocket } from 'undici'
import {
  DISPLAY_NAME, PROVIDER_ID, type ModelInfo, type NeuralwattConfig, type UsageRecord,
} from '../shared/types.ts'
import { estimateCostUsd } from '../shared/quota.ts'
import { MIN_DECODE_WINDOW_MS } from '../shared/analytics.ts'
import { buildChatPayload, ChatStreamDecoder, decodeCompleteResponse, normalizeEnergy, SseParser, type AttachmentsLike, type EnergyAccounting, type TokenAccounting } from './chat.ts'
import { errorMessage, type HttpTransport } from './http.ts'
import type { AccountService } from './accounts.ts'
import type { ModelCatalog } from './catalog.ts'
import type { UsageLedger } from './usage.ts'
import { EnergyReconciler } from './energy-reconcile.ts'

const RETRYABLE_CODES = ['EMPTY_RESPONSE', 'INVALID_TOOL_ARGUMENTS', 'RATE_LIMIT', 'SERVER', 'TIMEOUT', 'TRANSPORT', 'MALFORMED_RESPONSE'] as const
const WS_PROBE_BACKOFF_MS = 5 * 60_000
// Node timers clamp delays above this value to 1ms, so longer waits are chunked.
const MAX_TIMER_DELAY_MS = 2_147_483_647

export function buildRetryPolicy(config: Pick<NeuralwattConfig, 'retryMode' | 'maxRetries' | 'maxRetryDelayMs'>): RetryPolicyConfig {
  const jitterRatio = 0.1
  if (config.retryMode === 'always') {
    return {
      mode: 'always',
      backoff: {
        initialDelayMs: Math.min(500, config.maxRetryDelayMs),
        maxDelayMs: config.maxRetryDelayMs,
        jitterRatio,
      },
    }
  }
  // DSH skips the retry when a provider Retry-After exceeds the policy's
  // maxDelayMs. Raise the policy ceiling to the timer maximum so every server
  // delay is accepted directly, and scale the initial delay so the local
  // exponential backoff still never passes the configured max retry delay.
  const growth = 2 ** Math.max(0, config.maxRetries - 1) * (1 + jitterRatio)
  return {
    mode: 'normal',
    maxRetries: config.maxRetries,
    retryableCodes: [...RETRYABLE_CODES],
    backoff: {
      initialDelayMs: Math.min(500, config.maxRetryDelayMs, config.maxRetryDelayMs / growth),
      maxDelayMs: MAX_TIMER_DELAY_MS,
      jitterRatio,
    },
  }
}

export interface NeuralwattAdapterOptions {
  config: () => NeuralwattConfig
  http: HttpTransport
  accounts: AccountService
  catalog: ModelCatalog
  usage: UsageLedger
  resolveKey: (ref: string) => Promise<string | undefined>
  attachments?: () => AttachmentsLike | undefined
  onUsage?: () => void
  now?: () => number
}

interface AttemptContext {
  key: string
  accountId: string
  accountName: string
  payload: Record<string, unknown>
  model: ModelInfo | undefined
  config: NeuralwattConfig
  signal: AbortSignal
  telemetry?: Telemetry
}

class WsUnsupportedError extends Error {}
interface RequestTiming {
  /** When the HTTP request (or WebSocket payload) was sent. */
  sentAt?: number
  /** When the first generated token arrived (reasoning, text or tool-call delta). */
  firstTokenAt?: number
  /** When the last generated token arrived. */
  lastTokenAt?: number
  /** When the response finished, used when nothing was streamed. */
  completedAt?: number
}
interface Telemetry {
  usage?: TokenAccounting
  energy?: EnergyAccounting
  telemetry?: { finishReason?: string }
  timing?: RequestTiming
  /** Neuralwatt's per-request identifier, used to reconcile missing stream energy. */
  requestId?: string
}

export class NeuralwattAdapter extends LlmAdapter {
  private readonly now: () => number
  private readonly wsUnsupportedUntil = new Map<string, number>()
  private readonly providerRetryNotBefore = new Map<string, number>()
  private readonly energyReconciler: EnergyReconciler

  constructor(private readonly options: NeuralwattAdapterOptions) {
    super()
    this.now = options.now ?? Date.now
    this.energyReconciler = new EnergyReconciler({
      http: options.http, usage: options.usage, onEnergy: options.onUsage, now: this.now,
    })
  }

  /** Stop background energy reconciliation. */
  dispose(): void {
    this.energyReconciler.dispose()
  }

  override providerInfo(provider: string): { id: string; name: string } {
    return { id: provider, name: DISPLAY_NAME }
  }

  override providerRetryPolicy(_provider: string): ReturnType<typeof resolveRetryPolicy> | undefined {
    try {
      return resolveRetryPolicy(buildRetryPolicy(this.options.config()), 'dsh-neuralwatt.retryPolicy')
    } catch {
      return undefined
    }
  }

  override imageRequestTarget(_provider: string, _model: string, image: import('@deepseek-ai/dsh-attachment').ImageAttachmentRef) {
    return { width: image.width, height: image.height, maxImageBytes: 20 * 1024 * 1024, imageTargetBytes: 5 * 1024 * 1024 }
  }

  override async listModels(_provider: string): Promise<readonly LlmModelInfo[]> {
    const snapshot = this.options.catalog.getSnapshot()
    if (snapshot.fetchedAt === 0) void this.options.catalog.ensureFresh().catch(() => {})
    return this.options.catalog.enabledModels().map(model => this.listEntry(model))
  }

  private listEntry(model: ModelInfo): LlmModelInfo {
    const inputModalities = model.inputModalities.filter((m): m is ModelModality => m === 'text' || m === 'image')
    return {
      provider: PROVIDER_ID,
      id: model.id,
      name: model.name,
      inputModalities: inputModalities.length > 0 ? inputModalities : ['text'],
    }
  }

  override async resolveModel(provider: string, model: string, signal?: AbortSignal): Promise<LlmResolvedModelInfo> {
    if (provider !== PROVIDER_ID) throw new LlmError('This provider cannot use the Neuralwatt route', 'NO_ADAPTER')
    if (!this.options.config().enabled) throw new LlmError('Neuralwatt is disabled', 'NO_ADAPTER')
    let info = this.options.catalog.getSnapshot().models.find(m => m.id === model)
    if (!info) {
      await this.options.catalog.ensureFresh().catch(() => {})
      signal?.throwIfAborted()
      info = this.options.catalog.getSnapshot().models.find(m => m.id === model)
    }
    return this.resolvedInfo(model, info)
  }

  private resolvedInfo(id: string, info: ModelInfo | undefined): LlmResolvedModelInfo {
    if (!info) return { provider: PROVIDER_ID, id, name: id }
    const inputModalities = info.inputModalities.filter((m): m is ModelModality => m === 'text' || m === 'image')
    const efforts = info.reasoning?.supportedEfforts ?? []
    return {
      provider: PROVIDER_ID, id: info.id, name: info.name,
      ...(info.description ? { description: info.description } : {}),
      inputModalities: inputModalities.length > 0 ? inputModalities : ['text'],
      ...(info.contextWindow > 0 ? { context: { contextWindow: info.contextWindow } } : {}),
      ...(efforts.length > 0 ? {
        reasoning: {
          efforts: efforts.map(effort => ({ id: effort as ReasoningEffortId, name: effortName(effort) })),
          ...(info.reasoning?.defaultEffort ? { defaultEffort: info.reasoning.defaultEffort as ReasoningEffortId } : {}),
        },
      } : {}),
    }
  }

  override async prepareCall(provider: string, model: string, signal?: AbortSignal): Promise<{
    model: LlmResolvedModelInfo
    stream: (options: GenerateOptions) => AsyncIterable<StreamChunk>
  }> {
    const config = structuredClone(this.options.config())
    const info = this.options.catalog.getSnapshot().models.find(m => m.id === model)
    if (!config.enabled) throw new LlmError('Neuralwatt is disabled', 'NO_ADAPTER')
    return {
      model: this.resolvedInfo(model, info),
      stream: options => this.streamWith(options, config),
    }
  }

  override stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    return this.streamWith(options, structuredClone(this.options.config()))
  }

  private async *streamWith(options: GenerateOptions, config: NeuralwattConfig): AsyncGenerator<StreamChunk> {
    if (options.provider !== PROVIDER_ID) throw new LlmError('This provider cannot use the Neuralwatt route', 'NO_ADAPTER')
    if (!config.enabled) throw new LlmError('Neuralwatt is disabled', 'NO_ADAPTER')
    const now = this.now()
    const callerSignal = options.signal
    if (callerSignal?.aborted) throw new LlmError('Neuralwatt request aborted', 'ABORTED')
    if (config.accounts.filter(a => a.enabled).length === 0) {
      throw new LlmError('Neuralwatt has no enabled account. Add an API key in Settings → Neuralwatt.', 'MISSING_CREDENTIAL')
    }
    await this.waitForProviderRetry(config.baseURL, callerSignal)
    const timeoutController = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; timeoutController.abort(new Error('Neuralwatt request timeout')) }, config.requestTimeoutMs)
    timer.unref?.()
    const signals: AbortSignal[] = [timeoutController.signal]
    if (callerSignal) signals.push(callerSignal)
    const signal = AbortSignal.any(signals)
    const started = this.now()
    try {
      const model = this.options.catalog.getSnapshot().models.find(m => m.id === options.model)
      const supportsVision = model ? model.inputModalities.includes('image') : true
      let payload: Record<string, unknown>
      try {
        payload = await withTimeout(buildChatPayload(options, {
          supportsVision, attachments: this.options.attachments, signal,
        }), config.requestPreparationTimeoutMs, 'request preparation')
      } catch (error) {
        if (error instanceof LlmError) throw error
        if (signal.aborted) throw this.abortError(callerSignal, timedOut)
        throw new LlmError(`Neuralwatt could not prepare the request: ${errorMessage(error)}`, 'INVALID_REQUEST', { cause: error })
      }
      const sessionId = options.sessionId === undefined ? undefined : String(options.sessionId)
      const order = this.options.accounts.candidateOrder(sessionId)
      if (order.length === 0) throw new LlmError('Neuralwatt has no enabled account. Add an API key in Settings → Neuralwatt.', 'MISSING_CREDENTIAL')
      let lastError: unknown
      for (let i = 0; i < order.length; i++) {
        const accountId = order[i]!
        const account = config.accounts.find(a => a.id === accountId)
        if (!account || !account.enabled) continue
        let key: string | undefined
        try {
          key = await withTimeout(this.options.resolveKey(account.apiKeyEnv), config.requestPreparationTimeoutMs, 'credential lookup')
        } catch (error) {
          lastError = error
          continue
        }
        if (!key) {
          lastError = new LlmError(`Neuralwatt account "${account.name}" has no API key configured`, 'MISSING_CREDENTIAL')
          continue
        }
        const ctx: AttemptContext = { key, accountId, accountName: account.name, payload, model, config, signal }
        let emitted = false
        try {
          for await (const chunk of this.attempt(ctx)) {
            if (chunk.type !== 'usage' && chunk.type !== 'finish') emitted = true
            if (chunk.type === 'usage') continue
            if (chunk.type === 'finish') continue
            yield chunk
          }
          // The attempt succeeded: collect telemetry recorded during the stream.
          const telemetry = ctx.telemetry ?? {}
          const usage = telemetry.usage
          this.recordUsage(ctx, telemetry, started)
          if (sessionId) this.options.accounts.bindSession(sessionId, accountId)
          this.options.accounts.markUsed(accountId)
          this.options.onUsage?.()
          // Re-emit the terminal usage and finish chunks from the successful attempt.
          if (usage) {
            yield {
              type: 'usage',
              usage: {
                inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, cacheReadTokens: usage.cachedTokens,
                ...(usage.totalTokens !== undefined ? { totalTokens: usage.totalTokens } : {}),
                ...(usage.reasoningTokens !== undefined ? { reasoningTokens: usage.reasoningTokens } : {}),
              },
            }
          }
          yield { type: 'finish', reason: { kind: mapReason(telemetry.telemetry?.finishReason) } }
          return
        } catch (error) {
          if (signal.aborted) throw this.abortError(callerSignal, timedOut)
          lastError = error
          if (emitted) throw this.deferLongRetryAfter(error, config)
          if (i < order.length - 1 && isFailoverError(error)) continue
          throw this.deferLongRetryAfter(error, config)
        }
      }
      throw this.deferLongRetryAfter(lastError instanceof LlmError ? lastError : new LlmError(`Neuralwatt request failed: ${errorMessage(lastError)}`, 'TRANSPORT', { cause: lastError }), config)
    } finally {
      clearTimeout(timer)
    }
  }

  /**
   * DSH's retry service does not issue a retry when the provider asks for a
   * longer wait than the policy's `maxDelayMs` (normal mode skips the retry
   * outright). This covers the remaining cases beyond the policy ceiling
   * (Always mode, or delays beyond the timer maximum): report the ceiling so
   * the retry still happens, remember the provider's full deadline, and let
   * the next request to that gateway wait out the remainder before it is sent.
   */
  private deferLongRetryAfter(error: unknown, config: NeuralwattConfig): unknown {
    if (!(error instanceof LlmError)) return error
    const retryAfter = error.failure.providerRetryAfterMs
    const policyMax = config.retryMode === 'always' ? config.maxRetryDelayMs : MAX_TIMER_DELAY_MS
    if (retryAfter === undefined || retryAfter <= policyMax) return error
    const retryable = config.retryMode === 'always'
      || (config.maxRetries > 0 && (RETRYABLE_CODES as readonly string[]).includes(error.failure.code))
    if (!retryable) return error
    const key = retryKey(config.baseURL)
    const notBefore = Date.now() + retryAfter
    const current = this.providerRetryNotBefore.get(key)
    if (current === undefined || notBefore > current) this.providerRetryNotBefore.set(key, notBefore)
    return LlmError.fromFailure({ ...error.failure, providerRetryAfterMs: policyMax }, { cause: error })
  }

  private async waitForProviderRetry(baseURL: string, signal?: AbortSignal): Promise<void> {
    const key = retryKey(baseURL)
    while (true) {
      const notBefore = this.providerRetryNotBefore.get(key)
      if (notBefore === undefined) return
      const remaining = notBefore - Date.now()
      if (remaining <= 0) {
        if (this.providerRetryNotBefore.get(key) === notBefore) this.providerRetryNotBefore.delete(key)
        return
      }
      await sleep(Math.min(remaining, MAX_TIMER_DELAY_MS), signal)
    }
  }

  private abortError(callerSignal: AbortSignal | undefined, timedOut: boolean): LlmError {
    if (timedOut || !callerSignal?.aborted) return new LlmError('Neuralwatt request timed out', 'TIMEOUT')
    return new LlmError('Neuralwatt request aborted', 'ABORTED')
  }

  private recordUsage(ctx: AttemptContext, telemetry: Telemetry, startedAt: number): void {
    const now = this.now()
    const usage = telemetry.usage
    const energy = telemetry.energy
    const timing = telemetry.timing
    const inputTokens = usage?.inputTokens ?? 0
    const outputTokens = usage?.outputTokens ?? 0
    const cachedTokens = usage?.cachedTokens ?? 0
    const cost = ctx.model ? estimateCostUsd(ctx.model.pricing, { inputTokens, cachedTokens, outputTokens }) : null
    // End-to-end throughput uses the whole time from sending the request to the
    // last generated token, so time to first token and inter-token pauses count.
    const sentAt = timing?.sentAt
    const ttftMs = sentAt !== undefined && timing?.firstTokenAt !== undefined
      ? Math.max(0, timing.firstTokenAt - sentAt) : undefined
    // Decode throughput (TPS) excludes everything before the first token and
    // after the last one: only the window between the first and last chunk.
    const decodeMs = timing?.firstTokenAt !== undefined && timing?.lastTokenAt !== undefined
      ? Math.max(0, timing.lastTokenAt - timing.firstTokenAt) : undefined
    const finishedAt = timing?.lastTokenAt ?? timing?.completedAt
    const durationMs = sentAt !== undefined && finishedAt !== undefined
      ? Math.max(0, finishedAt - sentAt)
      : Math.max(0, now - startedAt)
    const record: UsageRecord = {
      at: now, accountId: ctx.accountId, accountName: ctx.accountName, model: ctx.model?.id ?? String(ctx.payload.model),
      requestedModel: String(ctx.payload.model), inputTokens, outputTokens, cachedTokens,
      ...(usage?.reasoningTokens !== undefined ? { reasoningTokens: usage.reasoningTokens } : {}),
      ...(energy?.energyKwh !== undefined ? { energyKwh: energy.energyKwh } : {}),
      ...(energy?.energyJoules !== undefined ? { energyJoules: energy.energyJoules } : {}),
      ...(cost !== null ? { costUsd: cost } : {}),
      durationMs,
      ...(ttftMs !== undefined ? { ttftMs } : {}),
      ...(decodeMs !== undefined && decodeMs >= MIN_DECODE_WINDOW_MS ? { decodeMs } : {}),
      ...(telemetry.telemetry?.finishReason ? { finishReason: telemetry.telemetry.finishReason } : {}),
    }
    this.options.usage.record(record)
    if (energy?.energyKwh === undefined && energy?.energyJoules === undefined
      && telemetry.requestId && typeof this.options.usage.addEnergy === 'function') {
      this.energyReconciler.track({
        requestId: telemetry.requestId, key: ctx.key, accountId: ctx.accountId,
        baseURL: ctx.config.baseURL, proxyURL: ctx.config.proxyURL, record,
      })
    }
  }

  /** One account attempt. Yields content/usage/finish chunks; throws typed LlmErrors. */
  private async *attempt(ctx: AttemptContext): AsyncGenerator<StreamChunk> {
    const { config } = ctx
    const base = config.baseURL.replace(/\/+$/, '')
    const url = `${base}/chat/completions`
    const started = this.now()
    const wsKey = `${config.baseURL}|${config.proxyURL}`
    const probeBlocked = (this.wsUnsupportedUntil.get(wsKey) ?? 0) > started
    let result: AsyncGenerator<StreamChunk> | undefined
    if (config.transport === 'websocket' && !probeBlocked) {
      const ws = this.streamWebSocket(ctx, url)
      let yielded = false
      try {
        const first = await ws.next()
        if (first.done) throw new WsUnsupportedError('websocket closed before any response')
        yielded = true
        yield first.value
        for (;;) {
          const next = await ws.next()
          if (next.done) break
          yield next.value
        }
        result = ws
      } catch (error) {
        if (yielded) { throw error instanceof LlmError ? error : this.transportError(error, ctx.signal) }
        if (!(error instanceof WsUnsupportedError)) {
          // A WS handshake/protocol failure before any content is not fatal: fall back to SSE once.
          if (error instanceof LlmError && ['ABORTED', 'TIMEOUT'].includes(error.code) && ctx.signal.aborted) throw error
        }
        this.wsUnsupportedUntil.set(wsKey, this.now() + WS_PROBE_BACKOFF_MS)
      }
      if (result) return
    }
    yield* this.streamHttp(ctx, url, started)
  }

  private transportError(error: unknown, signal: AbortSignal): LlmError {
    if (error instanceof LlmError) return error
    return new LlmError(`Neuralwatt transport error: ${errorMessage(error)}`, 'TRANSPORT', { cause: error })
  }

  private async *streamHttp(ctx: AttemptContext, url: string, started: number): AsyncGenerator<StreamChunk> {
    const telemetry: Telemetry = {}
    const timing: RequestTiming = {}
    telemetry.timing = timing
    ctx.telemetry = telemetry
    let response: Response
    try {
      timing.sentAt = this.now()
      response = await this.options.http.fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ctx.key}`, 'Content-Type': 'application/json', Accept: 'text/event-stream',
          'User-Agent': 'dsh-neuralwatt',
        },
        body: JSON.stringify(ctx.payload), signal: ctx.signal,
      }, ctx.config.proxyURL)
    } catch (error) {
      if (ctx.signal.aborted) throw error
      throw new LlmError(`Neuralwatt request failed: ${errorMessage(error)}`, 'TRANSPORT', { cause: error })
    }
    if (!response.ok) throw await httpError(response)
    const requestId = response.headers.get('x-request-id')?.trim()
    if (requestId) telemetry.requestId = requestId
    const contentType = response.headers.get('content-type') ?? ''
    if (contentType.includes('application/json')) {
      const json = await response.json().catch(() => { throw new LlmError('Neuralwatt returned invalid JSON', 'MALFORMED_RESPONSE') })
      if (json && typeof json === 'object' && 'error' in (json as Record<string, unknown>) && !('choices' in (json as Record<string, unknown>))) {
        throw gatewayError((json as Record<string, unknown>).error)
      }
      const { chunks, decoder } = decodeCompleteResponse(json)
      timing.completedAt = this.now()
      telemetry.usage = decoder.getUsage() ?? undefined
      telemetry.energy = decoder.getEnergy() ?? undefined
      telemetry.telemetry = { finishReason: decoder.getFinishReason() ?? 'stop' }
      for (const chunk of chunks) yield chunk
      return
    }
    const body = response.body
    if (!body) throw new LlmError('Neuralwatt returned an empty response body', 'EMPTY_RESPONSE')
    const reader = body.getReader()
    const textDecoder = new TextDecoder()
    // Neuralwatt streams energy as an SSE comment (`: energy {...}`) before
    // [DONE], rather than as a top-level field on a data chunk.
    let commentEnergy: EnergyAccounting | undefined
    const parser = new SseParser(comment => {
      if (!comment.startsWith('energy ')) return
      try {
        const energy = normalizeEnergy(JSON.parse(comment.slice('energy '.length)))
        if (energy) commentEnergy = energy
      } catch { /* malformed telemetry comments must not break the response */ }
    })
    const decoder = new ChatStreamDecoder()
    let finished = false
    const clock = this.now
    const handlePayload = function* (payload: string): Generator<StreamChunk> {
      const trimmed = payload.trim()
      if (trimmed.length === 0) return
      if (trimmed === '[DONE]') { finished = true; return }
      let json: unknown
      try { json = JSON.parse(trimmed) } catch { throw new LlmError('Neuralwatt sent malformed stream data', 'MALFORMED_RESPONSE') }
      if (json && typeof json === 'object' && 'error' in (json as Record<string, unknown>) && (json as Record<string, unknown>).error) {
        throw gatewayError((json as Record<string, unknown>).error)
      }
      const chunks = decoder.push(json)
      // Timestamp generated tokens when they arrive from the provider, before
      // the decoder buffers them (tool-call arguments are emitted at finish).
      if (carriesGeneratedToken(json)) markGeneratedToken(timing, clock())
      yield* chunks
    }
    try {
      while (!finished) {
        const read = await readWithIdle(reader, ctx.config.streamIdleTimeoutMs)
        if (read.done) break
        const text = textDecoder.decode(read.value, { stream: true })
        for (const payload of parser.push(text)) yield* handlePayload(payload)
      }
      if (!finished) {
        for (const payload of parser.push(textDecoder.decode())) yield* handlePayload(payload)
        for (const payload of parser.flush()) yield* handlePayload(payload)
      }
      timing.completedAt = this.now()
      telemetry.usage = decoder.getUsage() ?? undefined
      telemetry.energy = commentEnergy ?? decoder.getEnergy() ?? undefined
      telemetry.telemetry = { finishReason: decoder.getFinishReason() ?? 'stop' }
      for (const chunk of decoder.finish()) yield chunk
    } finally {
      try { await reader.cancel() } catch { /* stream already closed */ }
    }
  }

  /**
   * Best-effort WebSocket transport. Neuralwatt's public gateway documents
   * HTTP SSE only; when a gateway speaks the same JSON stream objects over a
   * WebSocket upgrade of the chat-completions endpoint this consumes them as
   * text frames. Any handshake/protocol failure falls back to SSE.
   */
  private async *streamWebSocket(ctx: AttemptContext, httpUrl: string): AsyncGenerator<StreamChunk> {
    const wsUrl = httpUrl.replace(/^http/i, 'ws')
    const telemetry: Telemetry = {}
    const timing: RequestTiming = {}
    telemetry.timing = timing
    ctx.telemetry = telemetry
    const ws = new WebSocket(wsUrl, {
      headers: { Authorization: `Bearer ${ctx.key}`, 'User-Agent': 'dsh-neuralwatt' },
      ...(ctx.config.proxyURL ? { dispatcher: this.options.http.dispatcherFor(ctx.config.proxyURL) } : {}),
    } as ConstructorParameters<typeof WebSocket>[1])
    const openTimeout = Math.min(15_000, ctx.config.requestPreparationTimeoutMs)
    let opened = false
    let closed = false
    let failed: unknown
    const decoder = new ChatStreamDecoder()
    const queue: StreamChunk[] = []
    let wake: (() => void) | undefined
    const notify = () => { const w = wake; wake = undefined; w?.() }
    ws.addEventListener('open', () => {
      opened = true
      try {
        timing.sentAt = this.now()
        ws.send(JSON.stringify(ctx.payload))
      } catch (error) { failed = error; ws.close() }
      notify()
    })
    ws.addEventListener('message', (event) => {
      try {
        const data = event.data
        const text = typeof data === 'string' ? data : data instanceof ArrayBuffer ? new TextDecoder().decode(data)
          : ArrayBuffer.isView(data) ? new TextDecoder().decode(data as Uint8Array) : String(data)
        for (const line of text.split(/\r?\n/)) {
          let trimmed = line.trim()
          if (!trimmed) continue
          if (trimmed.startsWith('data:')) trimmed = trimmed.slice(5).trim()
          if (!trimmed || trimmed === '[DONE]') continue
          const json = JSON.parse(trimmed)
          if (json && typeof json === 'object' && 'error' in json && json.error) { failed = gatewayError(json.error); ws.close(); break }
          if (carriesGeneratedToken(json)) markGeneratedToken(timing, this.now())
          queue.push(...decoder.push(json))
        }
      } catch (error) { failed = error; try { ws.close() } catch {} }
      notify()
    })
    ws.addEventListener('close', () => { closed = true; notify() })
    ws.addEventListener('error', () => { failed ??= new WsUnsupportedError('websocket connection failed'); notify() })
    const deadline = Date.now() + openTimeout
    while (!opened && !closed && !failed) {
      const remaining = deadline - Date.now()
      if (remaining <= 0) { try { ws.close() } catch {} ; throw new WsUnsupportedError('websocket handshake timed out') }
      await new Promise<void>(resolve => { wake = resolve; const timer = setTimeout(resolve, Math.min(remaining, 250)); setTimeout(() => clearTimeout(timer), 500).unref?.() })
    }
    if (!opened) throw new WsUnsupportedError(failed instanceof Error ? failed.message : 'websocket unavailable')
    let idleDeadline = Date.now() + ctx.config.streamIdleTimeoutMs
    let gotAny = false
    for (;;) {
      while (queue.length > 0) { gotAny = true; idleDeadline = Date.now() + ctx.config.streamIdleTimeoutMs; yield queue.shift()! }
      if (failed) {
        try { ws.close() } catch {}
        if (!gotAny) throw failed instanceof LlmError ? failed : new WsUnsupportedError(errorMessage(failed))
        throw failed instanceof LlmError ? failed : new LlmError(`Neuralwatt websocket error: ${errorMessage(failed)}`, 'TRANSPORT', { cause: failed })
      }
      if (closed) break
      if (Date.now() > idleDeadline) { try { ws.close() } catch {}; throw new LlmError('Neuralwatt stream idle timeout', 'TIMEOUT') }
      await new Promise<void>(resolve => { wake = resolve; const timer = setTimeout(resolve, 200); timer.unref?.() })
    }
    if (!gotAny) throw new WsUnsupportedError('websocket closed without a response')
    timing.completedAt = this.now()
    telemetry.usage = decoder.getUsage() ?? undefined
    telemetry.energy = decoder.getEnergy() ?? undefined
    telemetry.telemetry = { finishReason: decoder.getFinishReason() ?? 'stop' }
    for (const chunk of decoder.finish()) yield chunk
  }
}

function markGeneratedToken(timing: RequestTiming, at: number): void {
  if (timing.firstTokenAt === undefined) timing.firstTokenAt = at
  timing.lastTokenAt = at
}

/** Whether a streamed JSON payload carries part of the generated answer. */
function carriesGeneratedToken(json: unknown): boolean {
  if (!json || typeof json !== 'object') return false
  const choices = (json as { choices?: unknown }).choices
  if (!Array.isArray(choices)) return false
  for (const choice of choices) {
    if (!choice || typeof choice !== 'object') continue
    const delta = (choice as { delta?: unknown }).delta
    if (!delta || typeof delta !== 'object') continue
    const d = delta as Record<string, unknown>
    if (typeof d.content === 'string' && d.content.length > 0) return true
    if (typeof d.reasoning_content === 'string' && d.reasoning_content.length > 0) return true
    if (typeof d.reasoning === 'string' && d.reasoning.length > 0) return true
    if (Array.isArray(d.tool_calls) && d.tool_calls.length > 0) return true
    if (d.function_call !== undefined && d.function_call !== null) return true
  }
  return false
}

function effortName(effort: string): string {
  return effort.length === 0 ? effort : effort[0]!.toUpperCase() + effort.slice(1)
}

function mapReason(reason: string | undefined): 'stop' | 'tool-calls' | 'max-tokens' {
  if (reason === 'tool_calls' || reason === 'function_call') return 'tool-calls'
  if (reason === 'length') return 'max-tokens'
  return 'stop'
}

function isFailoverError(error: unknown): boolean {
  if (!(error instanceof LlmError)) return true
  return ['AUTH', 'RATE_LIMIT', 'QUOTA', 'MISSING_CREDENTIAL', 'INVALID_CREDENTIAL', 'HTTP_402', 'HTTP_403', 'HTTP_429', 'TRANSPORT'].includes(error.code)
}

async function readWithIdle(reader: ReadableStreamDefaultReader<Uint8Array>, idleMs: number): Promise<ReadableStreamReadResult<Uint8Array>> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new LlmError(`Neuralwatt stream idle for ${Math.round(idleMs / 1000)}s`, 'TIMEOUT')), idleMs)
        timer.unref?.()
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new LlmError(`Neuralwatt ${label} timed out after ${ms} ms`, 'TIMEOUT')), ms)
        timer.unref?.()
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

function retryKey(baseURL: string): string {
  return baseURL.replace(/\/+$/, '')
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const onAbort = () => {
      clearTimeout(timer)
      reject(new LlmError('Neuralwatt request aborted', 'ABORTED'))
    }
    if (signal?.aborted) {
      onAbort()
      return
    }
    timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    timer.unref?.()
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function retryAfterMs(value: string | null): number | undefined {
  if (!value) return undefined
  const seconds = Number(value)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.max(1, seconds * 1000)
  const date = Date.parse(value)
  if (Number.isFinite(date)) return Math.max(1, date - Date.now())
  return undefined
}

function gatewayError(raw: unknown): LlmError {
  const error = typeof raw === 'object' && raw !== null ? raw as Record<string, unknown> : { message: String(raw) }
  const message = typeof error.message === 'string' && error.message.length > 0 ? error.message : 'Neuralwatt gateway error'
  const status = typeof error.status === 'number' ? error.status : typeof error.code === 'number' ? error.code : undefined
  const codeText = String(error.code ?? error.type ?? '')
  if (status === 429 || /rate.?limit/i.test(codeText)) return new LlmError(`Neuralwatt: ${message}`, 'RATE_LIMIT', { status: 429 })
  if (/context|too many tokens|maximum.*(length|token)/i.test(message)) return new LlmError(`Neuralwatt: ${message}`, 'CONTEXT_WINDOW_EXCEEDED')
  return new LlmError(`Neuralwatt: ${message}`, status === 401 || status === 403 ? 'AUTH' : 'INVALID_REQUEST', status ? { status } : undefined)
}

async function httpError(response: Response): Promise<LlmError> {
  const status = response.status
  const text = await response.text().catch(() => '')
  let message = text
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>
    const error = (parsed.error ?? parsed) as Record<string, unknown>
    if (typeof error.message === 'string') message = error.message
    else if (typeof parsed.detail === 'string') message = parsed.detail
  } catch { /* keep raw text */ }
  message = message.replace(/\s+/g, ' ').trim().slice(0, 400)
  const detail = message.length > 0 ? `: ${message}` : ''
  const summary = `Neuralwatt request failed (HTTP ${status})${detail}`
  const options: { status: number; providerRetryAfterMs?: number } = { status }
  const retryAfter = retryAfterMs(response.headers.get('retry-after'))
  if (retryAfter !== undefined) options.providerRetryAfterMs = retryAfter
  if (status === 401) return new LlmError(summary, 'AUTH', options)
  if (status === 402) return new LlmError(summary, 'QUOTA', options)
  if (status === 403) return /quota|credit|budget|limit|insufficient/i.test(message) ? new LlmError(summary, 'QUOTA', options) : new LlmError(summary, 'AUTH', options)
  if (status === 404) return new LlmError(summary, /model/i.test(message) ? 'UNKNOWN_MODEL' : 'HTTP_404', options)
  if (status === 408) return new LlmError(summary, 'TIMEOUT', options)
  if (status === 429) return new LlmError(summary, 'RATE_LIMIT', options)
  if (status >= 500) return new LlmError(summary, 'SERVER', options)
  if (/context|too many tokens|maximum.*(length|token)|exceeds.*context/i.test(message)) return new LlmError(summary, 'CONTEXT_WINDOW_EXCEEDED', options)
  if (/model.*(not found|not exist|unknown|not supported|does not exist)/i.test(message)) return new LlmError(summary, 'UNKNOWN_MODEL', options)
  return new LlmError(summary, 'INVALID_REQUEST', options)
}
