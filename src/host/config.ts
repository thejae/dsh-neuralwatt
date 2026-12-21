import z from '@deepseek-ai/schemastery'
import {
  ACCOUNT_REF_PATTERN, DEFAULT_BASE_URL, MAX_ACCOUNTS, NUMERIC_LIMITS,
  RETRY_MODES, SIDEBAR_VIEWS, THEME_MODES, TRANSPORTS, USAGE_DISPLAY_MODES, type NeuralwattConfig,
} from '../shared/types.ts'
import { resolveConfig } from '../shared/settings.ts'

export type { NeuralwattConfig } from '../shared/types.ts'

export const DEFAULT_NEURALWATT_CONFIG = resolveConfig({})

function numericSetting<K extends keyof typeof NUMERIC_LIMITS>(key: K) {
  const limit = NUMERIC_LIMITS[key]
  return z.number().min(limit.min).max(limit.max).step(limit.step).default(limit.defaultValue)
}

const fields = {
  enabled: z.boolean().default(true),
  accounts: z.array(z.object({
    id: z.string().required(),
    name: z.string().required(),
    apiKeyEnv: z.string().role('credential-ref').pattern(ACCOUNT_REF_PATTERN).required(),
    enabled: z.boolean().default(true),
  })).max(MAX_ACCOUNTS).default([]),
  autoEnableNewModels: z.boolean().default(true),
  knownModelIds: z.array(z.string()).default([]),
  modelVisibility: z.dict(z.boolean()).default({}),
  usageDisplay: z.union(USAGE_DISPLAY_MODES.map(mode => z.const(mode))).default('auto'),
  showSidebar: z.boolean().default(true),
  sidebarView: z.union(SIDEBAR_VIEWS.map(view => z.const(view))).default('expanded'),
  theme: z.union(THEME_MODES.map(mode => z.const(mode))).default('neuralwatt'),
  barberShopBars: z.boolean().default(true),
  baseURL: z.string().default(DEFAULT_BASE_URL),
  transport: z.union(TRANSPORTS.map(mode => z.const(mode))).default('http'),
  proxyURL: z.string().default(''),
  refreshMinutes: numericSetting('refreshMinutes'),
  streamIdleTimeoutMs: numericSetting('streamIdleTimeoutMs'),
  requestPreparationTimeoutMs: numericSetting('requestPreparationTimeoutMs'),
  requestTimeoutMs: numericSetting('requestTimeoutMs'),
  retryMode: z.union(RETRY_MODES.map(mode => z.const(mode))).default('normal'),
  maxRetries: numericSetting('maxRetries'),
  maxRetryDelayMs: numericSetting('maxRetryDelayMs'),
}

export const PlainConfig = z.object(fields)

export type LiveConfig = { [K in keyof NeuralwattConfig]-?: { get(): NeuralwattConfig[K] } }

/**
 * The profile row schema. Every field is volatile and hidden so that the
 * plugin's own settings UI owns presentation while edits still apply live
 * (each save is followed by `loader/volatile-update`).
 */
export const Config = z.object(Object.fromEntries(
  Object.entries(fields).map(([key, schema]) => [key, schema.hidden().volatile()]),
)) as unknown as z<Partial<NeuralwattConfig>, LiveConfig>

export function isLiveConfig(value: unknown): value is LiveConfig {
  return typeof value === 'object' && value !== null && Object.keys(fields).every(key => {
    const field = (value as Record<string, unknown>)[key]
    return typeof field === 'object' && field !== null && typeof (field as { get?: unknown }).get === 'function'
  })
}

export function readConfig(config: LiveConfig): NeuralwattConfig {
  return resolveConfig(Object.fromEntries(
    Object.keys(fields).map(key => [key, config[key as keyof NeuralwattConfig].get()]),
  ))
}
