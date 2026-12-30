/**
 * Shared contracts between the Neuralwatt Host and Client halves.
 * Everything here is plain data so both bundles can import it.
 */

export const PLUGIN_PACKAGE = 'dsh-neuralwatt'
export const PROVIDER_ID = 'neuralwatt'
export const DISPLAY_NAME = 'Neuralwatt'
export const SETTINGS_NAMESPACE = 'llm-neuralwatt'
export const PROFILE_ENTRY_ID = 'neuralwatt'
export const PAGE_PANEL_ID = 'neuralwatt'
export const SETTINGS_SECTION_ID = 'neuralwatt'
export const API_PREFIX = '/api/neuralwatt'

export const DEFAULT_BASE_URL = 'https://api.neuralwatt.com/v1'
export const DEFAULT_API_KEY_ENV = 'NEURALWATT_API_KEY'

export const ACCOUNT_REF_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/
export const MAX_ACCOUNTS = 20

export type Transport = 'websocket' | 'http'
export type UsageDisplayMode = 'auto' | 'always' | 'off'
export type RetryMode = 'normal' | 'always'
export type ThemeMode = 'neuralwatt' | 'harness'
export type SidebarView = 'expanded' | 'compact' | 'minimal'
export const TRANSPORTS: readonly Transport[] = ['websocket', 'http']
export const USAGE_DISPLAY_MODES: readonly UsageDisplayMode[] = ['auto', 'always', 'off']
export const RETRY_MODES: readonly RetryMode[] = ['normal', 'always']
export const THEME_MODES: readonly ThemeMode[] = ['neuralwatt', 'harness']
export const SIDEBAR_VIEWS: readonly SidebarView[] = ['expanded', 'compact', 'minimal']
export const ANALYTICS_RANGES = ['today', '7d', '30d', '90d'] as const
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number]

export interface AccountConfig {
  id: string
  name: string
  /** Credential reference (environment-variable shaped name) holding the API key. */
  apiKeyEnv: string
  enabled: boolean
}

export interface NeuralwattConfig {
  enabled: boolean
  accounts: AccountConfig[]
  autoEnableNewModels: boolean
  knownModelIds: string[]
  modelVisibility: Record<string, boolean>
  usageDisplay: UsageDisplayMode
  showSidebar: boolean
  /** How much of the usage card stays visible in the host sidebar. */
  sidebarView: SidebarView
  /** Palette for every plugin surface: Neuralwatt's warm/ink/terracotta look or the host's own theme tokens. */
  theme: ThemeMode
  /** Paint unfilled usage bar tracks with Neuralwatt's diagonal barber-shop hatch. */
  barberShopBars: boolean
  baseURL: string
  transport: Transport
  proxyURL: string
  refreshMinutes: number
  streamIdleTimeoutMs: number
  requestPreparationTimeoutMs: number
  requestTimeoutMs: number
  retryMode: RetryMode
  maxRetries: number
  maxRetryDelayMs: number
}

/** Settings as stored in the profile: every field optional until resolved against defaults. */
export type NeuralwattSettings = Partial<NeuralwattConfig>

export interface NumericLimit {
  min: number
  max: number
  step: number
  defaultValue: number
  label: string
  unit: string
}

export const NUMERIC_LIMITS = {
  refreshMinutes: { min: 1, max: 1440, step: 1, defaultValue: 60, label: 'Catalog cache', unit: 'min' },
  streamIdleTimeoutMs: { min: 1_000, max: 7_200_000, step: 1_000, defaultValue: 300_000, label: 'Stream idle timeout', unit: 'ms' },
  requestPreparationTimeoutMs: { min: 1_000, max: 600_000, step: 1_000, defaultValue: 60_000, label: 'Request preparation timeout', unit: 'ms' },
  requestTimeoutMs: { min: 1_000, max: 7_200_000, step: 1_000, defaultValue: 1_800_000, label: 'Request timeout', unit: 'ms' },
  maxRetries: { min: 0, max: 20, step: 1, defaultValue: 5, label: 'Max retries', unit: '' },
  maxRetryDelayMs: { min: 100, max: 600_000, step: 100, defaultValue: 30_000, label: 'Max retry delay', unit: 'ms' },
} as const satisfies Record<string, NumericLimit>

