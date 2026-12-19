import type { CatalogSnapshot, ModelInfo, NeuralwattConfig } from '../shared/types.ts'
import { isModelEnabled } from '../shared/types.ts'
import { parseModelCatalog, reconcileModelVisibility } from '../shared/quota.ts'
import { errorMessage, HttpTransport } from './http.ts'
import { dataPath, readJsonFile, writeJsonFile } from './storage.ts'

const DISPLAY_PUBLIC_SCOPE = 'public'

export interface CatalogDeps {
  config: () => NeuralwattConfig
  /** Resolve the API key for one account credential reference, or undefined when absent. */
  resolveKey: (ref: string) => Promise<string | undefined>
  /** Persist reconciled visibility state and tell the profile config to update. */
  applyVisibility: (next: { knownModelIds: string[]; modelVisibility: Record<string, boolean> }) => Promise<void> | void
  http: HttpTransport
  now?: () => number
  savePath?: string
  /** Called after every refresh attempt (success or failure). */
  onSnapshot?: () => void
}

interface CatalogFile {
  version: 1
  snapshot: CatalogSnapshot
  checkedRef?: string
}

/**
 * Cached Neuralwatt model catalog. One refresh is in flight at a time; a
 * failed refresh keeps the last known models and marks them stale.
 */
export class ModelCatalog {
  private snapshot: CatalogSnapshot = { models: [], fetchedAt: 0, stale: true }
  private loaded = false
  private loading: Promise<void> | undefined
  private inflight: Promise<void> | undefined
  private failedAt = 0
  private checkedRef: string | undefined
  private readonly now: () => number
  private readonly path: string

  constructor(private readonly deps: CatalogDeps) {
    this.now = deps.now ?? Date.now
    this.path = deps.savePath ?? dataPath('catalog.json')
  }

  async load(): Promise<void> {
    if (this.loaded) return
    if (this.loading) return this.loading
    this.loading = (async () => {
      const file = await readJsonFile<CatalogFile>(this.path)
      if (file?.snapshot && Array.isArray(file.snapshot.models)) {
        const models = file.snapshot.models.filter((m): m is ModelInfo =>
          typeof m === 'object' && m !== null && typeof m.id === 'string' && typeof m.name === 'string')
        this.snapshot = {
          models,
          fetchedAt: typeof file.snapshot.fetchedAt === 'number' ? file.snapshot.fetchedAt : 0,
          scope: typeof file.snapshot.scope === 'string' ? file.snapshot.scope : undefined,
          stale: true,
        }
        this.checkedRef = file.checkedRef
      }
      this.loaded = true
    })().finally(() => { this.loading = undefined })
    return this.loading
  }

  getSnapshot(): CatalogSnapshot {
    return this.snapshot
  }

  enabledModels(): ModelInfo[] {
    const config = this.deps.config()
    return this.snapshot.models.filter(model => isModelEnabled(config, model.id))
  }

  invalidate(): void {
    this.snapshot = { ...this.snapshot, fetchedAt: 0 }
    this.failedAt = 0
    this.checkedRef = undefined
  }

  private fresh(ttlMinutes: number): boolean {
    return this.snapshot.fetchedAt > 0 && this.now() - this.snapshot.fetchedAt < Math.max(1, ttlMinutes) * 60_000
  }

  /** Refresh when the cache is older than `refreshMinutes` (or empty). */
  async ensureFresh(force = false): Promise<void> {
    await this.load()
    const config = this.deps.config()
    if (!force && this.fresh(config.refreshMinutes)) return
    if (!force && this.failedAt > 0 && this.now() - this.failedAt < 15_000) return
    return this.refresh()
  }

  async refresh(): Promise<void> {
    if (this.inflight) return this.inflight
    const request = this.doRefresh().finally(() => {
      if (this.inflight === request) this.inflight = undefined
    })
    this.inflight = request
    return request
  }

  private async doRefresh(): Promise<void> {
    await this.load()
    const config = this.deps.config()
    const url = `${config.baseURL.replace(/\/+$/, '')}/models`
    const accounts = config.accounts.filter(a => a.enabled)
    const candidates: Array<{ ref?: string; key?: string }> = []
    for (const account of accounts) {
      try {
        const key = await this.deps.resolveKey(account.apiKeyEnv)
        if (key) candidates.push({ ref: account.apiKeyEnv, key })
      } catch { /* ignore unavailable credential */ }
    }
    candidates.push({}) // public, unauthenticated fallback
    let lastError: unknown
    for (const candidate of candidates) {
      try {
        const headers: Record<string, string> = { Accept: 'application/json', 'User-Agent': 'dsh-neuralwatt' }
        if (candidate.key) headers.Authorization = `Bearer ${candidate.key}`
        const response = await this.deps.http.fetch(url, {
          method: 'GET', headers, signal: AbortSignal.timeout(15_000),
        }, config.proxyURL)
        if (!response.ok) {
          const text = await response.text().catch(() => '')
          throw new Error(`HTTP ${response.status}${text ? ': ' + text.slice(0, 160) : ''}`)
        }
        const raw = await response.json()
        const parsed = parseModelCatalog(raw)
        if (parsed.models.length === 0) throw new Error('gateway returned no chat models')
        const now = this.now()
        this.snapshot = {
          models: parsed.models,
          fetchedAt: now,
          scope: parsed.scope ?? (candidate.ref ? 'customer' : DISPLAY_PUBLIC_SCOPE),
          stale: false,
        }
        this.failedAt = 0
        this.checkedRef = candidate.ref
        await this.reconcile()
        await writeJsonFile(this.path, { version: 1, snapshot: this.snapshot, checkedRef: candidate.ref } satisfies CatalogFile)
        this.deps.onSnapshot?.()
        return
      } catch (error) {
        lastError = error
      }
    }
    this.failedAt = this.now()
    this.snapshot = {
      ...this.snapshot,
      stale: true,
      error: `Could not refresh the Neuralwatt catalog: ${errorMessage(lastError)}`,
    }
    this.deps.onSnapshot?.()
  }

  private async reconcile(): Promise<void> {
    const config = this.deps.config()
    const next = reconcileModelVisibility(this.snapshot.models.map(m => m.id), config)
    if (!next.changed) return
    await this.deps.applyVisibility({ knownModelIds: next.knownModelIds, modelVisibility: next.modelVisibility })
  }
}
