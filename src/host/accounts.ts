import { randomBytes } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import { credentialRef, normalizeApiKey } from '@deepseek-ai/dsh-credentials'
import type {
  AccountConfig, AccountView, NeuralwattConfig, QuotaSnapshot, SessionRouteView,
} from '../shared/types.ts'
import { MAX_ACCOUNTS } from '../shared/types.ts'
import { normalizeCachedQuota, normalizeQuota, summarizeQuota } from '../shared/quota.ts'
import { errorMessage, HttpTransport } from './http.ts'
import { dataPath, readJsonFile, writeJsonFile } from './storage.ts'

/** How long a successful quota snapshot is reused before refreshing again. */
const QUOTA_TTL_MS = 60_000
/** First retry delay after a failed quota refresh; doubles on each consecutive failure. */
const QUOTA_RETRY_BASE_MS = 15_000
const QUOTA_RETRY_MAX_MS = 120_000
/** The gateway allows one `/quota` request per second; keep a small safety margin. */
const QUOTA_MIN_REQUEST_GAP_MS = 1_100
/** Only surface a quota error once this many consecutive attempts have failed. */
export const QUOTA_ERROR_THRESHOLD = 5
/** Schema version of the on-disk quota snapshot cache. */
const QUOTA_CACHE_VERSION = 1

export interface AccountServiceOptions {
  ctx: Context
  config: () => NeuralwattConfig
  writeConfig: (patch: Partial<NeuralwattConfig>) => Promise<void>
  http: HttpTransport
  resolveKey: (ref: string) => Promise<string | undefined>
  now?: () => number
  /** Test seam for the pacing delay between `/quota` requests. */
  sleep?: (ms: number) => Promise<void>
  onChanged?: () => void
  /** Where last-known quota snapshots are cached; defaults to the plugin data directory. */
  savePath?: string
}

interface QuotaEntry {
  quota: QuotaSnapshot | null
  error: string | null
  /** Consecutive failed refresh attempts since the last successful snapshot. */
  failures: number
  fetchedAt: number
  requestedAt: number
  /** Earliest time the next background retry is allowed after a failure. */
  retryAt: number
  /** True while the snapshot is unconfirmed data restored from disk. */
  cached: boolean
}

export class AccountError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message)
  }
}

class QuotaRequestError extends Error {
  constructor(message: string, readonly retryAfterMs = 0) {
    super(message)
  }
}

function parseRetryAfterMs(value: string | null, now: number): number {
  if (!value) return 0
  const text = value.trim()
  if (/^\d+(?:\.\d+)?$/.test(text)) return Math.max(0, Number(text) * 1000)
  const at = Date.parse(text)
  return Number.isFinite(at) ? Math.max(0, at - now) : 0
}

/**
 * Owns account credentials, per-account quota snapshots, session affinity and
 * manual session pins. Credential values never leave the Host.
 */
export class AccountService {
  private readonly quotas = new Map<string, QuotaEntry>()
  private readonly masked = new Map<string, string>()
  private readonly lastUsedAt = new Map<string, number>()
  private readonly affinity = new Map<string, string>()
  private readonly pins = new Map<string, string>()
  private readonly inflight = new Map<string, Promise<void>>()
  private readonly now: () => number
  private readonly sleep: (ms: number) => Promise<void>
  private readonly savePath: string
  private quotaQueue: Promise<void> = Promise.resolve()
  private quotaSave: Promise<void> = Promise.resolve()
  private lastQuotaRequestAt = Number.NEGATIVE_INFINITY
  private loaded = false
  private loadPromise: Promise<void> | undefined
  private disposed = false

  constructor(private readonly options: AccountServiceOptions) {
    this.now = options.now ?? Date.now
    this.sleep = options.sleep ?? (ms => new Promise(resolve => setTimeout(resolve, ms)))
    this.savePath = options.savePath ?? dataPath('quota.json')
  }

  private config(): NeuralwattConfig { return this.options.config() }

  // -- Account CRUD --------------------------------------------------------