export type NumericSettingKey = keyof typeof NUMERIC_LIMITS

export const DEFAULT_CONFIG: Readonly<NeuralwattConfig> = Object.freeze({
  enabled: true,
  accounts: [],
  autoEnableNewModels: true,
  knownModelIds: [],
  modelVisibility: {},
  usageDisplay: 'auto',
  showSidebar: true,
  sidebarView: 'expanded',
  theme: 'neuralwatt',
  barberShopBars: true,
  baseURL: DEFAULT_BASE_URL,
  transport: 'http',
  proxyURL: '',
  refreshMinutes: NUMERIC_LIMITS.refreshMinutes.defaultValue,
  streamIdleTimeoutMs: NUMERIC_LIMITS.streamIdleTimeoutMs.defaultValue,
  requestPreparationTimeoutMs: NUMERIC_LIMITS.requestPreparationTimeoutMs.defaultValue,
  requestTimeoutMs: NUMERIC_LIMITS.requestTimeoutMs.defaultValue,
  retryMode: 'normal',
  maxRetries: NUMERIC_LIMITS.maxRetries.defaultValue,
  maxRetryDelayMs: NUMERIC_LIMITS.maxRetryDelayMs.defaultValue,
})

/** Settings the Advanced / Appearance forms may change through the settings API. */
export const EDITABLE_SETTINGS = [
  'enabled', 'autoEnableNewModels', 'usageDisplay', 'showSidebar', 'sidebarView', 'theme', 'barberShopBars', 'baseURL', 'transport', 'proxyURL',
  'refreshMinutes', 'streamIdleTimeoutMs', 'requestPreparationTimeoutMs', 'requestTimeoutMs',
  'retryMode', 'maxRetries', 'maxRetryDelayMs',
] as const
export type EditableSettingKey = (typeof EDITABLE_SETTINGS)[number]
export type SettingsPatch = Partial<Pick<NeuralwattSettings, EditableSettingKey>>

// ---------------------------------------------------------------------------
// Model catalog
// ---------------------------------------------------------------------------

export interface ModelPricing {
  inputPerMillion: number | null
  outputPerMillion: number | null
  cachedInputPerMillion: number | null
  currency: string
  pricingTbd: boolean
  serviceTier?: string | null
  flexDiscountMultiplier?: number | null
}

export interface ModelReasoning {
  mandatory: boolean
  defaultEnabled: boolean
  defaultEffort?: string
  supportedEfforts: string[]
  acceptedEfforts: string[]
}

export interface ModelInfo {
  id: string
  name: string
  description?: string
  providerName?: string
  contextWindow: number
  maxOutputTokens?: number
  inputModalities: string[]
  outputModalities: string[]
  pricing?: ModelPricing
  capabilities: Record<string, boolean>
  reasoning?: ModelReasoning
  priorityTier?: string
  deprecated?: boolean
  deprecatedMessage?: string
}

export interface CatalogSnapshot {
  models: ModelInfo[]
  fetchedAt: number
  /** Account identity whose key was used for the last successful fetch (empty for public scope). */
  scope?: string
  stale: boolean
  error?: string
}

// ---------------------------------------------------------------------------
// Quota
// ---------------------------------------------------------------------------

export interface QuotaUsageTotals {
  costUsd: number
  requests: number
  tokens: number
  energyKwh: number
}

export interface QuotaSubscription {
  plan: string
  status: string
  billingInterval?: string | null
  currentPeriodStart?: string | null
  currentPeriodEnd?: string | null
  autoRenew?: boolean | null
  kwhIncluded: number | null
  kwhUsed: number | null
  kwhRemaining: number | null
  inOverage: boolean | null
}

export interface QuotaDailyFree {
  kwhIncluded: number
  kwhUsed: number
  kwhRemaining: number
  resetAt?: string | null
  modelLabels: string[]
}

export interface QuotaKeyAllowance {
  limitUsd: number
  period: string
  spentUsd: number
  remainingUsd: number
  blocked: boolean
}

