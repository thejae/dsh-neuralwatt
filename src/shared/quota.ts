import {
  isChatModel,
  type ModelInfo,
  type ModelPricing,
  type ModelReasoning,
  type QuotaDailyFree,
  type QuotaKeyAllowance,
  type QuotaMetric,
  type QuotaSnapshot,
  type QuotaSubscription,
  type QuotaSummary,
  type QuotaUsageTotals,
  type UsageTone,
} from './types.ts'

type Obj = Record<string, unknown>

function obj(value: unknown): Obj | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Obj : null
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function bool(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function normalizeTotals(value: unknown): QuotaUsageTotals | undefined {
  const raw = obj(value)
  if (!raw) return undefined
  return {
    costUsd: num(raw.cost_usd) ?? 0,
    requests: num(raw.requests) ?? 0,
    tokens: num(raw.tokens) ?? 0,
    energyKwh: num(raw.energy_kwh) ?? 0,
  }
}

function normalizeSubscription(value: unknown): QuotaSubscription | null {
  const raw = obj(value)
  if (!raw) return null
  return {
    plan: str(raw.plan) ?? 'unknown',
    status: str(raw.status) ?? 'unknown',
    billingInterval: str(raw.billing_interval),
    currentPeriodStart: str(raw.current_period_start),
    currentPeriodEnd: str(raw.current_period_end),
    autoRenew: bool(raw.auto_renew),
    kwhIncluded: num(raw.kwh_included),
    kwhUsed: num(raw.kwh_used),
    kwhRemaining: num(raw.kwh_remaining),
    inOverage: bool(raw.in_overage),
  }
}

function normalizeDailyFree(value: unknown): QuotaDailyFree | null {
  const raw = obj(value)
  if (!raw) return null
  const kwhIncluded = num(raw.kwh_included)
  const kwhUsed = num(raw.kwh_used)
  if (kwhIncluded === null && kwhUsed === null) return null
  return {
    kwhIncluded: kwhIncluded ?? 0,
    kwhUsed: kwhUsed ?? 0,
    kwhRemaining: num(raw.kwh_remaining) ?? Math.max(0, (kwhIncluded ?? 0) - (kwhUsed ?? 0)),
    resetAt: str(raw.reset_at),
    modelLabels: strList(raw.model_labels),
  }
}

function normalizeAllowance(value: unknown): QuotaKeyAllowance | null {
  const raw = obj(value)
  if (!raw) return null
  const limitUsd = num(raw.limit_usd)
  if (limitUsd === null) return null
  return {
    limitUsd,
    period: str(raw.period) ?? 'monthly',
    spentUsd: num(raw.spent_usd) ?? 0,
    remainingUsd: num(raw.remaining_usd) ?? 0,
    blocked: bool(raw.blocked) === true,
  }
}

/**
 * Defensive normalization of `GET /v1/quota`. Unknown fields are dropped and
 * malformed sections collapse to nulls instead of reaching the UI.
 */
export function normalizeQuota(raw: unknown, fetchedAt = Date.now()): QuotaSnapshot {
  const root = obj(raw) ?? {}
  const balance = obj(root.balance)
  const usage = obj(root.usage)
  const limits = obj(root.limits)
  const key = obj(root.key)
  return {
    fetchedAt,
    snapshotAt: str(root.snapshot_at) ?? undefined,
    balance: balance
      ? {
          creditsRemainingUsd: num(balance.credits_remaining_usd) ?? 0,
          totalCreditsUsd: num(balance.total_credits_usd) ?? 0,
          creditsUsedUsd: num(balance.credits_used_usd) ?? 0,
          accountingMethod: str(balance.accounting_method) ?? undefined,
        }
      : null,
    usage: usage
      ? {
          ...(normalizeTotals(usage.lifetime) ? { lifetime: normalizeTotals(usage.lifetime) } : {}),
          ...(normalizeTotals(usage.current_month) ? { currentMonth: normalizeTotals(usage.current_month) } : {}),
        }
      : null,
    subscription: normalizeSubscription(root.subscription),
    dailyFreeEnergy: normalizeDailyFree(root.daily_free_energy),
    key: key
      ? { name: str(key.name), allowance: normalizeAllowance(key.allowance) }
      : null,
    rateLimitTier: limits ? str(limits.rate_limit_tier) : null,
  }
}

function normalizeCachedTotals(value: unknown): QuotaUsageTotals | undefined {
  const raw = obj(value)
  if (!raw) return undefined
  return {
    costUsd: num(raw.costUsd) ?? 0,
    requests: num(raw.requests) ?? 0,
    tokens: num(raw.tokens) ?? 0,
    energyKwh: num(raw.energyKwh) ?? 0,
  }
}

function normalizeCachedAllowance(value: unknown): QuotaKeyAllowance | null {
  const raw = obj(value)
  if (!raw) return null
  const limitUsd = num(raw.limitUsd)
  if (limitUsd === null) return null
  return {
    limitUsd,
    period: str(raw.period) ?? 'monthly',
    spentUsd: num(raw.spentUsd) ?? 0,
    remainingUsd: num(raw.remainingUsd) ?? 0,
    blocked: bool(raw.blocked) === true,
  }
}

/**
 * Validate a `QuotaSnapshot` read back from the host's on-disk cache. The
 * cache stores the already-normalized camelCase shape, so this mirrors
 * `normalizeQuota`'s defensiveness without expecting snake_case API fields.
 * Returns null for anything unusable, including snapshots with no metrics.
 */
export function normalizeCachedQuota(value: unknown): QuotaSnapshot | null {
  const root = obj(value)
  if (!root) return null
  const fetchedAt = num(root.fetchedAt)
  if (fetchedAt === null || fetchedAt <= 0) return null

  const balanceRaw = obj(root.balance)
  const balance: QuotaSnapshot['balance'] = balanceRaw
    ? {
        creditsRemainingUsd: num(balanceRaw.creditsRemainingUsd) ?? 0,
        totalCreditsUsd: num(balanceRaw.totalCreditsUsd) ?? 0,
        creditsUsedUsd: num(balanceRaw.creditsUsedUsd) ?? 0,
        accountingMethod: str(balanceRaw.accountingMethod) ?? undefined,
      }
    : null

  const usageRaw = obj(root.usage)
  let usage: QuotaSnapshot['usage'] = null
  if (usageRaw) {
    const lifetime = normalizeCachedTotals(usageRaw.lifetime)
    const currentMonth = normalizeCachedTotals(usageRaw.currentMonth)
    usage = {
      ...(lifetime ? { lifetime } : {}),
      ...(currentMonth ? { currentMonth } : {}),
    }
  }

  const subscriptionRaw = obj(root.subscription)
  const subscription: QuotaSubscription | null = subscriptionRaw
    ? {
        plan: str(subscriptionRaw.plan) ?? 'unknown',
        status: str(subscriptionRaw.status) ?? 'unknown',
        billingInterval: str(subscriptionRaw.billingInterval),
        currentPeriodStart: str(subscriptionRaw.currentPeriodStart),
        currentPeriodEnd: str(subscriptionRaw.currentPeriodEnd),
        autoRenew: bool(subscriptionRaw.autoRenew),
        kwhIncluded: num(subscriptionRaw.kwhIncluded),
        kwhUsed: num(subscriptionRaw.kwhUsed),
        kwhRemaining: num(subscriptionRaw.kwhRemaining),
        inOverage: bool(subscriptionRaw.inOverage),
      }
    : null

  const freeRaw = obj(root.dailyFreeEnergy)
  let dailyFreeEnergy: QuotaDailyFree | null = null
  if (freeRaw) {
    const kwhIncluded = num(freeRaw.kwhIncluded)
    const kwhUsed = num(freeRaw.kwhUsed)
    if (kwhIncluded !== null || kwhUsed !== null) {
      dailyFreeEnergy = {
        kwhIncluded: kwhIncluded ?? 0,
        kwhUsed: kwhUsed ?? 0,
        kwhRemaining: num(freeRaw.kwhRemaining) ?? Math.max(0, (kwhIncluded ?? 0) - (kwhUsed ?? 0)),
        resetAt: str(freeRaw.resetAt),
        modelLabels: strList(freeRaw.modelLabels),
      }
    }
  }

  const keyRaw = obj(root.key)
  const key: QuotaSnapshot['key'] = keyRaw
    ? { name: str(keyRaw.name), allowance: normalizeCachedAllowance(keyRaw.allowance) }
    : null

  const snapshot: QuotaSnapshot = {
    fetchedAt,
    snapshotAt: str(root.snapshotAt) ?? undefined,
    balance,
    usage,
    subscription,
    dailyFreeEnergy,
    key,
    rateLimitTier: str(root.rateLimitTier),
  }
  return quotaMetrics(snapshot).length > 0 ? snapshot : null
}

export function usageTone(usedPercent: number | null): UsageTone {
  if (usedPercent === null) return 'unknown'
  if (usedPercent >= 100) return 'exhausted'
  if (usedPercent >= 80) return 'high'
  if (usedPercent >= 60) return 'elevated'
  return 'normal'
}

function percent(used: number, included: number): number | null {
  if (!Number.isFinite(used) || !Number.isFinite(included) || included <= 0) return null
  return Math.max(0, (used / included) * 100)
}

function fmtKwh(value: number, digits = 2): string {
  if (value >= 100) return value.toFixed(0)
  if (value >= 1) return value.toFixed(digits)
  return value.toFixed(Math.min(4, digits + 1))
}

function fmtUsd(value: number): string {
  const abs = Math.abs(value)
  if (abs >= 1000) return value.toFixed(0)
  if (abs >= 1) return value.toFixed(2)
  return value.toFixed(4)
}

export function quotaMetrics(quota: QuotaSnapshot | null): QuotaMetric[] {
  if (!quota) return []
  const metrics: QuotaMetric[] = []
  const sub = quota.subscription
  if (sub && (sub.kwhIncluded ?? 0) > 0) {
    const used = sub.kwhUsed ?? 0
    const included = sub.kwhIncluded ?? 0
    const usedPercent = percent(used, included)
    metrics.push({
      key: 'period',
      label: 'Period allowance',
      usedPercent,
      tone: usageTone(usedPercent),
      detail: `${fmtKwh(used)} of ${fmtKwh(included)} kWh used · ${fmtKwh(Math.max(0, sub.kwhRemaining ?? included - used))} kWh left`,
      resetsAt: sub.currentPeriodEnd,
    })
  }
  const free = quota.dailyFreeEnergy
  if (free && free.kwhIncluded > 0) {
    const usedPercent = percent(free.kwhUsed, free.kwhIncluded)
    metrics.push({
      key: 'daily',
      label: 'Daily free energy',
      usedPercent,
      tone: usageTone(usedPercent),
      detail: `${fmtKwh(free.kwhUsed, 3)} of ${fmtKwh(free.kwhIncluded, 3)} kWh used${free.modelLabels.length ? ' · ' + free.modelLabels.join(', ') : ''}`,
      resetsAt: free.resetAt,
    })
  }
  const balance = quota.balance
  if (balance && balance.totalCreditsUsd > 0) {
    const usedPercent = percent(balance.creditsUsedUsd, balance.totalCreditsUsd)
    metrics.push({
      key: 'credits',
      label: 'Credits',
      usedPercent,
      tone: usageTone(usedPercent),
      detail: `$${fmtUsd(Math.max(0, balance.creditsRemainingUsd))} remaining of $${fmtUsd(balance.totalCreditsUsd)}`,
    })
  }
  const allowance = quota.key?.allowance
  if (allowance) {
    const usedPercent = allowance.blocked ? 100 : percent(allowance.spentUsd, allowance.limitUsd)
    metrics.push({
      key: 'key',
      label: 'Key allowance',
      usedPercent,
      tone: allowance.blocked ? 'exhausted' : usageTone(usedPercent),
      detail: `$${fmtUsd(Math.max(0, allowance.remainingUsd))} of $${fmtUsd(allowance.limitUsd)} left this ${allowance.period}`,
    })
  }
  return metrics
}

const TONE_ORDER: Record<UsageTone, number> = { unknown: 0, normal: 1, elevated: 2, high: 3, exhausted: 4 }

export function worstTone(tones: readonly UsageTone[]): UsageTone {
  let worst: UsageTone = 'unknown'
  for (const tone of tones) if (TONE_ORDER[tone] > TONE_ORDER[worst]) worst = tone
  return worst
}

export function summarizeQuota(quota: QuotaSnapshot | null): QuotaSummary {
  const metrics = quotaMetrics(quota)
  const primary: QuotaMetric = metrics.find(m => m.key === 'period')
    ?? metrics.find(m => m.key === 'daily')
    ?? metrics.find(m => m.key === 'credits')
    ?? metrics.find(m => m.key === 'key')
    ?? { key: 'credits', label: 'Quota', usedPercent: null, tone: 'unknown', detail: 'No quota data yet' }
  const health = worstTone(metrics.map(m => m.tone))
  let headroom = 0
  let known = false
  for (const metric of metrics) {
    if (metric.usedPercent === null) continue
    known = true
    headroom = Math.max(headroom, Math.max(0, 1 - metric.usedPercent / 100))
  }
  if (!known) headroom = 0.5
  const blocked = quota?.key?.allowance?.blocked === true
    || (quota?.subscription !== null && quota?.subscription !== undefined && quota.subscription.status !== 'active'
      && quota.subscription.status !== 'trialing' && quota.subscription.status !== 'past_due' && quota.subscription.status !== 'canceling')
  const exhausted = blocked || (metrics.length > 0 && metrics.every(m =>
    m.usedPercent !== null && m.usedPercent >= 100 && (m.key === 'credits' || m.key === 'key' || m.key === 'period' || m.key === 'daily')))
  const available = !blocked && !(health === 'exhausted' && headroom <= 0)
  return { metrics, primary, health, available, headroom: available ? Math.min(1, headroom) : 0 }
}

// ---------------------------------------------------------------------------
// Model catalog normalization
// ---------------------------------------------------------------------------

function normalizePricing(value: unknown): ModelPricing | undefined {
  const raw = obj(value)
  if (!raw) return undefined
  return {
    inputPerMillion: num(raw.input_per_million),
    outputPerMillion: num(raw.output_per_million),
    cachedInputPerMillion: num(raw.cached_input_per_million),
    currency: str(raw.currency) ?? 'USD',
    pricingTbd: raw.pricing_tbd === true,
    serviceTier: str(raw.service_tier),
    flexDiscountMultiplier: num(raw.flex_discount_multiplier),
  }
}

function normalizeReasoning(value: unknown): ModelReasoning | undefined {
  const raw = obj(value)
  if (!raw) return undefined
  const supported = strList(raw.supported_efforts)
  const accepted = strList(raw.accepted_efforts)
  if (supported.length === 0 && accepted.length === 0) return undefined
  return {
    mandatory: raw.mandatory === true,
    defaultEnabled: raw.default_enabled !== false,
    defaultEffort: str(raw.default_effort) ?? undefined,
    supportedEfforts: supported.length > 0 ? supported : accepted,
    acceptedEfforts: accepted,
  }
}

/** Parse one model entry from `GET /v1/models`. Returns null for unusable entries. */
export function normalizeModel(value: unknown): ModelInfo | null {
  const raw = obj(value)
  if (!raw) return null
  const id = str(raw.id)
  if (!id) return null
  const meta = obj(raw.metadata) ?? {}
  const arch = obj(raw.architecture) ?? {}
  const limits = obj(meta.limits) ?? {}
  const capsRaw = obj(meta.capabilities) ?? {}
  const capabilities: Record<string, boolean> = {}
  for (const [key, val] of Object.entries(capsRaw)) if (typeof val === 'boolean') capabilities[key] = val
  const maxOut = num(limits.max_output_tokens)
  const context = num(limits.max_context_length) ?? num(raw.max_model_len) ?? 0
  const input = strList(arch.input_modalities)
  const output = strList(arch.output_modalities)
  return {
    id,
    name: str(meta.display_name) ?? id,
    description: str(meta.description) ?? undefined,
    providerName: str(meta.provider) ?? undefined,
    contextWindow: Math.max(0, context),
    ...(maxOut !== null && maxOut > 0 ? { maxOutputTokens: maxOut } : {}),
    inputModalities: input.length > 0 ? input : ['text'],
    outputModalities: output.length > 0 ? output : ['text'],
    pricing: normalizePricing(meta.pricing),
    capabilities,
    reasoning: normalizeReasoning(meta.reasoning),
    priorityTier: str(meta.priority_tier) ?? undefined,
    deprecated: meta.deprecated === true,
    deprecatedMessage: str(meta.deprecated_message) ?? undefined,
  }
}

export interface ParsedCatalog {
  models: ModelInfo[]
  scope?: string
}

/** Parse `GET /v1/models`; filters non-chat entries and de-duplicates ids. */
export function parseModelCatalog(raw: unknown): ParsedCatalog {
  const root = obj(raw)
  const data = Array.isArray(root?.data) ? root!.data : Array.isArray(raw) ? raw : []
  const seen = new Set<string>()
  const models: ModelInfo[] = []
  for (const item of data) {
    const model = normalizeModel(item)
    if (!model || seen.has(model.id) || !isChatModel(model)) continue
    seen.add(model.id)
    models.push(model)
  }
  return { models, scope: str(root?.scope) ?? undefined }
}

/**
 * Reconcile auto-enable state with a fresh catalog.
 * New ids inherit the auto-enable preference; manual choices survive; ids that
 * disappeared are forgotten so a returning model counts as new again.
 */
export function reconcileModelVisibility(
  catalogIds: readonly string[],
  previous: { knownModelIds?: readonly string[]; modelVisibility?: Record<string, boolean>; autoEnableNewModels?: boolean },
): { knownModelIds: string[]; modelVisibility: Record<string, boolean>; changed: boolean; models: Record<string, boolean> } {
  const current = new Set(catalogIds)
  const known = new Set(previous.knownModelIds ?? [])
  const visibility: Record<string, boolean> = { ...(previous.modelVisibility ?? {}) }
  let changed = false
  for (const id of Object.keys(visibility)) {
    if (!current.has(id)) { delete visibility[id]; changed = true }
  }
  const auto = previous.autoEnableNewModels !== false
  for (const id of catalogIds) {
    if (known.has(id)) continue
    known.add(id)
    changed = true
    if (!auto) { visibility[id] = false; changed = true }
  }
  for (const id of [...known]) {
    if (!current.has(id)) { known.delete(id); changed = true }
  }
  const models: Record<string, boolean> = {}
  for (const id of catalogIds) models[id] = visibility[id] !== false
  return { knownModelIds: [...known], modelVisibility: visibility, changed, models }
}

// ---------------------------------------------------------------------------
// Cost estimate
// ---------------------------------------------------------------------------

/** Estimated list-price spend for one request; null when pricing is unknown. */
export function estimateCostUsd(
  pricing: ModelPricing | undefined,
  tokens: { inputTokens: number; cachedTokens: number; outputTokens: number },
): number | null {
  if (!pricing || pricing.pricingTbd) return null
  if (pricing.inputPerMillion === null || pricing.outputPerMillion === null) return null
  const cachedPrice = pricing.cachedInputPerMillion ?? pricing.inputPerMillion
  const cost = (
    Math.max(0, tokens.inputTokens) * pricing.inputPerMillion
    + Math.max(0, tokens.cachedTokens) * cachedPrice
    + Math.max(0, tokens.outputTokens) * pricing.outputPerMillion
  ) / 1_000_000
  return Number.isFinite(cost) ? cost : null
}