  async addAccount(input: { name?: unknown; apiKey?: unknown; enabled?: unknown }): Promise<AccountConfig> {
    await this.load()
    const name = typeof input.name === 'string' ? input.name.trim() : ''
    if (name.length === 0 || name.length > 60) throw new AccountError('Account name must be 1–60 characters', 400, 'INVALID_NAME')
    const key = this.normalizeKey(input.apiKey)
    const config = this.config()
    if (config.accounts.length >= MAX_ACCOUNTS) throw new AccountError(`At most ${MAX_ACCOUNTS} accounts are supported`, 400, 'TOO_MANY_ACCOUNTS')
    const credentials = this.options.ctx.get('credentials')
    if (!credentials) throw new AccountError('The DSH credential store is unavailable in this profile', 503, 'NO_CREDENTIAL_STORE')
    const verified = await this.verifyKey(key)
    const id = this.newId(config.accounts)
    const ref = `DSH_NEURALWATT_ACCOUNT_${id.toUpperCase()}`
    await credentials.set(credentialRef(ref), key)
    this.masked.set(ref, maskKey(key))
    const account: AccountConfig = { id, name, apiKeyEnv: ref, enabled: input.enabled !== false }
    try {
      await this.options.writeConfig({ accounts: [...config.accounts, account] })
    } catch (error) {
      await credentials.unset(credentialRef(ref)).catch(() => {})
      throw error
    }
    // Key verification already returned a fresh quota snapshot; reuse it instead
    // of firing a second `/quota` request within the same second (HTTP 429).
    const verifiedAt = this.now()
    this.quotas.set(id, {
      quota: verified, error: null, failures: 0,
      fetchedAt: verified.fetchedAt || verifiedAt, requestedAt: verifiedAt, retryAt: 0,
      cached: false,
    })
    await this.persistQuotas()
    return account
  }

  async updateAccount(id: string, input: { name?: unknown; enabled?: unknown; apiKey?: unknown }): Promise<AccountConfig> {
    await this.load()
    const config = this.config()
    const account = config.accounts.find(a => a.id === id)
    if (!account) throw new AccountError('Account not found', 404, 'NOT_FOUND')
    const next: AccountConfig = { ...account }
    if (input.name !== undefined) {
      const name = typeof input.name === 'string' ? input.name.trim() : ''
      if (name.length === 0 || name.length > 60) throw new AccountError('Account name must be 1–60 characters', 400, 'INVALID_NAME')
      next.name = name
    }
    if (input.enabled !== undefined) {
      if (typeof input.enabled !== 'boolean') throw new AccountError('Enabled must be a boolean', 400, 'INVALID_ENABLED')
      next.enabled = input.enabled
    }
    let quotaChanged = false
    if (input.apiKey !== undefined && input.apiKey !== null && String(input.apiKey).length > 0) {
      const key = this.normalizeKey(input.apiKey)
      const credentials = this.options.ctx.get('credentials')
      if (!credentials) throw new AccountError('The DSH credential store is unavailable in this profile', 503, 'NO_CREDENTIAL_STORE')
      const verified = await this.verifyKey(key)
      await credentials.set(credentialRef(account.apiKeyEnv), key)
      this.masked.set(account.apiKeyEnv, maskKey(key))
      // The new key was just verified against `/quota`; keep that fresh snapshot
      // for the account instead of discarding it until the next background poll.
      const verifiedAt = this.now()
      this.quotas.set(id, {
        quota: verified, error: null, failures: 0,
        fetchedAt: verified.fetchedAt || verifiedAt, requestedAt: verifiedAt, retryAt: 0,
        cached: false,
      })
      quotaChanged = true
    }
    await this.options.writeConfig({ accounts: config.accounts.map(a => a.id === id ? next : a) })
    if (quotaChanged) await this.persistQuotas()
    if (input.enabled === false) this.dropRoutesTo(id)
    this.options.onChanged?.()
    return next
  }

  async removeAccount(id: string): Promise<void> {
    await this.load()
    const config = this.config()
    const account = config.accounts.find(a => a.id === id)
    if (!account) throw new AccountError('Account not found', 404, 'NOT_FOUND')
    await this.options.writeConfig({ accounts: config.accounts.filter(a => a.id !== id) })
    const credentials = this.options.ctx.get('credentials')
    if (credentials) await credentials.unset(credentialRef(account.apiKeyEnv)).catch(() => {})
    this.quotas.delete(id)
    this.masked.delete(account.apiKeyEnv)
    this.lastUsedAt.delete(id)
    this.dropRoutesTo(id)
    await this.persistQuotas()
    this.options.onChanged?.()
  }

  /** Forget every pin and affinity that points at one account (disabled or removed). */
  private dropRoutesTo(accountId: string): void {
    for (const [session, ref] of [...this.pins]) {
      if (ref === accountId) { this.pins.delete(session); this.affinity.delete(session) }
    }
    for (const [session, ref] of [...this.affinity]) {
      if (ref === accountId) this.affinity.delete(session)
    }
  }

