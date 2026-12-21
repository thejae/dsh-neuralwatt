import type { UsageRecord } from '../shared/types.ts'
import type { HttpTransport } from './http.ts'
import type { UsageLedger } from './usage.ts'

/** Wall-clock delays for the background per-request usage lookup. */
const INITIAL_DELAY_MS = 2_500
const MIN_REQUEST_INTERVAL_MS = 4_000
const RETRY_BASE_MS = 4_000
const RETRY_MAX_MS = 30_000
const MAX_WAIT_MS = 5 * 60_000
const REQUEST_TIMEOUT_MS = 15_000
const PAGE_LIMIT = 200

export interface EnergyReconcilerOptions {
  http: Pick<HttpTransport, 'fetch'>
  usage: Pick<UsageLedger, 'addEnergy'>
  onEnergy?: () => void
  now?: () => number
}

interface PendingEnergy {
  requestId: string
  key: string
  group: string
  baseURL: string
  proxyURL: string
  record: UsageRecord
  enqueuedAt: number
}

interface GroupState {
  attempts: number
  blockedUntil: number
  unsupported: boolean
}

export interface RecoveredEnergy {
  energyKwh: number
  energyJoules: number
}

/**
 * Neuralwatt omits the streamed `: energy` comment when live measurement is
 * unavailable for a request. The per-request usage API still records measured
 * energy shortly afterwards. Recover it in the background by X-Request-ID and
 * attach it to the local ledger row.
 *
 * Lookups are coalesced per account and paced below the shared usage API limit
 * of 20 requests per minute. Failures never affect the chat response.
 */
export class EnergyReconciler {
  private readonly pending: PendingEnergy[] = []
  private readonly groups = new Map<string, GroupState>()
  private readonly now: () => number
  private readonly abort = new AbortController()
  private timer: ReturnType<typeof setTimeout> | undefined
  private scheduledAt = 0
  private lastRequestAt = Number.NEGATIVE_INFINITY
  private running = false
  private disposed = false

  constructor(private readonly options: EnergyReconcilerOptions) {
    this.now = options.now ?? Date.now
  }

  /** Queue a completed local record whose stream carried no measured energy. */
  track(input: {
    requestId: string
    key: string
    accountId: string
    baseURL: string
    proxyURL?: string
    record: UsageRecord
  }): void {
    if (this.disposed || !input.requestId) return
    const group = `${input.baseURL}\n${input.accountId}\n${input.proxyURL ?? ''}`
    if (this.groups.get(group)?.unsupported) return
    if (this.pending.some(item => item.record === input.record)) return
    this.pending.push({
      requestId: input.requestId,
      key: input.key,
      group,
      baseURL: input.baseURL.replace(/\/+$/, ''),
      proxyURL: input.proxyURL ?? '',
      record: input.record,
      enqueuedAt: this.now(),
    })
    if (!this.running) {
      this.scheduleAt(Math.max(this.now() + INITIAL_DELAY_MS, this.lastRequestAt + MIN_REQUEST_INTERVAL_MS))
    }
  }

  dispose(): void {
    this.disposed = true
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = undefined
    this.pending.length = 0
    this.abort.abort()
  }

