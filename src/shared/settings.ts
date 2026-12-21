import {
  ACCOUNT_REF_PATTERN,
  DEFAULT_CONFIG,
  EDITABLE_SETTINGS,
  MAX_ACCOUNTS,
  NUMERIC_LIMITS,
  RETRY_MODES,
  SIDEBAR_VIEWS,
  THEME_MODES,
  TRANSPORTS,
  USAGE_DISPLAY_MODES,
  type AccountConfig,
  type EditableSettingKey,
  type NeuralwattConfig,
  type SettingsPatch,
} from './types.ts'

export class SettingsError extends Error {
  readonly code = 'INVALID_SETTINGS'
}

function fail(message: string): never {
  throw new SettingsError(message)
}

export function assertBaseURL(raw: unknown): string {
  if (typeof raw !== 'string') fail('Gateway URL must be a string')
  const text = raw.trim()
  if (text.length === 0) fail('Gateway URL is required')
  let url: URL
  try { url = new URL(text) } catch { fail('Gateway URL must be a valid URL') }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') fail('Gateway URL must use http or https')
  if (url.username || url.password) fail('Gateway URL must not embed credentials')
  if (url.search || url.hash) fail('Gateway URL must not include a query or fragment')
  return url.toString().replace(/\/+$/, '')
}

export function assertProxyURL(raw: unknown): string {
  if (raw === undefined || raw === null) return ''
  if (typeof raw !== 'string') fail('Proxy address must be a string')
  const text = raw.trim()
  if (text.length === 0) return ''
  let url: URL
  try { url = new URL(text) } catch { fail('Proxy address must be a valid URL') }
  if (!['http:', 'https:', 'socks5:', 'socks5h:'].includes(url.protocol)) {
    fail('Proxy address must use http://, https:// or socks5://')
  }
  if (!url.hostname || (url.pathname !== '' && url.pathname !== '/') || url.search || url.hash) {
    fail('Proxy address must contain a host and optional port, without a path, query or fragment')
  }
  return url.href
}

export function validateAccountConfig(value: unknown): AccountConfig {
  if (typeof value !== 'object' || value === null) fail('Account must be an object')
  const raw = value as Record<string, unknown>
  if (typeof raw.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(raw.id)) fail('Account id is invalid')
  if (typeof raw.name !== 'string' || raw.name.trim().length === 0 || raw.name.length > 60) fail('Account name must be 1–60 characters')
  if (typeof raw.apiKeyEnv !== 'string' || !ACCOUNT_REF_PATTERN.test(raw.apiKeyEnv)) fail('Account credential reference is invalid')
  if (typeof raw.enabled !== 'boolean') fail('Account enabled flag must be a boolean')
  return { id: raw.id, name: raw.name.trim(), apiKeyEnv: raw.apiKeyEnv, enabled: raw.enabled }
}

export function validateAccounts(value: unknown): AccountConfig[] {
  if (!Array.isArray(value)) fail('Accounts must be a list')
  if (value.length > MAX_ACCOUNTS) fail(`At most ${MAX_ACCOUNTS} accounts are supported`)
  const ids = new Set<string>()
  const refs = new Set<string>()
  return value.map((item) => {
    const account = validateAccountConfig(item)
    if (ids.has(account.id)) fail('Account ids must be unique')
    if (refs.has(account.apiKeyEnv)) fail('Account credential references must be unique')
    ids.add(account.id)
    refs.add(account.apiKeyEnv)
    return account
  })
}

function validateNumber(key: keyof typeof NUMERIC_LIMITS, raw: unknown): number {
  const limit = NUMERIC_LIMITS[key]
  if (typeof raw !== 'number' || !Number.isFinite(raw)) fail(`${limit.label} must be a number`)
  if (raw < limit.min || raw > limit.max) fail(`${limit.label} must be between ${limit.min} and ${limit.max}`)
  if (limit.step >= 1 && !Number.isInteger(raw)) fail(`${limit.label} must be an integer`)
  return raw
}