  private normalizeKey(raw: unknown): string {
    if (typeof raw !== 'string') throw new AccountError('API key is required', 400, 'INVALID_KEY')
    const result = normalizeApiKey(raw)
    if (!result.ok) throw new AccountError(result.reason === 'empty' ? 'API key is blank' : 'API key contains characters that cannot be sent in a header', 400, 'INVALID_KEY')
    return result.value
  }

  private newId(existing: readonly AccountConfig[]): string {
    for (let i = 0; i < 8; i++) {
      const id = randomBytes(4).toString('hex')
      if (!existing.some(a => a.id === id)) return id
    }
    throw new AccountError('Could not allocate an account id', 500, 'ID_ALLOCATION_FAILED')
  }

  /** Check the key against `/v1/quota` before storing it. */
  private async verifyKey(key: string): Promise<QuotaSnapshot> {
    const config = this.config()
    let response: Response
    try {
      response = await this.dispatchQuotaFetch(this.url('/quota'), key, config)
    } catch (error) {
      throw new AccountError(`Could not reach Neuralwatt to verify the API key: ${errorMessage(error)}`, 502, 'NETWORK')
    }
    if (response.status === 401 || response.status === 403) {
      throw new AccountError(`Neuralwatt rejected this API key (HTTP ${response.status})`, 400, 'INVALID_KEY')
    }
    if (!response.ok) {
      throw new AccountError(`Neuralwatt key check failed with HTTP ${response.status}`, 502, 'KEY_CHECK_FAILED')
    }
    return normalizeQuota(await response.json().catch(() => ({})), this.now())
  }

  // -- Quota ---------------------------------------------------------------

  private url(path: string): string {
    return `${this.config().baseURL.replace(/\/+$/, '')}${path}`
  }

  /**
   * Start every `/quota` request through one paced queue so concurrent
   * accounts, manual refreshes and key checks never exceed the gateway's
   * one-request-per-second limit.
   */
  private async dispatchQuotaFetch(url: string, key: string, config: NeuralwattConfig): Promise<Response> {
    const previous = this.quotaQueue
    let release!: () => void
    this.quotaQueue = new Promise<void>(resolve => { release = resolve })
    await previous
    try {
      const wait = this.lastQuotaRequestAt + QUOTA_MIN_REQUEST_GAP_MS - this.now()
      if (wait > 0) await this.sleep(wait)
      if (this.disposed) throw new Error('Account service disposed')
      this.lastQuotaRequestAt = this.now()
    } finally {
      release()
    }
    return this.options.http.fetch(url, {
      method: 'GET', headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', 'User-Agent': 'dsh-neuralwatt' },
      signal: AbortSignal.timeout(Math.min(config.requestPreparationTimeoutMs, 20_000)),
    }, config.proxyURL)
  }

  private quotaRetryDelayMs(failures: number, retryAfterMs = 0): number {
    const backoff = QUOTA_RETRY_BASE_MS * 2 ** Math.min(Math.max(failures - 1, 0), 8)
    return Math.max(Math.min(backoff, QUOTA_RETRY_MAX_MS), retryAfterMs)
  }

  private recordQuotaFailure(
    accountId: string,
    previous: QuotaEntry | undefined,
    requestedAt: number,
    error: string,
    retryAfterMs = 0,
  ): void {
    const failures = (previous?.failures ?? 0) + 1
    this.quotas.set(accountId, {
      quota: previous?.quota ?? null,
      error,
      failures,
      fetchedAt: previous?.fetchedAt ?? 0,
      requestedAt,
      retryAt: this.now() + this.quotaRetryDelayMs(failures, retryAfterMs),
      cached: previous?.cached ?? false,
    })
  }

  // -- Quota persistence ---------------------------------------------------

  /** Restore last-known quota snapshots from disk once per service instance. */
  async load(): Promise<void> {
    if (this.loaded) return
    if (!this.loadPromise) {
      this.loadPromise = this.loadCache().finally(() => { this.loadPromise = undefined })
    }
    return this.loadPromise
  }

  private async loadCache(): Promise<void> {
    const raw = await readJsonFile<unknown>(this.savePath)
    if (this.loaded) return
    this.loaded = true
    const root = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw as Record<string, unknown> : null
    if (!root || root.version !== QUOTA_CACHE_VERSION) return
    const snapshots = root.snapshots
    if (typeof snapshots !== 'object' || snapshots === null || Array.isArray(snapshots)) return
    const accountIds = new Set(this.config().accounts.map(a => a.id))
    for (const [id, value] of Object.entries(snapshots as Record<string, unknown>)) {
      if (!accountIds.has(id) || this.quotas.has(id)) continue
      const quota = normalizeCachedQuota(value)
      if (!quota) continue
      // requestedAt: 0 marks the entry due immediately, so the first non-forced
      // refresh is a live request no matter how recently the cache was written.
      this.quotas.set(id, {
        quota, error: null, failures: 0,
        fetchedAt: quota.fetchedAt, requestedAt: 0, retryAt: 0, cached: true,
      })
    }
  }