export interface QuotaSnapshot {
  fetchedAt: number
  snapshotAt?: string
  balance: {
    creditsRemainingUsd: number
    totalCreditsUsd: number
    creditsUsedUsd: number
    accountingMethod?: string
  } | null
  usage: {
    lifetime?: QuotaUsageTotals
    currentMonth?: QuotaUsageTotals
  } | null
  subscription: QuotaSubscription | null
  dailyFreeEnergy: QuotaDailyFree | null
  key: {
    name?: string | null
    allowance: QuotaKeyAllowance | null
  } | null
  rateLimitTier?: string | null
}

export interface QuotaMetric {
  key: 'period' | 'daily' | 'credits' | 'key'
  label: string
  /** 0..100+ used percentage; null when unknown. */
  usedPercent: number | null
  tone: UsageTone
  detail: string
  resetsAt?: string | null
}

export type UsageTone = 'normal' | 'elevated' | 'high' | 'exhausted' | 'unknown'

export interface QuotaSummary {
  metrics: QuotaMetric[]
  primary: QuotaMetric
  health: UsageTone
  available: boolean
  /** 0..1 remaining-fraction estimate used to rank accounts; 1 is freshest capacity. */
  headroom: number
}

// ---------------------------------------------------------------------------
// Accounts / analytics / state
// ---------------------------------------------------------------------------

export interface AccountView {
  id: string
  name: string
  ref: string
  enabled: boolean
  configured: boolean
  masked?: string | null
  quota: QuotaSnapshot | null
  quotaSummary: QuotaSummary | null
  quotaError?: string | null
  /** Consecutive failed quota refreshes; resets to zero after a successful refresh. */
  quotaFailureCount?: number
  quotaFetchedAt?: number
  /** Quota came from the on-disk cache and has not been confirmed by a live refresh this session. */
  quotaStale?: boolean
  lastUsedAt?: number
  requestsToday?: number
}

export interface SessionRouteView {
  accountId: string | null
  pinned: boolean
}

export interface UsageRecord {
  at: number
  accountId: string
  accountName: string
  model: string
  requestedModel?: string
  inputTokens: number
  outputTokens: number
  cachedTokens: number
  reasoningTokens?: number
  energyKwh?: number
  energyJoules?: number
  costUsd?: number
  /**
   * End-to-end request duration in milliseconds, from sending the request to
   * the last generated token (or to the complete response when nothing is
   * streamed). Includes time to first token and any inter-token pauses.
   */
  durationMs?: number
  /** Time from sending the request to the first generated token, in milliseconds. */
  ttftMs?: number
  /**
   * Decode window in milliseconds: the time between the first and the last
   * streamed content chunk. Absent for non-streamed or single-chunk responses,
   * where decode speed cannot be observed.
   */
  decodeMs?: number
  finishReason?: string
  transport?: string
}

export interface AnalyticsBucket {
  /** Local calendar day, YYYY-MM-DD. */
  date: string
  /** Short axis label such as "Dec 19". */
  label: string
  requests: number
  inputTokens: number
  outputTokens: number
  cachedTokens: number
  totalTokens: number
  costUsd: number
  energyKwh: number
  /** Median end-to-end output-token rate across timed requests, or null when none. */
  medianTokensPerSecond: number | null
  /** Highest single-request end-to-end output-token rate in this day, or null. */
  peakTokensPerSecond: number | null
  /** Lowest single-request end-to-end output-token rate in this day, ignoring zero-output requests, or null. */
  lowTokensPerSecond: number | null
  /** Median decode output-token rate across requests with a measured streaming window in this day, or null. */
  medianDecodeTokensPerSecond: number | null
  /** Highest single-request decode output-token rate in this day, or null. */
  peakDecodeTokensPerSecond: number | null
  /** Lowest single-request decode output-token rate in this day, or null. */
  lowDecodeTokensPerSecond: number | null
  /** Median time to first token in milliseconds across measured requests, or null. */
  medianTtftMs: number | null
  /** Highest single-request time to first token in milliseconds in this day, or null. */
  peakTtftMs: number | null
  /** Lowest single-request time to first token in milliseconds in this day, or null. */
  lowTtftMs: number | null
  /**
   * Cached tokens as a percentage of cached plus uncached input tokens for
   * this day (0–100), or null on days with no recorded input tokens.
   */
  cacheHitRate: number | null
}