/** Validate an untrusted settings patch. Only editable keys are accepted. */
export function validateSettingsPatch(input: unknown): SettingsPatch {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) fail('Settings patch must be an object')
  const raw = input as Record<string, unknown>
  const patch: SettingsPatch = {}
  for (const key of Object.keys(raw)) {
    if (!(EDITABLE_SETTINGS as readonly string[]).includes(key)) fail(`Unknown or read-only setting: ${key}`)
  }
  if ('enabled' in raw) {
    if (typeof raw.enabled !== 'boolean') fail('Enabled must be a boolean')
    patch.enabled = raw.enabled
  }
  if ('autoEnableNewModels' in raw) {
    if (typeof raw.autoEnableNewModels !== 'boolean') fail('Automatically enable new models must be a boolean')
    patch.autoEnableNewModels = raw.autoEnableNewModels
  }
  if ('showSidebar' in raw) {
    if (typeof raw.showSidebar !== 'boolean') fail('Sidebar must be a boolean')
    patch.showSidebar = raw.showSidebar
  }
  if ('sidebarView' in raw) {
    if (!(SIDEBAR_VIEWS as readonly unknown[]).includes(raw.sidebarView)) fail('Sidebar view must be expanded, compact or minimal')
    patch.sidebarView = raw.sidebarView as NeuralwattConfig['sidebarView']
  }
  if ('theme' in raw) {
    if (!(THEME_MODES as readonly unknown[]).includes(raw.theme)) fail('Interface theme must be neuralwatt or harness')
    patch.theme = raw.theme as NeuralwattConfig['theme']
  }
  if ('barberShopBars' in raw) {
    if (typeof raw.barberShopBars !== 'boolean') fail('Barber-shop usage bars must be a boolean')
    patch.barberShopBars = raw.barberShopBars
  }
  if ('usageDisplay' in raw) {
    if (!(USAGE_DISPLAY_MODES as readonly unknown[]).includes(raw.usageDisplay)) fail('Input bar usage display must be auto, always or off')
    patch.usageDisplay = raw.usageDisplay as NeuralwattConfig['usageDisplay']
  }
  if ('baseURL' in raw) patch.baseURL = assertBaseURL(raw.baseURL)
  if ('transport' in raw) {
    if (!(TRANSPORTS as readonly unknown[]).includes(raw.transport)) fail('Transport must be websocket or http')
    patch.transport = raw.transport as NeuralwattConfig['transport']
  }
  if ('proxyURL' in raw) patch.proxyURL = assertProxyURL(raw.proxyURL)
  if ('retryMode' in raw) {
    if (!(RETRY_MODES as readonly unknown[]).includes(raw.retryMode)) fail('Retry mode must be normal or always')
    patch.retryMode = raw.retryMode as NeuralwattConfig['retryMode']
  }
  for (const key of Object.keys(NUMERIC_LIMITS) as Array<keyof typeof NUMERIC_LIMITS>) {
    if (key in raw) (patch as Record<string, unknown>)[key] = validateNumber(key, raw[key])
  }
  return patch
}

/** Build a complete trusted config from partially stored profile values. */
export function resolveConfig(raw: unknown): NeuralwattConfig {
  const source = typeof raw === 'object' && raw !== null ? raw as Record<string, unknown> : {}
  const config: NeuralwattConfig = {
    ...DEFAULT_CONFIG,
    accounts: DEFAULT_CONFIG.accounts.map(a => ({ ...a })),
    knownModelIds: [...DEFAULT_CONFIG.knownModelIds],
    modelVisibility: { ...DEFAULT_CONFIG.modelVisibility },
  }
  if (typeof source.enabled === 'boolean') config.enabled = source.enabled
  if (typeof source.autoEnableNewModels === 'boolean') config.autoEnableNewModels = source.autoEnableNewModels
  if (typeof source.showSidebar === 'boolean') config.showSidebar = source.showSidebar
  if ((SIDEBAR_VIEWS as readonly unknown[]).includes(source.sidebarView)) config.sidebarView = source.sidebarView as NeuralwattConfig['sidebarView']
  if ((THEME_MODES as readonly unknown[]).includes(source.theme)) config.theme = source.theme as NeuralwattConfig['theme']
  if (typeof source.barberShopBars === 'boolean') config.barberShopBars = source.barberShopBars
  if ((USAGE_DISPLAY_MODES as readonly unknown[]).includes(source.usageDisplay)) config.usageDisplay = source.usageDisplay as NeuralwattConfig['usageDisplay']
  if (typeof source.baseURL === 'string') config.baseURL = assertBaseURL(source.baseURL)
  // Transport is hidden for now while Neuralwatt serves streams over HTTP SSE
  // only; previously saved WebSocket choices resolve to HTTP until the option
  // becomes available again.
  config.transport = 'http'
  if (typeof source.proxyURL === 'string') config.proxyURL = assertProxyURL(source.proxyURL)
  if ((RETRY_MODES as readonly unknown[]).includes(source.retryMode)) config.retryMode = source.retryMode as NeuralwattConfig['retryMode']
  for (const key of Object.keys(NUMERIC_LIMITS) as Array<keyof typeof NUMERIC_LIMITS>) {
    if (typeof source[key] === 'number' && Number.isFinite(source[key])) {
      config[key] = validateNumber(key, source[key])
    }
  }
  if (source.accounts !== undefined) config.accounts = validateAccounts(source.accounts)
  if (Array.isArray(source.knownModelIds)) config.knownModelIds = source.knownModelIds.filter((id): id is string => typeof id === 'string')
  if (typeof source.modelVisibility === 'object' && source.modelVisibility !== null && !Array.isArray(source.modelVisibility)) {
    const visibility: Record<string, boolean> = {}
    for (const [id, value] of Object.entries(source.modelVisibility as Record<string, unknown>)) {
      if (typeof value === 'boolean') visibility[id] = value
    }
    config.modelVisibility = visibility
  }
  return config
}

/** Return the next visibility state after manually enabling or hiding one or more models. */
export function applyModelVisibility(
  config: Pick<NeuralwattConfig, 'knownModelIds' | 'modelVisibility'>,
  ids: readonly string[],
  enabled: boolean,
): { knownModelIds: string[]; modelVisibility: Record<string, boolean> } {
  const known = new Set(config.knownModelIds)
  const visibility: Record<string, boolean> = { ...config.modelVisibility }
  for (const id of ids) {
    if (typeof id !== 'string' || id.length === 0) continue
    known.add(id)
    visibility[id] = enabled
  }
  return { knownModelIds: [...known], modelVisibility: visibility }
}

/** Stream-key settings: only these fields force a new picker snapshot when changed. */
export function pickerSettingsKey(config: NeuralwattConfig): string {
  return JSON.stringify([config.modelVisibility, config.knownModelIds, config.baseURL, config.proxyURL])
}

export type { EditableSettingKey }
