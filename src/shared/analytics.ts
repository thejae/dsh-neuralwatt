import type {
  AccountBreakdownRow,
  AccountDailyUsage,
  AnalyticsBucket,
  AnalyticsRange,
  AnalyticsReport,
  AnalyticsTotals,
  ModelBreakdownRow,
  UsageRecord,
} from './types.ts'
import { localDayKey, shortDayLabel } from './format.ts'

export const RANGE_DAYS: Record<AnalyticsRange, number> = { today: 1, '7d': 7, '30d': 30, '90d': 90 }
/** Recorded history older than this many days widens the dashboard default to 30 days. */
export const USAGE_DASHBOARD_WIDE_AFTER_DAYS = 10
const DAY_MS = 86_400_000

/**
 * The Usage dashboard opens on 7 days and widens to 30 days once its recorded
 * history reaches back more than ten days.
 */
export function defaultDashboardRange(
  report: Pick<AnalyticsReport, 'oldestRecordAt'> | null | undefined,
  now = Date.now(),
): AnalyticsRange {
  const oldest = report?.oldestRecordAt
  return oldest != null && now - oldest > USAGE_DASHBOARD_WIDE_AFTER_DAYS * DAY_MS ? '30d' : '7d'
}

/**
 * Shortest decode window treated as a streaming measurement. Providers and
 * networks can coalesce most or all of a response into a few bursts, leaving
 * only a couple of milliseconds between the first and last chunk even for
 * hundreds of tokens. Dividing those tokens by such a tiny window produces
 * rates of 10K–60K tok/s that are artifacts of delivery, not generation speed.
 */
export const MIN_DECODE_WINDOW_MS = 250

export function rangeStart(range: AnalyticsRange, now = Date.now()): number {
  const d = new Date(now)
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0)
  start.setDate(start.getDate() - (RANGE_DAYS[range] - 1))
  return start.getTime()
}

function emptyBucket(date: string, label: string): AnalyticsBucket {
  return {
    date, label, requests: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0, costUsd: 0, energyKwh: 0,
    medianTokensPerSecond: null, peakTokensPerSecond: null, lowTokensPerSecond: null,
    medianDecodeTokensPerSecond: null, peakDecodeTokensPerSecond: null, lowDecodeTokensPerSecond: null,
    medianTtftMs: null, peakTtftMs: null, lowTtftMs: null,
    cacheHitRate: null,
  }
}

export function recordTotalTokens(r: Pick<UsageRecord, 'inputTokens' | 'outputTokens' | 'cachedTokens'>): number {
  return Math.max(0, r.inputTokens) + Math.max(0, r.outputTokens) + Math.max(0, r.cachedTokens)
}

/**
 * End-to-end output-token throughput for one recorded request: output tokens
 * divided by the full request duration, from sending the request to the last
 * generated token (so time to first token and inter-token pauses count).
 * Returns null when the record has no positive duration or no output tokens,
 * so untimed and zero-output requests never distort the statistics or show a
 * misleading rate.
 */
export function tokensPerSecond(r: Pick<UsageRecord, 'outputTokens' | 'durationMs'>): number | null {
  const durationMs = r.durationMs
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs <= 0) return null
  const outputTokens = typeof r.outputTokens === 'number' && Number.isFinite(r.outputTokens) ? Math.max(0, r.outputTokens) : 0
  if (outputTokens <= 0) return null
  const rate = outputTokens / (durationMs / 1000)
  return Number.isFinite(rate) && rate > 0 ? rate : null
}

/**
 * Decode throughput (TPS) for one recorded request: output tokens divided by
 * the time between the first and last streamed content chunk. Unlike the
 * end-to-end rate it excludes time to first token and anything after the last
 * token. Returns null when the record has no usable decode window (non-
 * streamed, single-chunk, burst-delivered or legacy records), i.e. no positive
 * window of at least {@link MIN_DECODE_WINDOW_MS}, or no output tokens.
 */
export function decodeTokensPerSecond(r: Pick<UsageRecord, 'outputTokens' | 'decodeMs'>): number | null {
  const decodeMs = r.decodeMs
  if (typeof decodeMs !== 'number' || !Number.isFinite(decodeMs) || decodeMs < MIN_DECODE_WINDOW_MS) return null
  const outputTokens = typeof r.outputTokens === 'number' && Number.isFinite(r.outputTokens) ? Math.max(0, r.outputTokens) : 0
  if (outputTokens <= 0) return null
  const rate = outputTokens / (decodeMs / 1000)
  return Number.isFinite(rate) && rate > 0 ? rate : null
}

/** Median of the numeric rates in `values`, or null when there are none. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

/** Model identity used for breakdowns and filtering: requested model when recorded, else resolved model id. */
export function recordModelKey(record: Pick<UsageRecord, 'model' | 'requestedModel'>): string {
  return record.requestedModel || record.model || 'unknown'
}

