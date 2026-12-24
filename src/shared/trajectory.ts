import type { AccountDailyUsage, AccountView, AnalyticsRange, AnalyticsReport, QuotaSnapshot } from './types.ts'
import { RANGE_DAYS } from './analytics.ts'
import { localDayKey } from './format.ts'

const DAY_MS = 86_400_000

export type QuotaTrajectoryResource = 'period' | 'credits' | 'key'

export interface TrajectoryPoint {
  at: number
  /** Percent of the resource's limit, e.g. 90.5 for 90.5% used. */
  percent: number
}

export interface QuotaTrajectory {
  accountId: string
  name: string
  resource: QuotaTrajectoryResource
  /** Used percentage from the current quota snapshot. */
  currentPercent: number
  /** Projected percentage at the end of the forecast horizon. */
  projectedPercent: number
  /** Average daily usage over the selected range, in percentage points per day. */
  averagePercentPerDay: number
  /** First timestamp shown for this account (clipped to the current cycle). */
  startAt: number
  /** Last forecast timestamp for this account. */
  horizonAt: number
  /** Subscription renewal timestamp when the resource resets on a billing cycle. */
  cycleEndAt: number | null
  /** When the projection first reaches 100%, if it does inside the horizon. */
  hitsLimitAt: number | null
  used: number
  limit: number
  /** Solid cumulative usage line from startAt to now. */
  history: TrajectoryPoint[]
  /** Dotted projection from now to horizonAt. */
  forecast: TrajectoryPoint[]
}

export interface QuotaTrajectoryChart {
  trajectories: QuotaTrajectory[]
  startAt: number
  endAt: number
  now: number
  range: AnalyticsRange
  locale: string
}

export interface BuildQuotaTrajectoryOptions {
  report: AnalyticsReport
  accounts: readonly AccountView[]
  now: number
}

/**
 * Interpolate a trajectory line at a timestamp, returning null outside the
 * segment's time span. Used by chart hover tooltips to read the exact percent
 * on a drawn solid (history) or dashed (forecast) line.
 */
export function trajectoryPercentAt(points: readonly TrajectoryPoint[], at: number): number | null {
  if (points.length === 0) return null
  const first = points[0]!
  const last = points[points.length - 1]!
  if (at < first.at || at > last.at) return null
  for (let index = 1; index < points.length; index++) {
    const previous = points[index - 1]!
    const next = points[index]!
    if (at <= next.at) {
      if (next.at === previous.at) return next.percent
      const ratio = (at - previous.at) / (next.at - previous.at)
      return previous.percent + (next.percent - previous.percent) * ratio
    }
  }
  return last.percent
}

interface ResourceBasis {
  resource: QuotaTrajectoryResource
  used: number
  limit: number
  cycleStartAt: number | null
  cycleEndAt: number | null
  dailyValue: (entry: AccountDailyUsage | undefined) => number
}

function asFinite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function parseTime(value: string | null | undefined): number | null {
  if (!value) return null
  const at = Date.parse(value)
  return Number.isFinite(at) ? at : null
}

function startOfLocalDay(timestamp: number): number {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

function startOfNextLocalDay(timestamp: number): number {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + 1)
  return date.getTime()
}

/**
 * Pick the quota an account is actually consuming this cycle, matching the
 * dashboard's primary ordering (period allowance, credits, then key allowance).
 * Daily free energy resets every day and is intentionally not projected as a
 * cycle trajectory.
 */
function resolveResource(quota: QuotaSnapshot | null): ResourceBasis | null {
  if (!quota) return null
  const subscription = quota.subscription
  const included = asFinite(subscription?.kwhIncluded)
  const periodUsed = asFinite(subscription?.kwhUsed)
  if (subscription && included !== null && included > 0 && periodUsed !== null) {
    return {
      resource: 'period',
      used: Math.max(0, periodUsed),
      limit: included,
      cycleStartAt: parseTime(subscription.currentPeriodStart),
      cycleEndAt: parseTime(subscription.currentPeriodEnd),
      dailyValue: entry => entry?.energyKwh ?? 0,
    }
  }
  const balance = quota.balance
  const totalCredits = asFinite(balance?.totalCreditsUsd)
  const creditsUsed = asFinite(balance?.creditsUsedUsd)
  if (balance && totalCredits !== null && totalCredits > 0 && creditsUsed !== null) {
    return {
      resource: 'credits',
      used: Math.max(0, creditsUsed),
      limit: totalCredits,
      cycleStartAt: null,
      cycleEndAt: null,
      dailyValue: entry => entry?.costUsd ?? 0,
    }
  }
  const allowance = quota.key?.allowance
  const limit = asFinite(allowance?.limitUsd)
  const spent = asFinite(allowance?.spentUsd)
  if (allowance && limit !== null && limit > 0 && spent !== null) {
    return {
      resource: 'key',
      used: allowance.blocked ? limit : Math.max(0, spent),
      limit,
      cycleStartAt: null,
      cycleEndAt: null,
      dailyValue: entry => entry?.costUsd ?? 0,
    }
  }
  return null
}