  /** Serialize cache writes; each write snapshots the latest in-memory map. */
  private persistQuotas(): Promise<void> {
    const run = this.quotaSave.then(async () => {
      const accountIds = new Set(this.config().accounts.map(a => a.id))
      const snapshots: Record<string, QuotaSnapshot> = {}
      for (const [id, entry] of this.quotas) {
        if (entry.quota && accountIds.has(id)) snapshots[id] = entry.quota
      }
      await writeJsonFile(this.savePath, { version: QUOTA_CACHE_VERSION, snapshots })
    }).catch(() => {})
    this.quotaSave = run
    return run
  }

  async refreshQuota(id: string, force = false): Promise<void> {
    await this.load()
    const account = this.config().accounts.find(a => a.id === id)
    if (!account) return
    const current = this.quotas.get(id)
    const now = this.now()
    if (!force && current) {
      if (current.error) {
        if (now < current.retryAt) return
      } else if (now - current.requestedAt < QUOTA_TTL_MS) return
    }
    const existing = this.inflight.get(id)
    if (existing) return existing
    const run = this.doRefreshQuota(account, force).finally(() => { if (this.inflight.get(id) === run) this.inflight.delete(id) })
    this.inflight.set(id, run)
    return run
  }

  private async doRefreshQuota(account: AccountConfig, force: boolean): Promise<void> {
    if (this.disposed) return
    const config = this.config()
    const previous = this.quotas.get(account.id)
    const requestedAt = this.now()
    let key: string | undefined
    try { key = await this.options.resolveKey(account.apiKeyEnv) } catch { key = undefined }
    if (!key) {
      this.recordQuotaFailure(account.id, previous, requestedAt, 'No API key is configured for this account')
      this.options.onChanged?.()
      return
    }
    try {
      const response = await this.dispatchQuotaFetch(this.url('/quota'), key, config)
      if (!response.ok) {
        const text = await response.text().catch(() => '')
        throw new QuotaRequestError(
          `HTTP ${response.status}${text ? ' — ' + text.slice(0, 120).replace(/\s+/g, ' ') : ''}`,
          parseRetryAfterMs(response.headers.get('retry-after'), this.now()),
        )
      }
      const quota = normalizeQuota(await response.json(), this.now())
      const credentials = this.options.ctx.get('credentials')
      if (credentials) {
        const info = await credentials.describe(credentialRef(account.apiKeyEnv)).catch(() => undefined)
        if (info?.masked) this.masked.set(account.apiKeyEnv, info.masked)
      }
      this.quotas.set(account.id, {
        quota, error: null, failures: 0, fetchedAt: this.now(), requestedAt, retryAt: 0, cached: false,
      })
      await this.persistQuotas()
    } catch (error) {
      if (this.disposed) return
      this.recordQuotaFailure(
        account.id, previous, requestedAt, errorMessage(error),
        error instanceof QuotaRequestError ? error.retryAfterMs : 0,
      )
    }
    if (!force && this.disposed) return
    this.options.onChanged?.()
  }

  async refreshAll(force = false): Promise<void> {
    await this.load()
    await Promise.allSettled(this.config().accounts.filter(a => a.enabled).map(a => this.refreshQuota(a.id, force)))
  }

  /** Called periodically by the Host plugin. */
  async backgroundRefresh(): Promise<void> {
    await this.load()
    const accounts = this.config().accounts.filter(a => a.enabled)
    await Promise.allSettled(accounts.map(a => this.refreshQuota(a.id, false)))
  }

  async describeCredentials(): Promise<Record<string, { configured: boolean; masked?: string | null }>> {
    const credentials = this.options.ctx.get('credentials')
    const result: Record<string, { configured: boolean; masked?: string | null }> = {}
    for (const account of this.config().accounts) {
      let configured = false
      let masked: string | null | undefined = this.masked.get(account.apiKeyEnv)
      if (credentials) {
        const info = await credentials.describe(credentialRef(account.apiKeyEnv)).catch(() => undefined)
        configured = info?.configured === true
        if (info?.masked) masked = info.masked
      } else {
        configured = (await this.options.resolveKey(account.apiKeyEnv).catch(() => undefined)) !== undefined
      }
      result[account.apiKeyEnv] = { configured, masked: masked ?? null }
    }
    return result
  }

