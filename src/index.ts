import { createRequire } from 'node:module'
import type { Context } from '@deepseek-ai/cordis'
import { credentialRef, resolveCredentialRef } from '@deepseek-ai/dsh-credentials'
import { LlmError, type AdapterRegistrationHandle } from '@deepseek-ai/dsh-llm'
import {
  Config, isLiveConfig, readConfig, type LiveConfig, type NeuralwattConfig,
} from './host/config.ts'
import {
  DISPLAY_NAME, PAGE_PANEL_ID, PLUGIN_PACKAGE, PROVIDER_ID, SETTINGS_NAMESPACE, type AccountView, type AnalyticsRange,
  type ApiResult, type AppState,
} from './shared/types.ts'
import { applyModelVisibility, SettingsError, pickerSettingsKey, validateSettingsPatch } from './shared/settings.ts'
import { errorMessage, HttpTransport } from './host/http.ts'
import { planLegacyMigration } from './host/migrate.ts'
import { AccountError, AccountService } from './host/accounts.ts'
import { ModelCatalog } from './host/catalog.ts'
import { UsageLedger } from './host/usage.ts'
import { NeuralwattAdapter, buildRetryPolicy } from './host/adapter.ts'
import { HttpError, parseLocale, parseRange, registerServerRoutes } from './host/server.ts'
import type { AttachmentsLike } from './host/chat.ts'

export { Config } from './host/config.ts'
export type { NeuralwattConfig, NeuralwattSettings } from './shared/types.ts'
export { PROVIDER_ID, DISPLAY_NAME, DEFAULT_BASE_URL, DEFAULT_CONFIG } from './shared/types.ts'
export { PAGE_PANEL_ID, PLUGIN_PACKAGE, SETTINGS_NAMESPACE }

export const name = 'dsh-neuralwatt'
export const inject = ['llm']

function packageVersion(): string {
  try {
    return String(createRequire(import.meta.url)('../package.json').version ?? '0.0.0')
  } catch {
    return '0.0.0'
  }
}

/**
 * Host entry: registers the Neuralwatt LLM provider route, keeps the model
 * catalog and per-account quota snapshots fresh, records usage locally and
 * serves the plugin's same-origin JSON API used by the browser UI.
 */