  private scheduleAt(at: number): void {
    if (this.disposed || this.pending.length === 0) return
    if (this.timer !== undefined && this.scheduledAt <= at) return
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.scheduledAt = at
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.scheduledAt = 0
      void this.run().catch(() => { /* background recovery is best effort */ })
    }, Math.max(0, at - this.now()))
    this.timer.unref?.()
  }

  private state(group: string): GroupState {
    let state = this.groups.get(group)
    if (!state) {
      state = { attempts: 0, blockedUntil: 0, unsupported: false }
      this.groups.set(group, state)
    }
    return state
  }

  private async run(): Promise<void> {
    if (this.disposed || this.running) return
    this.running = true
    try {
      const cutoff = this.now() - MAX_WAIT_MS
      for (let i = this.pending.length - 1; i >= 0; i--) {
        if (this.pending[i]!.enqueuedAt < cutoff) this.pending.splice(i, 1)
      }
      const queued = new Map<string, PendingEnergy[]>()
      for (const item of this.pending) {
        const list = queued.get(item.group)
        if (list) list.push(item)
        else queued.set(item.group, [item])
      }
      const now = this.now()
      for (const [group, items] of queued) {
        if (this.disposed) break
        const state = this.state(group)
        if (state.unsupported || now < state.blockedUntil) continue
        try {
          await this.lookup(group, items, state)
        } catch {
          if (this.disposed) break
          this.fail(state)
        }
      }
    } finally {
      this.running = false
      this.scheduleNext()
    }
  }

  private scheduleNext(): void {
    if (this.disposed || this.pending.length === 0) return
    let next = Number.POSITIVE_INFINITY
    for (const item of this.pending) {
      const state = this.state(item.group)
      if (state.unsupported) continue
      next = Math.min(next, Math.max(this.now(), state.blockedUntil))
    }
    if (Number.isFinite(next)) this.scheduleAt(Math.max(next, this.lastRequestAt + MIN_REQUEST_INTERVAL_MS))
  }

  private fail(state: GroupState, minDelay = 0): void {
    state.attempts += 1
    const backoff = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.min(state.attempts - 1, 4))
    state.blockedUntil = this.now() + Math.max(backoff, minDelay)
  }

  private async lookup(group: string, items: PendingEnergy[], state: GroupState): Promise<void> {
    const first = items[0]!
    const earliest = Math.min(...items.map(item => item.record.at))
    const start = new Date(earliest - 2 * 60_000).toISOString()
    const url = `${first.baseURL}/usage/requests?start_date=${encodeURIComponent(start)}&limit=${PAGE_LIMIT}`
    this.lastRequestAt = this.now()
    const response = await this.options.http.fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${first.key}`, Accept: 'application/json', 'User-Agent': 'dsh-neuralwatt',
      },
      signal: AbortSignal.any([this.abort.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
    }, first.proxyURL)
    if (this.disposed) return
    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      if (response.status === 404 || response.status === 401 || response.status === 403) {
        // Not enabled for this account, or the key cannot read usage. Stop asking.
        state.unsupported = true
        this.removeGroup(group)
        return
      }
      if (response.status === 429) {
        const retryAfter = retryAfterMs(response.headers.get('retry-after')) ?? 60_000
        this.fail(state, retryAfter)
        return
      }
      this.fail(state)
      return
    }
    let payload: unknown
    try { payload = await response.json() } catch { this.fail(state); return }
    const rows = payload && typeof payload === 'object'
      ? (payload as { requests?: unknown }).requests : undefined
    if (!Array.isArray(rows)) { this.fail(state); return }
    const byRequestId = new Map<string, Record<string, unknown>>()
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue
      const data = row as Record<string, unknown>
      if (typeof data.request_id === 'string') byRequestId.set(data.request_id, data)
    }
    let recovered = 0
    for (const item of items) {
      const row = byRequestId.get(item.requestId)
      if (!row) continue
      const energy = energyFromUsageRow(row)
      // A row explicitly present with null energy is final for this request.
      this.remove(item)
      if (energy && this.options.usage.addEnergy(item.record, energy)) recovered += 1
    }
    if (recovered > 0) this.options.onEnergy?.()
    if (this.pending.some(item => item.group === group && !state.unsupported)) this.fail(state)
    else state.attempts = 0
  }

  private remove(item: PendingEnergy): void {
    const index = this.pending.indexOf(item)
    if (index >= 0) this.pending.splice(index, 1)
  }

  private removeGroup(group: string): void {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      if (this.pending[i]!.group === group) this.pending.splice(i, 1)
    }
  }
}

/** Extract measured energy from a per-request usage row; null when unmeasured. */
export function energyFromUsageRow(row: Record<string, unknown>): RecoveredEnergy | null {
  const kwh = nonNegative(row.energy_kwh)
  const joules = nonNegative(row.energy_joules)
  if (kwh === undefined && joules === undefined) return null
  return {
    energyKwh: kwh ?? joules! / 3_600_000,
    energyJoules: joules ?? kwh! * 3_600_000,
  }
}

function nonNegative(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

function retryAfterMs(value: string | null): number | undefined {
  if (!value) return undefined
  const seconds = Number(value)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.max(1, seconds * 1000)
  const date = Date.parse(value)
  if (Number.isFinite(date)) return Math.max(1, date - Date.now())
  return undefined
}