  async accountsView(): Promise<AccountView[]> {
    await this.load()
    const described = await this.describeCredentials()
    return this.config().accounts.map(account => {
      const entry = this.quotas.get(account.id)
      const quota = entry?.quota ?? null
      return {
        id: account.id, name: account.name, ref: account.apiKeyEnv, enabled: account.enabled,
        configured: described[account.apiKeyEnv]?.configured === true,
        masked: described[account.apiKeyEnv]?.masked ?? null,
        quota, quotaSummary: quota ? summarizeQuota(quota) : null,
        // Suppress transient failures (rate limits, blips): only surface the
        // error once the same account has failed QUOTA_ERROR_THRESHOLD times in a row.
        quotaError: entry && entry.failures >= QUOTA_ERROR_THRESHOLD ? entry.error : null,
        quotaFailureCount: entry?.failures ?? 0,
        quotaFetchedAt: entry?.fetchedAt || undefined,
        quotaStale: entry?.cached === true,
        lastUsedAt: this.lastUsedAt.get(account.id),
      }
    })
  }

  // -- Pool routing --------------------------------------------------------

  /** Enabled + configured accounts ranked by remaining headroom (most first). */
  rankedAccounts(candidates: readonly AccountConfig[]): AccountConfig[] {
    const rank = (a: AccountConfig): [number, number, number] => {
      const entry = this.quotas.get(a.id)
      const summary = entry?.quota ? summarizeQuota(entry.quota) : null
      return [summary?.available === false ? 0 : 1, summary?.headroom ?? 0.5, -(this.lastUsedAt.get(a.id) ?? 0)]
    }
    return [...candidates].sort((a, b) => {
      const ra = rank(a), rb = rank(b)
      return rb[0] - ra[0] || rb[1] - ra[1] || ra[2] - rb[2]
    })
  }

  /** Ordered account ids to try for one session: pin, affinity, then ranked pool. */
  candidateOrder(sessionId?: string): string[] {
    const enabled = this.config().accounts.filter(a => a.enabled)
    const enabledIds = new Set(enabled.map(a => a.id))
    const ranked = this.rankedAccounts(enabled).map(a => a.id)
    const ordered: string[] = []
    const push = (id: string | undefined) => { if (id && enabledIds.has(id) && !ordered.includes(id)) ordered.push(id) }
    if (sessionId) push(this.pins.get(sessionId))
    if (sessionId) push(this.affinity.get(sessionId))
    for (const id of ranked) push(id)
    return ordered
  }

  bindSession(sessionId: string | undefined, accountId: string): void {
    if (!sessionId || this.pins.has(sessionId)) return
    if (this.affinity.get(sessionId) !== accountId) {
      this.affinity.set(sessionId, accountId)
      this.options.onChanged?.()
    }
  }

  setSessionPin(sessionId: string, accountId: string | null): void {
    const account = accountId === null ? null : this.config().accounts.find(a => a.id === accountId && a.enabled)
    if (accountId !== null && !account) throw new AccountError('Account is not available in the pool', 400, 'NOT_AVAILABLE')
    if (account) {
      this.pins.set(sessionId, account.id)
      this.affinity.set(sessionId, account.id)
      this.lastUsedAt.set(account.id, this.now())
    } else {
      // Returning to Automatic drops both the pin and the old affinity so the
      // next request re-ranks the pool by remaining headroom.
      this.pins.delete(sessionId)
      this.affinity.delete(sessionId)
    }
    this.options.onChanged?.()
  }

  sessionRoutes(): Record<string, SessionRouteView> {
    const routes: Record<string, SessionRouteView> = {}
    for (const [session, accountId] of this.affinity) routes[session] = { accountId, pinned: this.pins.has(session) }
    for (const [session, accountId] of this.pins) routes[session] = { accountId, pinned: true }
    return routes
  }

  markUsed(accountId: string): void {
    this.lastUsedAt.set(accountId, this.now())
    const entry = this.quotas.get(accountId)
    // Allow the next refresh after a request to fetch fresh numbers, but keep
    // the failure backoff intact so a broken quota endpoint is not hammered.
    if (entry && entry.error === null) entry.requestedAt = 0
  }

  getLastUsedAt(accountId: string): number | undefined { return this.lastUsedAt.get(accountId) }

  dispose(): void {
    this.disposed = true
    this.inflight.clear()
  }
}

export function maskKey(key: string): string {
  const trimmed = key.trim()
  if (trimmed.length <= 8) return '••••'
  return `${trimmed.slice(0, 3)}…${trimmed.slice(-4)}`
}
