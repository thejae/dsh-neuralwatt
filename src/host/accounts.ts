import { randomBytes } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import { credentialRef, normalizeApiKey } from '@deepseek-ai/dsh-credentials'
import type {
  AccountConfig, AccountView, NeuralwattConfig, QuotaSnapshot, SessionRouteView,
} from '../shared/types.ts'
import { MAX_ACCOUNTS } from '../shared/types.ts'
import { normalizeQuota, summarizeQuota } from '../shared/quota.ts'
import { errorMessage, HttpTransport } from './http.ts'

const QUOTA_TTL_MS = 30_000
const QUOTA_RETRY_MS = 10_000

export interface AccountServiceOptions {
  ctx: Context
  config: () => NeuralwattConfig
  writeConfig: (patch: Partial<NeuralwattConfig>) => Promise<void>
  http: HttpTransport
  resolveKey: (ref: string) => Promise<string | undefined>
  now?: () => number
  onChanged?: () => void
}

interface QuotaEntry {
  quota: QuotaSnapshot | null
  error: string | null
  fetchedAt: number
  requestedAt: number
}

export class AccountError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message)
  }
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
  private disposed = false

  constructor(private readonly options: AccountServiceOptions) {
    this.now = options.now ?? Date.now
  }

  private config(): NeuralwattConfig { return this.options.config() }

  // -- Account CRUD --------------------------------------------------------

  async addAccount(input: { name?: unknown; apiKey?: unknown; enabled?: unknown }): Promise<AccountConfig> {
    const name = typeof input.name === 'string' ? input.name.trim() : ''
    if (name.length === 0 || name.length > 60) throw new AccountError('Account name must be 1–60 characters', 400, 'INVALID_NAME')
    const key = this.normalizeKey(input.apiKey)
    const config = this.config()
    if (config.accounts.length >= MAX_ACCOUNTS) throw new AccountError(`At most ${MAX_ACCOUNTS} accounts are supported`, 400, 'TOO_MANY_ACCOUNTS')
    const credentials = this.options.ctx.get('credentials')
    if (!credentials) throw new AccountError('The DSH credential store is unavailable in this profile', 503, 'NO_CREDENTIAL_STORE')
    await this.verifyKey(key)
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
    void this.refreshQuota(id, true)
    return account
  }

  async updateAccount(id: string, input: { name?: unknown; enabled?: unknown; apiKey?: unknown }): Promise<AccountConfig> {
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
    if (input.apiKey !== undefined && input.apiKey !== null && String(input.apiKey).length > 0) {
      const key = this.normalizeKey(input.apiKey)
      const credentials = this.options.ctx.get('credentials')
      if (!credentials) throw new AccountError('The DSH credential store is unavailable in this profile', 503, 'NO_CREDENTIAL_STORE')
      await this.verifyKey(key)
      await credentials.set(credentialRef(account.apiKeyEnv), key)
      this.masked.set(account.apiKeyEnv, maskKey(key))
      this.quotas.delete(id)
    }
    await this.options.writeConfig({ accounts: config.accounts.map(a => a.id === id ? next : a) })
    if (input.enabled === false) { this.pins.delete(id); this.forgetSessionAccount(id) }
    this.options.onChanged?.()
    return next
  }

  async removeAccount(id: string): Promise<void> {
    const config = this.config()
    const account = config.accounts.find(a => a.id === id)
    if (!account) throw new AccountError('Account not found', 404, 'NOT_FOUND')
    await this.options.writeConfig({ accounts: config.accounts.filter(a => a.id !== id) })
    const credentials = this.options.ctx.get('credentials')
    if (credentials) await credentials.unset(credentialRef(account.apiKeyEnv)).catch(() => {})
    this.quotas.delete(id)
    this.masked.delete(account.apiKeyEnv)
    this.lastUsedAt.delete(id)
    for (const [session, ref] of this.pins) if (ref === id) this.pins.delete(session)
    for (const [session, ref] of this.affinity) if (ref === id) this.affinity.delete(session)
    this.options.onChanged?.()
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
      response = await this.options.http.fetch(`${config.baseURL.replace(/\/+$/, '')}/quota`, {
        method: 'GET', headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', 'User-Agent': 'dsh-neuralwatt' },
        signal: AbortSignal.timeout(Math.min(config.requestPreparationTimeoutMs, 20_000)),
      }, config.proxyURL)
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

  async refreshQuota(id: string, force = false): Promise<void> {
    const account = this.config().accounts.find(a => a.id === id)
    if (!account) return
    const current = this.quotas.get(id)
    const now = this.now()
    if (!force && current && now - current.requestedAt < (current.error ? QUOTA_RETRY_MS : QUOTA_TTL_MS)) return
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
      this.quotas.set(account.id, {
        quota: previous?.quota ?? null, error: 'No API key is configured for this account', fetchedAt: previous?.fetchedAt ?? 0, requestedAt,
      })
      this.options.onChanged?.()
      return
    }
    try {
      const response = await this.options.http.fetch(this.url('/quota'), {
        method: 'GET', headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', 'User-Agent': 'dsh-neuralwatt' },
        signal: AbortSignal.timeout(Math.min(config.requestPreparationTimeoutMs, 20_000)),
      }, config.proxyURL)
      if (!response.ok) {
        const text = await response.text().catch(() => '')
        throw new Error(`HTTP ${response.status}${text ? ' — ' + text.slice(0, 120).replace(/\s+/g, ' ') : ''}`)
      }
      const quota = normalizeQuota(await response.json(), this.now())
      const credentials = this.options.ctx.get('credentials')
      if (credentials) {
        const info = await credentials.describe(credentialRef(account.apiKeyEnv)).catch(() => undefined)
        if (info?.masked) this.masked.set(account.apiKeyEnv, info.masked)
      }
      this.quotas.set(account.id, { quota, error: null, fetchedAt: this.now(), requestedAt })
    } catch (error) {
      if (this.disposed) return
      this.quotas.set(account.id, {
        quota: previous?.quota ?? null, error: errorMessage(error), fetchedAt: previous?.fetchedAt ?? 0, requestedAt,
      })
    }
    if (!force && this.disposed) return
    this.options.onChanged?.()
  }

  async refreshAll(force = false): Promise<void> {
    await Promise.allSettled(this.config().accounts.filter(a => a.enabled).map(a => this.refreshQuota(a.id, force)))
  }

  /** Called periodically by the Host plugin. */
  async backgroundRefresh(): Promise<void> {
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
    const described = await this.describeCredentials()
    return this.config().accounts.map(account => {
      const entry = this.quotas.get(account.id)
      const quota = entry?.quota ?? null
      return {
        id: account.id, name: account.name, ref: account.apiKeyEnv, enabled: account.enabled,
        configured: described[account.apiKeyEnv]?.configured === true,
        masked: described[account.apiKeyEnv]?.masked ?? null,
        quota, quotaSummary: quota ? summarizeQuota(quota) : null,
        quotaError: entry?.error ?? null, quotaFetchedAt: entry?.fetchedAt || undefined,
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

  sessionOf(accountId: string): string | undefined {
    for (const [session, id] of this.affinity) if (id === accountId) return session
    return undefined
  }

  setSessionPin(sessionId: string, accountId: string | null): void {
    const account = accountId === null ? null : this.config().accounts.find(a => a.id === accountId && a.enabled)
    if (accountId !== null && !account) throw new AccountError('Account is not available in the pool', 400, 'NOT_AVAILABLE')
    if (account) {
      this.pins.set(sessionId, account.id)
      this.affinity.set(sessionId, account.id)
      this.lastUsedAt.set(account.id, this.now())
    } else {
      this.pins.delete(sessionId)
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
    if (entry) entry.requestedAt = 0 // allow the next quota refresh to fetch fresh numbers
  }

  getLastUsedAt(accountId: string): number | undefined { return this.lastUsedAt.get(accountId) }

  private forgetSessionAccount(accountId: string): string | undefined {
    // Only used when an account is disabled/removed: drop affinity pointing at it.
    for (const [session, ref] of this.affinity) if (ref === accountId) this.affinity.delete(session)
    return undefined
  }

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