export interface BuildAnalyticsOptions {
  range: AnalyticsRange
  now?: number
  locale?: string
  accountId?: string
  /** Requested model keys to include; empty or omitted includes every model. */
  models?: readonly string[]
  /** Display names keyed by model id, used for the model breakdown label. */
  modelNames?: Record<string, string>
}

/**
 * Fold recorded requests into a report: daily buckets (local calendar days),
 * totals, model breakdown and account breakdown. Pure and deterministic for a
 * given `now`.
 */
export function buildAnalytics(records: readonly UsageRecord[], options: BuildAnalyticsOptions): AnalyticsReport {
  const now = options.now ?? Date.now()
  const range = options.range
  const from = rangeStart(range, now)
  const to = now
  const locale = options.locale ?? 'en'
  const days = RANGE_DAYS[range]
  const buckets: AnalyticsBucket[] = []
  const index = new Map<string, AnalyticsBucket>()
  const startDate = new Date(from)
  for (let i = 0; i < days; i++) {
    const day = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i)
    const key = localDayKey(day)
    const bucket = emptyBucket(key, shortDayLabel(day.getTime(), locale))
    buckets.push(bucket)
    index.set(key, bucket)
  }

  const modelMap = new Map<string, ModelBreakdownRow>()
  const accountMap = new Map<string, AccountBreakdownRow>()
  const dailyAccountMap = new Map<string, AccountDailyUsage>()
  const speedByDay = new Map<string, number[]>()
  const decodeByDay = new Map<string, number[]>()
  const ttftByDay = new Map<string, number[]>()
  const allSpeeds: number[] = []
  const decodeSpeeds: number[] = []
  const allTtfts: number[] = []
  const recent: UsageRecord[] = []
  const selectedModels = options.models && options.models.length > 0 ? new Set(options.models) : null
  const modelOptionMap = new Map<string, string>()
  let oldestRecordAt: number | null = null
  let newestRecordAt: number | null = null
  let requests = 0
  let inputTokens = 0
  let outputTokens = 0
  let cachedTokens = 0
  let costUsd = 0
  let energyKwh = 0

  for (const r of records) {
    if (options.accountId && r.accountId !== options.accountId) continue
    const modelKey = recordModelKey(r)
    const inRange = !(r.at < from || r.at > to)
    // Filter options always list every model in the range for the account
    // filter, even while a model filter narrows the report itself.
    if (inRange && !modelOptionMap.has(modelKey)) {
      modelOptionMap.set(modelKey, options.modelNames?.[modelKey] ?? modelKey)
    }
    if (selectedModels && !selectedModels.has(modelKey)) continue
    if (Number.isFinite(r.at)) {
      if (oldestRecordAt === null || r.at < oldestRecordAt) oldestRecordAt = r.at
      if (newestRecordAt === null || r.at > newestRecordAt) newestRecordAt = r.at
    }
    if (!inRange) continue
    recent.push(r)
    const uncached = Math.max(0, r.inputTokens)
    const output = Math.max(0, r.outputTokens)
    const cached = Math.max(0, r.cachedTokens)
    const total = uncached + output + cached
    const cost = Math.max(0, r.costUsd ?? 0)
    const energy = Math.max(0, r.energyKwh ?? 0)
    requests += 1
    inputTokens += uncached
    outputTokens += output
    cachedTokens += cached
    costUsd += cost
    energyKwh += energy

    const dayKey = localDayKey(r.at)
    const speed = tokensPerSecond(r)
    // Zero-output requests (for example a tool-only turn) have a raw rate of
    // zero but are not throughput samples; including them drags the average
    // and low down and paints the chart's low line at zero. The same applies
    // to records without an observable decode window.
    if (speed !== null && speed > 0) {
      let rates = speedByDay.get(dayKey)
      if (!rates) {
        rates = []
        speedByDay.set(dayKey, rates)
      }
      rates.push(speed)
      allSpeeds.push(speed)
    }
    const decodeSpeed = decodeTokensPerSecond(r)
    if (decodeSpeed !== null && decodeSpeed > 0) {
      decodeSpeeds.push(decodeSpeed)
      let rates = decodeByDay.get(dayKey)
      if (!rates) {
        rates = []
        decodeByDay.set(dayKey, rates)
      }
      rates.push(decodeSpeed)
    }
    // Time to first token is recorded in milliseconds by the adapter; zero
    // values do not represent an observable wait and are left out.
    const ttft = typeof r.ttftMs === 'number' && Number.isFinite(r.ttftMs) && r.ttftMs > 0 ? r.ttftMs : null
    if (ttft !== null) {
      allTtfts.push(ttft)
      let waits = ttftByDay.get(dayKey)
      if (!waits) {
        waits = []
        ttftByDay.set(dayKey, waits)
      }
      waits.push(ttft)
    }

    const bucket = index.get(dayKey)
    if (bucket) {
      bucket.requests += 1
      bucket.inputTokens += uncached
      bucket.outputTokens += output
      bucket.cachedTokens += cached
      bucket.totalTokens += total
      bucket.costUsd += cost
      bucket.energyKwh += energy
    }

    let m = modelMap.get(modelKey)
    if (!m) {
      m = {
        model: modelKey, name: options.modelNames?.[modelKey] ?? modelKey, requests: 0, inputTokens: 0, outputTokens: 0,
        cachedTokens: 0, totalTokens: 0, costUsd: 0, energyKwh: 0, costShare: 0, tokenShare: 0,
      }
      modelMap.set(modelKey, m)
    }
    m.requests += 1
    m.inputTokens += uncached
    m.outputTokens += output
    m.cachedTokens += cached
    m.totalTokens += total
    m.costUsd += cost
    m.energyKwh += energy

    let a = accountMap.get(r.accountId)
    if (!a) {
      a = { accountId: r.accountId, name: r.accountName || r.accountId, requests: 0, totalTokens: 0, costUsd: 0, energyKwh: 0 }
      accountMap.set(r.accountId, a)
    }
    a.requests += 1
    a.totalTokens += total
    a.costUsd += cost
    a.energyKwh += energy

    const dailyKey = `${r.accountId}\u0000${dayKey}`
    let daily = dailyAccountMap.get(dailyKey)
    if (!daily) {
      daily = { accountId: r.accountId, date: dayKey, requests: 0, costUsd: 0, energyKwh: 0 }
      dailyAccountMap.set(dailyKey, daily)
    }
    daily.requests += 1
    daily.costUsd += cost
    daily.energyKwh += energy
  }

  for (const bucket of buckets) {
    if (bucket.inputTokens + bucket.cachedTokens > 0) {
      bucket.cacheHitRate = (bucket.cachedTokens / (bucket.inputTokens + bucket.cachedTokens)) * 100
    }
    const rates = speedByDay.get(bucket.date)
    if (rates && rates.length > 0) {
      bucket.medianTokensPerSecond = median(rates)
      bucket.peakTokensPerSecond = Math.max(...rates)
      bucket.lowTokensPerSecond = Math.min(...rates)
    }
    const decodeRates = decodeByDay.get(bucket.date)
    if (decodeRates && decodeRates.length > 0) {
      bucket.medianDecodeTokensPerSecond = median(decodeRates)
      bucket.peakDecodeTokensPerSecond = Math.max(...decodeRates)
      bucket.lowDecodeTokensPerSecond = Math.min(...decodeRates)
    }
    const waits = ttftByDay.get(bucket.date)
    if (waits && waits.length > 0) {
      bucket.medianTtftMs = median(waits)
      bucket.peakTtftMs = Math.max(...waits)
      bucket.lowTtftMs = Math.min(...waits)
    }
  }

  const totalTokens = inputTokens + outputTokens + cachedTokens
  const totals: AnalyticsTotals = {
    requests, inputTokens, outputTokens, cachedTokens, totalTokens, costUsd, energyKwh,
    cacheHitRate: inputTokens + cachedTokens > 0 ? (cachedTokens / (inputTokens + cachedTokens)) * 100 : 0,
    avgCostPerRequest: requests > 0 ? costUsd / requests : 0,
    avgTokensPerRequest: requests > 0 ? totalTokens / requests : 0,
    medianTokensPerSecond: median(allSpeeds),
    peakTokensPerSecond: allSpeeds.length > 0 ? Math.max(...allSpeeds) : null,
    lowTokensPerSecond: allSpeeds.length > 0 ? Math.min(...allSpeeds) : null,
    medianDecodeTokensPerSecond: median(decodeSpeeds),
    peakDecodeTokensPerSecond: decodeSpeeds.length > 0 ? Math.max(...decodeSpeeds) : null,
    lowDecodeTokensPerSecond: decodeSpeeds.length > 0 ? Math.min(...decodeSpeeds) : null,
    medianTtftMs: median(allTtfts),
    peakTtftMs: allTtfts.length > 0 ? Math.max(...allTtfts) : null,
    lowTtftMs: allTtfts.length > 0 ? Math.min(...allTtfts) : null,
  }
  const byModel = [...modelMap.values()]
    .map(row => ({
      ...row,
      costShare: costUsd > 0 ? (row.costUsd / costUsd) * 100 : 0,
      tokenShare: totalTokens > 0 ? (row.totalTokens / totalTokens) * 100 : 0,
    }))
    .sort((a, b) => b.costUsd - a.costUsd || b.totalTokens - a.totalTokens)
  const byAccount = [...accountMap.values()].sort((a, b) => b.costUsd - a.costUsd || b.totalTokens - a.totalTokens)
  const modelOptions = [...modelOptionMap.entries()]
    .map(([model, name]) => ({ model, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' }) || a.model.localeCompare(b.model))
  const dailyByAccount = [...dailyAccountMap.values()].sort((a, b) => a.accountId.localeCompare(b.accountId) || a.date.localeCompare(b.date))
  recent.sort((a, b) => b.at - a.at)
  return {
    range, locale, from, to, oldestRecordAt, newestRecordAt, totals, buckets, byModel, modelOptions, byAccount, dailyByAccount, recent: recent.slice(0, 10), generatedAt: now,
  }
}
