import type {
  AccountBreakdownRow,
  AnalyticsBucket,
  AnalyticsRange,
  AnalyticsReport,
  AnalyticsTotals,
  ModelBreakdownRow,
  UsageRecord,
} from './types.ts'
import { localDayKey, shortDayLabel } from './format.ts'

export const RANGE_DAYS: Record<AnalyticsRange, number> = { today: 1, '7d': 7, '30d': 30, '90d': 90 }

export function rangeStart(range: AnalyticsRange, now = Date.now()): number {
  const d = new Date(now)
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0)
  start.setDate(start.getDate() - (RANGE_DAYS[range] - 1))
  return start.getTime()
}

function emptyBucket(date: string, label: string): AnalyticsBucket {
  return {
    date, label, requests: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0, costUsd: 0, energyKwh: 0,
    avgTokensPerSecond: null, peakTokensPerSecond: null, lowTokensPerSecond: null,
  }
}

export function recordTotalTokens(r: Pick<UsageRecord, 'inputTokens' | 'outputTokens' | 'cachedTokens'>): number {
  return Math.max(0, r.inputTokens) + Math.max(0, r.outputTokens) + Math.max(0, r.cachedTokens)
}

/**
 * Output-token throughput for one recorded request: output tokens divided by
 * the end-to-end request duration. Returns null when the record has no positive
 * duration (for example a legacy entry), so untimed requests never distort the
 * throughput statistics.
 */
export function tokensPerSecond(r: Pick<UsageRecord, 'outputTokens' | 'durationMs'>): number | null {
  const durationMs = r.durationMs
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs <= 0) return null
  const outputTokens = typeof r.outputTokens === 'number' && Number.isFinite(r.outputTokens) ? Math.max(0, r.outputTokens) : 0
  const rate = outputTokens / (durationMs / 1000)
  return Number.isFinite(rate) ? rate : null
}

interface SpeedStats {
  sum: number
  count: number
  peak: number
  low: number
}

export interface BuildAnalyticsOptions {
  range: AnalyticsRange
  now?: number
  locale?: string
  accountId?: string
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
  const speedByDay = new Map<string, SpeedStats>()
  const recent: UsageRecord[] = []
  let requests = 0
  let inputTokens = 0
  let outputTokens = 0
  let cachedTokens = 0
  let costUsd = 0
  let energyKwh = 0
  let speedSum = 0
  let speedCount = 0
  let speedPeak = 0
  let speedLow = Number.POSITIVE_INFINITY

  for (const r of records) {
    if (r.at < from || r.at > to) continue
    if (options.accountId && r.accountId !== options.accountId) continue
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
    if (speed !== null) {
      let stats = speedByDay.get(dayKey)
      if (!stats) {
        stats = { sum: 0, count: 0, peak: speed, low: speed }
        speedByDay.set(dayKey, stats)
      }
      stats.sum += speed
      stats.count += 1
      stats.peak = Math.max(stats.peak, speed)
      stats.low = Math.min(stats.low, speed)
      speedSum += speed
      speedCount += 1
      speedPeak = Math.max(speedPeak, speed)
      speedLow = Math.min(speedLow, speed)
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

    const modelKey = r.requestedModel || r.model || 'unknown'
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
  }

  for (const bucket of buckets) {
    const stats = speedByDay.get(bucket.date)
    if (!stats) continue
    bucket.avgTokensPerSecond = stats.sum / stats.count
    bucket.peakTokensPerSecond = stats.peak
    bucket.lowTokensPerSecond = stats.low
  }

  const totalTokens = inputTokens + outputTokens + cachedTokens
  const totals: AnalyticsTotals = {
    requests, inputTokens, outputTokens, cachedTokens, totalTokens, costUsd, energyKwh,
    cacheHitRate: inputTokens + cachedTokens > 0 ? (cachedTokens / (inputTokens + cachedTokens)) * 100 : 0,
    avgCostPerRequest: requests > 0 ? costUsd / requests : 0,
    avgTokensPerRequest: requests > 0 ? totalTokens / requests : 0,
    avgTokensPerSecond: speedCount > 0 ? speedSum / speedCount : null,
    peakTokensPerSecond: speedCount > 0 ? speedPeak : null,
    lowTokensPerSecond: speedCount > 0 ? speedLow : null,
  }
  const byModel = [...modelMap.values()]
    .map(row => ({
      ...row,
      costShare: costUsd > 0 ? (row.costUsd / costUsd) * 100 : 0,
      tokenShare: totalTokens > 0 ? (row.totalTokens / totalTokens) * 100 : 0,
    }))
    .sort((a, b) => b.costUsd - a.costUsd || b.totalTokens - a.totalTokens)
  const byAccount = [...accountMap.values()].sort((a, b) => b.costUsd - a.costUsd || b.totalTokens - a.totalTokens)
  recent.sort((a, b) => b.at - a.at)
  return {
    range, from, to, totals, buckets, byModel, byAccount, recent: recent.slice(0, 10), generatedAt: now,
  }
}