function buildOne(
  account: AccountView,
  report: AnalyticsReport,
  dailyEntries: readonly AccountDailyUsage[],
  now: number,
): QuotaTrajectory | null {
  const basis = resolveResource(account.quota)
  if (!basis) return null

  const rangeDays = RANGE_DAYS[report.range]
  const currentPercent = (basis.used / basis.limit) * 100

  // Show at most the selected range, and never usage from a previous billing
  // cycle. A billing cycle that started inside the range shortens the history
  // window to the part of the range it covers.
  const cycleStartAt = basis.cycleStartAt !== null && basis.cycleStartAt <= now
    ? startOfLocalDay(basis.cycleStartAt)
    : null
  const startAt = cycleStartAt !== null ? Math.max(report.from, cycleStartAt) : report.from
  const clippedByCycle = startAt > report.from

  const byDate = new Map(dailyEntries.map(entry => [entry.date, entry]))
  const dayValues: number[] = []
  const dayKeys: string[] = []
  const cursor = new Date(startAt)
  cursor.setHours(0, 0, 0, 0)
  while (cursor.getTime() <= now && dayKeys.length < 400) {
    dayKeys.push(localDayKey(cursor))
    cursor.setDate(cursor.getDate() + 1)
  }
  for (const key of dayKeys) dayValues.push(basis.dailyValue(byDate.get(key)))

  const rangeTotal = dayValues.reduce((sum, value) => sum + value, 0)
  // Anchor the observed usage to the authoritative quota snapshot. Local
  // analytics can miss requests made by other clients; when the selected range
  // accounts for more than the snapshot reports, scale it down rather than
  // starting below zero.
  let baseUsed = basis.used
  let scale = 1
  if (rangeTotal > 0) {
    if (basis.used >= rangeTotal) {
      baseUsed = basis.used - rangeTotal
    } else {
      baseUsed = 0
      scale = basis.used / rangeTotal
    }
  }
  const observedUsed = rangeTotal * scale
  const divisor = clippedByCycle
    ? Math.max(1, (now - startAt) / DAY_MS)
    : rangeDays
  const averagePercentPerDay = divisor > 0 ? (observedUsed / divisor / basis.limit) * 100 : 0

  const rangeHorizon = now + rangeDays * DAY_MS
  const horizonAt = basis.cycleEndAt !== null && basis.cycleEndAt > now
    ? Math.min(basis.cycleEndAt, rangeHorizon)
    : rangeHorizon
  const daysToHorizon = Math.max(0, (horizonAt - now) / DAY_MS)
  const projectedPercent = currentPercent + averagePercentPerDay * daysToHorizon

  let hitsLimitAt: number | null = null
  if (currentPercent >= 100) {
    hitsLimitAt = now
  } else if (averagePercentPerDay > 0) {
    const crossing = now + ((100 - currentPercent) / averagePercentPerDay) * DAY_MS
    if (crossing <= horizonAt + 60_000) hitsLimitAt = crossing
  }

  const history: TrajectoryPoint[] = []
  if (now <= startAt) {
    history.push({ at: now, percent: currentPercent })
  } else {
    history.push({ at: startAt, percent: (baseUsed / basis.limit) * 100 })
    let cumulative = 0
    for (let index = 0; index < dayKeys.length; index++) {
      cumulative += dayValues[index]! * scale
      const dayEnd = startOfNextLocalDay(new Date(`${dayKeys[index]}T00:00:00`).getTime())
      if (dayEnd >= now) break
      history.push({ at: dayEnd, percent: ((baseUsed + cumulative) / basis.limit) * 100 })
    }
    history.push({ at: now, percent: currentPercent })
  }

  return {
    accountId: account.id,
    name: account.name || account.id,
    resource: basis.resource,
    currentPercent,
    projectedPercent,
    averagePercentPerDay,
    startAt,
    horizonAt,
    cycleEndAt: basis.cycleEndAt,
    hitsLimitAt,
    used: basis.used,
    limit: basis.limit,
    history,
    forecast: [
      { at: now, percent: currentPercent },
      { at: horizonAt, percent: projectedPercent },
    ],
  }
}

/**
 * Build the quota trajectory chart from the current analytics report and quota
 * snapshots. History is the selected range (clipped to the current billing
 * cycle), anchored to the live quota snapshot; the forecast extends from now
 * to each account's cycle renewal (or the same range length for resources
 * without a renewal date) at the range's average daily pace.
 */
export function buildQuotaTrajectories(options: BuildQuotaTrajectoryOptions): QuotaTrajectoryChart {
  const { report, accounts, now } = options
  const byAccount = new Map<string, AccountDailyUsage[]>()
  for (const entry of report.dailyByAccount) {
    let list = byAccount.get(entry.accountId)
    if (!list) {
      list = []
      byAccount.set(entry.accountId, list)
    }
    list.push(entry)
  }
  const trajectories: QuotaTrajectory[] = []
  for (const account of accounts) {
    const trajectory = buildOne(account, report, byAccount.get(account.id) ?? [], now)
    if (trajectory) trajectories.push(trajectory)
  }
  const startAt = trajectories.length > 0
    ? Math.min(...trajectories.map(item => item.startAt))
    : report.from
  const endAt = trajectories.length > 0
    ? Math.max(...trajectories.map(item => item.horizonAt), now + 1)
    : now + DAY_MS
  return { trajectories, startAt, endAt, now, range: report.range, locale: report.locale }
}