export interface AnalyticsTotals {
  requests: number
  inputTokens: number
  outputTokens: number
  cachedTokens: number
  totalTokens: number
  costUsd: number
  energyKwh: number
  cacheHitRate: number
  avgCostPerRequest: number
  avgTokensPerRequest: number
  /** Median end-to-end output-token rate across timed requests, or null when none. */
  medianTokensPerSecond: number | null
  /** Highest single-request end-to-end output-token rate, or null when none had output tokens. */
  peakTokensPerSecond: number | null
  /** Lowest single-request end-to-end output-token rate, ignoring zero-output requests, or null. */
  lowTokensPerSecond: number | null
  /**
   * Median decode TPS across requests with an observable streaming window:
   * output tokens ÷ time between the first and last streamed content chunk.
   * Excludes time to first token, and is null when no request has a window.
   */
  medianDecodeTokensPerSecond: number | null
  /** Highest single-request decode TPS, or null when none had a streaming window. */
  peakDecodeTokensPerSecond: number | null
  /** Lowest single-request decode TPS, or null when none had a streaming window. */
  lowDecodeTokensPerSecond: number | null
  /** Median time to first token in milliseconds across measured requests, or null. */
  medianTtftMs: number | null
  /** Highest single-request time to first token in milliseconds, or null. */
  peakTtftMs: number | null
  /** Lowest single-request time to first token in milliseconds, or null. */
  lowTtftMs: number | null
}

export interface ModelBreakdownRow {
  model: string
  name: string
  requests: number
  inputTokens: number
  outputTokens: number
  cachedTokens: number
  totalTokens: number
  costUsd: number
  energyKwh: number
  costShare: number
  tokenShare: number
}

export interface AccountBreakdownRow {
  accountId: string
  name: string
  requests: number
  totalTokens: number
  costUsd: number
  energyKwh: number
}

/** One account's usage on one local calendar day inside the analytics range. */
export interface AccountDailyUsage {
  accountId: string
  date: string
  requests: number
  costUsd: number
  energyKwh: number
}

/** One model available in the dashboard's model filter. */
export interface ModelFilterOption {
  /** Stable key matched against each record's requested model, else resolved model id. */
  model: string
  name: string
}

export interface AnalyticsReport {
  range: AnalyticsRange
  /** Locale used for the report's day labels. */
  locale: string
  from: number
  to: number
  /**
   * Oldest and newest recorded request timestamps across history for this
   * account and model filters, independent of the requested range; null when
   * no requests exist.
   */
  oldestRecordAt: number | null
  newestRecordAt: number | null
  totals: AnalyticsTotals
  buckets: AnalyticsBucket[]
  byModel: ModelBreakdownRow[]
  /**
   * Models seen inside the range for the account filter, independent of the
   * requested model filter, so every option stays selectable.
   */
  modelOptions: ModelFilterOption[]
  byAccount: AccountBreakdownRow[]
  /** Sparse per-account daily usage inside the range, for per-account charts. */
  dailyByAccount: AccountDailyUsage[]
  /** Most recent requests inside the range, newest first (at most 10). */
  recent: UsageRecord[]
  generatedAt: number
}

export interface AppState {
  version: string
  writable: boolean
  config: NeuralwattConfig
  accounts: AccountView[]
  catalog: CatalogSnapshot
  /** Models currently enabled for the picker, in catalog order. */
  enabledModelIds: string[]
  analytics: AnalyticsReport
  sessionRoutes: Record<string, SessionRouteView>
  updatedAt: number
  /** True while at least one chat completion is streaming. */
  busy: boolean
  /** Present when the provider route could not be registered (for example a duplicate provider id). */
  routeError?: string
  /** Set once after absorbing a legacy `llm-pi-ai` Neuralwatt provider into this plugin. */
  migrationNote?: string
}

export interface ApiError {
  error: string
  code?: string
}

export type ApiResult<T> = { ok: true; value: T } | { ok: false; error: string; code?: string }

export function isModelEnabled(config: Pick<NeuralwattConfig, 'modelVisibility'>, id: string): boolean {
  return config.modelVisibility[id] !== false
}

/** True when the model can serve chat completions (filters decision / embedding entries). */
export function isChatModel(model: Pick<ModelInfo, 'outputModalities' | 'capabilities'>): boolean {
  const out = model.outputModalities
  const isText = out.length === 0 || out.some(m => m === 'text')
  return isText && model.capabilities.task === undefined
}