export function apply(ctx: Context, raw?: unknown): void {
  const live = (isLiveConfig(raw) ? raw : Config((raw ?? {}) as Partial<NeuralwattConfig> as never) as unknown as LiveConfig)
  const current = (): NeuralwattConfig => readConfig(live)
  current() // fail fast on malformed stored configuration
  const version = packageVersion()
  const http = new HttpTransport()
  const ledger = new UsageLedger()

  type EntryLike = { options?: { name?: string; config?: Record<string, unknown> } }
  type ConfigChange = (current: Record<string, unknown>) => Record<string, unknown>
  type ConfigEditorLike = {
    edit: (entry: unknown, change: ConfigChange) => Promise<void>
    /** Like `edit`, but also rewrites a row whose plugin is switched off or failed to activate. */
    editRow?: (entry: unknown, change: ConfigChange) => Promise<void>
    entries?: () => EntryLike[]
  }
  const editorOf = (): ConfigEditorLike | undefined => ctx.get('configEditor') as never
  const entryOf = (): unknown => (ctx.fiber as unknown as { entry?: unknown }).entry
  const writable = (): boolean => editorOf() !== undefined && entryOf() !== undefined

  const writeConfig = async (patch: Partial<NeuralwattConfig>): Promise<void> => {
    const editor = editorOf()
    const entry = entryOf()
    if (!editor || !entry) throw new Error('Live settings are unavailable in this profile (no configuration editor is mounted)')
    await editor.edit(entry, currentRaw => ({ ...currentRaw, ...patch }))
  }

  let registration: AdapterRegistrationHandle | undefined
  let routeError: string | undefined
  const migration = {
    done: false, busy: false, retries: 0,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
    note: undefined as string | undefined,
  }

  const refreshPickers = (): void => {
    try { (ctx as unknown as { emit(event: string, ...args: unknown[]): void }).emit('llm/models-updated', PROVIDER_ID) } catch { /* no pickers */ }
  }

  let catalog!: ModelCatalog
  const accounts = new AccountService({
    ctx, config: current, writeConfig, http,
    resolveKey: async (ref) => {
      const value = await resolveCredentialRef(ctx, credentialRef(ref))
      return value && value.trim().length > 0 ? value.trim() : undefined
    },
  })

  catalog = new ModelCatalog({
    config: current, http,
    resolveKey: async (ref) => {
      try {
        const value = await resolveCredentialRef(ctx, credentialRef(ref))
        return value && value.trim().length > 0 ? value.trim() : undefined
      } catch { return undefined }
    },
    applyVisibility: async (next) => {
      const config = current()
      if (sameVisibility(config, next)) return
      await writeConfig(next)
      refreshPickers()
    },
    onSnapshot: () => { refreshPickers() },
  })

  const adapter = new NeuralwattAdapter({
    config: current, http, accounts, catalog, usage: ledger,
    resolveKey: async (ref) => {
      const value = await resolveCredentialRef(ctx, credentialRef(ref))
      return value && value.trim().length > 0 ? value.trim() : undefined
    },
    attachments: () => ctx.get('attachments') as unknown as AttachmentsLike | undefined,
    onUsage: () => { refreshPickers() },
  })

  const syncAdapter = (): void => {
    const config = current()
    if (config.enabled && !registration) {
      try {
        registration = ctx.llm.registerAdapter([PROVIDER_ID], adapter)
        routeError = undefined
        ctx.logger?.info?.('dsh-neuralwatt: provider route registered')
      } catch (error) {
        routeError = error instanceof Error ? error.message : String(error)
        ctx.logger?.warn?.(`dsh-neuralwatt: could not register provider "${PROVIDER_ID}": ${routeError}`)
        // A profile that already configured Neuralwatt through llm-pi-ai owns the
        // route; absorb that provider into our account pool and retry.
        queueMigration()
      }
    } else if (!config.enabled && registration) {
      registration()
      registration = undefined
      routeError = undefined
    }
  }

  let policyKey = ''
  let endpointKey = ''
  let pickerKey = ''
  const sync = (): void => {
    const config = current()
    const nextPolicy = JSON.stringify(buildRetryPolicy(config))
    if (registration && nextPolicy !== policyKey) {
      try { registration.replace([PROVIDER_ID]) } catch { /* disposed */ }
    }
    policyKey = nextPolicy
    syncAdapter()
    const nextEndpoint = JSON.stringify([
      config.baseURL, config.proxyURL, config.accounts.map(a => [a.id, a.apiKeyEnv, a.enabled]),
    ])
    if (nextEndpoint !== endpointKey) {
      endpointKey = nextEndpoint
      catalog.invalidate()
      void catalog.ensureFresh(true).catch(() => {})
    }
    const nextPicker = pickerSettingsKey(config)
    if (nextPicker !== pickerKey) {
      pickerKey = nextPicker
      refreshPickers()
    }
  }

  /**
   * Integrate a `neuralwatt` provider already declared under `llm-pi-ai` in
   * the user's profile. Its credential reference and custom gateway URL move
   * into this plugin, and the old provider entry is removed so the two
   * plugins never fight over the same route id.
   */
  async function migrateLegacyPiAi(): Promise<'migrated' | 'none' | 'not-ready'> {
    if (migration.done || migration.busy) return 'none'
    const editor = editorOf()
    if (!editor || typeof editor.entries !== 'function' || !entryOf()) return 'not-ready'
    let entries: EntryLike[]
    try { entries = editor.entries() } catch { return 'not-ready' }
    const pi = entries.find(candidate => candidate.options?.name === '@deepseek-ai/dsh-llm-pi-ai')
    if (!pi) return 'not-ready'
    const providers = pi.options?.config?.providers
    const legacy = providers && typeof providers === 'object' ? (providers as Record<string, unknown>).neuralwatt : undefined
    if (legacy === undefined) return 'none'
    if (!current().enabled) return 'none'
    migration.busy = true
    try {
      const change: ConfigChange = currentRaw => {
        const existing = currentRaw.providers && typeof currentRaw.providers === 'object'
          ? currentRaw.providers as Record<string, unknown> : {}
        const nextProviders = { ...existing }
        delete nextProviders.neuralwatt
        return { ...currentRaw, providers: nextProviders }
      }
      // If pi-ai already lost the duplicate-route race its fiber is failed,
      // and only `editRow` accepts a failed row.
      if (typeof editor.editRow === 'function') await editor.editRow(pi, change)
      else await editor.edit(pi, change)
      const plan = planLegacyMigration(legacy, current())
      const patch: Partial<NeuralwattConfig> = {}
      if (plan.account) patch.accounts = [plan.account]
      if (plan.baseURL) patch.baseURL = plan.baseURL
      if (Object.keys(patch).length > 0) await writeConfig(patch)
      migration.done = true
      migration.retries = 0
      migration.note = plan.account
        ? `Migrated the existing Neuralwatt provider from llm-pi-ai: credential ${plan.account.apiKeyEnv} now feeds the "${plan.account.name}" account.`
        : 'Migrated the existing Neuralwatt provider from llm-pi-ai. Review the account pool and gateway URL.'
      ctx.logger?.info?.('dsh-neuralwatt: ' + migration.note)
      sync()
      return 'migrated'
    } catch (error) {
      ctx.logger?.warn?.(`dsh-neuralwatt: could not migrate the legacy llm-pi-ai Neuralwatt provider yet: ${errorMessage(error)}`)
      return 'not-ready'
    } finally {
      migration.busy = false
    }
  }

  function queueMigration(): void {
    if (migration.done || migration.busy || migration.timer !== undefined || migration.retries >= 8) return
    if (!current().enabled) return
    migration.retries += 1
    migration.timer = setTimeout(() => {
      migration.timer = undefined
      void migrateLegacyPiAi().then(result => {
        if (result === 'migrated') { sync(); return }
        if (result === 'not-ready' && !registration) queueMigration()
      })
    }, 350)
    migration.timer.unref?.()
  }

  ctx.effect(() => {
    sync()
    const startMigration = (): void => {
      void migrateLegacyPiAi().then(result => {
        if (result === 'migrated') sync()
        else if (result === 'not-ready') queueMigration()
      })
    }
    if (current().enabled) startMigration()
    void catalog.load().then(() => catalog.ensureFresh()).catch(() => {})
    void ledger.load().catch(() => {})
    void accounts.refreshAll(false).catch(() => {})
    const onVolatile = (): void => { sync() }
    const stop = (ctx as unknown as { on(event: string, listener: () => void): () => void }).on('loader/volatile-update', onVolatile)
    // llm-pi-ai swaps its route set atomically; once it drops `neuralwatt` the
    // freed route is ours to claim.
    const onAdapters = (): void => {
      if (!current().enabled || registration) return
      const timer = setTimeout(() => {
        if (!current().enabled || registration) return
        syncAdapter()
        if (!registration) queueMigration()
      }, 0)
      timer.unref?.()
    }
    const stopAdapters = (ctx as unknown as { on(event: string, listener: () => void): () => void }).on('llm/adapters-updated', onAdapters)
    return () => {
      if (migration.timer !== undefined) clearTimeout(migration.timer)
      migration.timer = undefined
      try { stop() } catch { /* already removed */ }
      try { stopAdapters() } catch { /* already removed */ }
      registration?.()
      registration = undefined
      adapter.dispose()
      accounts.dispose()
      void http.dispose()
      void ledger.dispose()
    }
  })

  // Background maintenance: refresh due quotas and the catalog while the plugin is mounted.
  ctx.effect(() => {
    const timer = setInterval(() => {
      if (!current().enabled) return
      void accounts.backgroundRefresh().catch(() => {})
      void catalog.ensureFresh().catch(() => {})
    }, 30_000)
    timer.unref?.()
    return () => { clearInterval(timer) }
  })

  // ---- State and API -------------------------------------------------------

  const analyticsOf = (range: AnalyticsRange, locale: string, accountId?: string, models?: readonly string[]) => {
    const names: Record<string, string> = {}
    for (const model of catalog.getSnapshot().models) names[model.id] = model.name
    return ledger.report(range, {
      locale, modelNames: names,
      ...(accountId ? { accountId } : {}),
      ...(models && models.length > 0 ? { models } : {}),
    })
  }

  const buildState = async (range: AnalyticsRange, locale: string): Promise<AppState> => {
    await catalog.load().catch(() => {})
    await ledger.load().catch(() => {})
    const config = current()
    const accountViews: AccountView[] = await accounts.accountsView()
    return {
      version,
      writable: writable(),
      config,
      accounts: accountViews,
      catalog: catalog.getSnapshot(),
      enabledModelIds: catalog.enabledModels().map(m => m.id),
      analytics: analyticsOf(range, locale),
      sessionRoutes: accounts.sessionRoutes(),
      updatedAt: Date.now(),
      busy: false,
      ...(routeError ? { routeError } : {}),
      ...(migration.note ? { migrationNote: migration.note } : {}),
    }
  }

  const mapError = (error: unknown): never => {
    if (error instanceof HttpError) throw error
    if (error instanceof AccountError) throw new HttpError(error.message, error.status, error.code)
    if (error instanceof SettingsError) throw new HttpError(error.message, 400, error.code)
    if (error instanceof LlmError) throw new HttpError(error.message, 400, error.code)
    throw error
  }

  registerServerRoutes(ctx, {
    state: async (query) => {
      const range = parseRange(query.get('range'))
      const locale = parseLocale(query.get('locale'))
      return buildState(range, locale)
    },
    analytics: async (query) => {
      const range = parseRange(query.get('range'))
      const locale = parseLocale(query.get('locale'))
      const account = query.get('account')
      const models = query.getAll('model').filter(model => model.length > 0)
      return analyticsOf(range, locale, account && account !== 'all' ? account : undefined, models)
    },
    settings: async (body) => {
      if (!writable()) throw new HttpError('Settings are read-only in this profile', 409, 'READ_ONLY')
      try {
        const patch = validateSettingsPatch(body.patch)
        await writeConfig(patch)
        sync()
        return { saved: true, keys: Object.keys(patch) }
      } catch (error) { return mapError(error) }
    },
    accounts: async (body) => {
      const action = String(body.action ?? '')
      try {
        if (action === 'add') {
          const account = await accounts.addAccount({ name: body.name, apiKey: body.apiKey, enabled: body.enabled })
          sync()
          return { account }
        }
        if (action === 'update') {
          const account = await accounts.updateAccount(String(body.id ?? ''), { name: body.name, enabled: body.enabled, apiKey: body.apiKey })
          sync()
          return { account }
        }
        if (action === 'remove') {
          if (typeof body.id !== 'string') throw new AccountError('Account id is required', 400, 'INVALID_ID')
          await accounts.removeAccount(body.id)
          sync()
          return { removed: true }
        }
        if (action === 'session-pin') {
          if (typeof body.sessionId !== 'string' || body.sessionId.length === 0) throw new AccountError('Session id is required', 400, 'INVALID_SESSION')
          accounts.setSessionPin(body.sessionId, body.accountId === null || body.accountId === undefined ? null : String(body.accountId))
          return { pinned: true }
        }
        throw new AccountError(`Unknown account action: ${action}`, 400, 'INVALID_ACTION')
      } catch (error) { return mapError(error) }
    },
    models: async (body) => {
      const action = String(body.action ?? '')
      try {
        if (action === 'refresh') {
          if (!current().enabled) throw new HttpError('Neuralwatt is disabled', 409, 'DISABLED')
          await catalog.ensureFresh(true)
          const snapshot = catalog.getSnapshot()
          if (snapshot.error && snapshot.models.length === 0) throw new HttpError(snapshot.error, 502, 'CATALOG_FAILED')
          refreshPickers()
          return { models: snapshot.models.length, stale: snapshot.stale, error: snapshot.error ?? null }
        }
        if (action === 'set-enabled') {
          if (!writable()) throw new HttpError('Settings are read-only in this profile', 409, 'READ_ONLY')
          const id = typeof body.id === 'string' ? body.id : ''
          if (!id) throw new HttpError('Model id is required', 400, 'INVALID_MODEL')
          if (typeof body.enabled !== 'boolean') throw new HttpError('Enabled must be a boolean', 400, 'INVALID_ENABLED')
          await writeConfig(applyModelVisibility(current(), [id], body.enabled))
          sync()
          refreshPickers()
          return { id, enabled: body.enabled }
        }
        if (action === 'set-enabled-many') {
          if (!writable()) throw new HttpError('Settings are read-only in this profile', 409, 'READ_ONLY')
          if (typeof body.enabled !== 'boolean') throw new HttpError('Enabled must be a boolean', 400, 'INVALID_ENABLED')
          if (!Array.isArray(body.ids) || body.ids.length > 2000 || body.ids.some(id => typeof id !== 'string' || id.length === 0 || id.length > 200)) {
            throw new HttpError('Model ids must be a list of strings', 400, 'INVALID_MODELS')
          }
          const ids = body.ids as string[]
          if (ids.length > 0) {
            await writeConfig(applyModelVisibility(current(), ids, body.enabled))
            sync()
            refreshPickers()
          }
          return { count: ids.length, enabled: body.enabled }
        }
        if (action === 'set-auto-enable') {
          if (!writable()) throw new HttpError('Settings are read-only in this profile', 409, 'READ_ONLY')
          if (typeof body.enabled !== 'boolean') throw new HttpError('Enabled must be a boolean', 400, 'INVALID_ENABLED')
          await writeConfig({ autoEnableNewModels: body.enabled })
          sync()
          return { autoEnableNewModels: body.enabled }
        }
        throw new HttpError(`Unknown models action: ${action}`, 400, 'INVALID_ACTION')
      } catch (error) { return mapError(error) }
    },
    quota: async () => {
      await accounts.refreshAll(true)
      return { refreshedAt: Date.now() }
    },
  })
}

function sameVisibility(
  config: Pick<NeuralwattConfig, 'knownModelIds' | 'modelVisibility'>,
  next: { knownModelIds: string[]; modelVisibility: Record<string, boolean> },
): boolean {
  const a = config.knownModelIds.slice().sort()
  const b = next.knownModelIds.slice().sort()
  if (a.length !== b.length || a.some((id, i) => id !== b[i])) return false
  const aKeys = Object.keys(config.modelVisibility)
  const bKeys = Object.keys(next.modelVisibility)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every(key => config.modelVisibility[key] === next.modelVisibility[key])
}

export type { ApiResult }
