import {
  API_PREFIX, type AnalyticsRange, type AnalyticsReport, type ApiResult, type AppState, type SettingsPatch,
} from '../shared/types.ts'

declare const __NW_VERSION__: string | undefined

/** Version baked into this browser bundle at build time ('dev' under Vitest). */
export const UI_VERSION: string = typeof __NW_VERSION__ === 'string' ? __NW_VERSION__ : 'dev'

export type Scheme = 'light' | 'dark'
export interface SchemeSource {
  getSnapshot(): Scheme
  subscribe(listener: () => void): () => void
}

export interface ClientSnapshot {
  status: 'idle' | 'loading' | 'ready' | 'error'
  state: AppState | null
  refreshing: boolean
  error: string | null
}

async function api<T>(path: string, init?: { method?: 'GET' | 'POST'; body?: unknown }): Promise<T> {
  let response: Response
  try {
    response = await fetch(API_PREFIX + path, {
      method: init?.method ?? 'GET',
      credentials: 'same-origin',
      headers: init?.body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(45_000),
    })
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(`Cannot reach the Neuralwatt host API (${reason})`)
  }
  let payload: ApiResult<T> | null = null
  try { payload = await response.json() as ApiResult<T> } catch { /* non-JSON error body */ }
  if (!payload || payload.ok !== true) {
    const message = payload && 'error' in payload ? payload.error : `HTTP ${response.status}`
    throw new Error(message)
  }
  return payload.value
}

/**
 * Browser-side facade: one shared snapshot store fed by the Host JSON API,
 * with actions and polling. Components subscribe through useSyncExternalStore.
 */
export class NeuralwattClient {
  private snapshot: ClientSnapshot = { status: 'idle', state: null, refreshing: false, error: null }
  private readonly listeners = new Set<() => void>()
  private range: AnalyticsRange = '30d'
  private inflight: Promise<void> | undefined
  private timer: ReturnType<typeof setInterval> | undefined
  private visibilityHandler: (() => void) | undefined
  private disposed = false

  constructor(
    private readonly getLocale: () => string,
    readonly scheme: SchemeSource,
    private readonly openPanel: (id: string) => boolean,
  ) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  getSnapshot = (): ClientSnapshot => this.snapshot

  private set(next: ClientSnapshot): void {
    this.snapshot = next
    for (const listener of [...this.listeners]) listener()
  }

  notify(): void {
    this.set({ ...this.snapshot })
  }

  ensureLoaded(): void {
    if (this.snapshot.status === 'idle') void this.refresh()
  }

  getRange(): AnalyticsRange { return this.range }

  async refresh(): Promise<void> {
    if (this.disposed) return
    if (this.inflight) return this.inflight
    const request = this.load().finally(() => { if (this.inflight === request) this.inflight = undefined })
    this.inflight = request
    return request
  }

  private async load(): Promise<void> {
    this.set({ ...this.snapshot, status: this.snapshot.state ? this.snapshot.status : 'loading', refreshing: true })
    try {
      const locale = encodeURIComponent(this.getLocale() || 'en')
      const state = await api<AppState>(`/state?range=${this.range}&locale=${locale}`)
      if (this.disposed) return
      this.set({ status: 'ready', state, refreshing: false, error: null })
    } catch (error) {
      if (this.disposed) return
      this.set({
        ...this.snapshot, status: this.snapshot.state ? 'ready' : 'error', refreshing: false,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  start(): () => void {
    this.ensureLoaded()
    this.timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      if (this.inflight) return
      void this.refresh()
    }, 20_000)
    if (typeof document !== 'undefined') {
      this.visibilityHandler = () => { if (document.visibilityState === 'visible') void this.refresh() }
      document.addEventListener('visibilitychange', this.visibilityHandler)
    }
    return () => { this.dispose() }
  }

  dispose(): void {
    this.disposed = true
    if (this.timer !== undefined) clearInterval(this.timer)
    this.timer = undefined
    if (this.visibilityHandler && typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.visibilityHandler)
    this.visibilityHandler = undefined
  }

  openPage(): boolean {
    return this.openPanel('neuralwatt')
  }

  async fetchAnalytics(range: AnalyticsRange, account = 'all'): Promise<AnalyticsReport> {
    const locale = encodeURIComponent(this.getLocale() || 'en')
    return api<AnalyticsReport>(`/analytics?range=${range}&locale=${locale}&account=${encodeURIComponent(account)}`)
  }

  async setRange(range: AnalyticsRange): Promise<void> {
    if (this.range === range) return
    this.range = range
    await this.refresh()
  }

  async saveSettings(patch: SettingsPatch): Promise<void> {
    await api('/settings', { method: 'POST', body: { patch } })
    await this.refresh()
  }

  async account(body: Record<string, unknown>): Promise<unknown> {
    const value = await api('/accounts', { method: 'POST', body })
    await this.refresh()
    return value
  }

  async models(body: Record<string, unknown>): Promise<unknown> {
    const value = await api('/models', { method: 'POST', body })
    await this.refresh()
    return value
  }

  async refreshQuota(): Promise<void> {
    await api('/quota', { method: 'POST', body: {} })
    await this.refresh()
  }
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
