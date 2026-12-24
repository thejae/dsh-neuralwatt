import { describe, expect, it } from 'vitest'
import { buildAnalytics } from '../src/shared/analytics.ts'
import { buildQuotaTrajectories, trajectoryPercentAt } from '../src/shared/trajectory.ts'
import type { AccountView, AnalyticsRange, QuotaSnapshot, UsageRecord } from '../src/shared/types.ts'

const DAY = 86_400_000

function local(y: number, m: number, d: number, h = 0, min = 0): number {
  return new Date(y, m - 1, d, h, min, 0, 0).getTime()
}

function iso(timestamp: number): string {
  return new Date(timestamp).toISOString()
}

function record(at: number, accountId: string, patch: Partial<UsageRecord> = {}): UsageRecord {
  return {
    at, accountId, accountName: accountId, model: 'deepseek-v4.1-flash',
    inputTokens: 1000, outputTokens: 100, cachedTokens: 0,
    ...patch,
  }
}

function periodQuota(included: number, used: number, start: number, end: number): QuotaSnapshot {
  return {
    fetchedAt: Date.now(),
    balance: null,
    usage: null,
    subscription: {
      plan: 'standard', status: 'active',
      currentPeriodStart: iso(start), currentPeriodEnd: iso(end),
      kwhIncluded: included, kwhUsed: used, kwhRemaining: included - used, inOverage: false,
    },
    dailyFreeEnergy: null,
    key: null,
  }
}

function creditsQuota(total: number, used: number): QuotaSnapshot {
  return {
    fetchedAt: Date.now(),
    balance: { creditsRemainingUsd: total - used, totalCreditsUsd: total, creditsUsedUsd: used },
    usage: null,
    subscription: null,
    dailyFreeEnergy: null,
    key: null,
  }
}

function account(id: string, name: string, quota: QuotaSnapshot | null): AccountView {
  return {
    id, name, ref: `REF_${id}`, enabled: true, configured: true,
    quota, quotaSummary: null,
  }
}

function report(records: UsageRecord[], range: AnalyticsRange, now: number) {
  return buildAnalytics(records, { range, now })
}

describe('buildQuotaTrajectories', () => {
  it('interpolates drawn trajectory lines for hover tooltips', () => {
    const points = [
      { at: 0, percent: 10 },
      { at: 100, percent: 30 },
      { at: 200, percent: 30 },
    ]
    expect(trajectoryPercentAt(points, -1)).toBeNull()
    expect(trajectoryPercentAt(points, 0)).toBeCloseTo(10, 6)
    expect(trajectoryPercentAt(points, 50)).toBeCloseTo(20, 6)
    expect(trajectoryPercentAt(points, 150)).toBeCloseTo(30, 6)
    expect(trajectoryPercentAt(points, 200)).toBeCloseTo(30, 6)
    expect(trajectoryPercentAt(points, 201)).toBeNull()
    expect(trajectoryPercentAt([{ at: 5, percent: 40 }], 5)).toBeCloseTo(40, 6)
  })

  it('anchors hourly history to the live period quota and projects to renewal', () => {
    const now = local(2026, 12, 10, 12)
    const cycleStart = local(2026, 12, 8)
    const cycleEnd = local(2026, 12, 15)
    const records = [
      record(local(2026, 12, 8, 12), 'acc1', { energyKwh: 2 }),
      record(local(2026, 12, 9, 12), 'acc1', { energyKwh: 2 }),
      record(local(2026, 12, 10, 9), 'acc1', { energyKwh: 1 }),
    ]
    const analytics = report(records, '7d', now)
    expect(analytics.dailyByAccount.map(entry => [entry.date, entry.energyKwh])).toEqual([
      ['2026-12-08', 2],
      ['2026-12-09', 2],
      ['2026-12-10', 1],
    ])

    const chart = buildQuotaTrajectories({
      report: analytics,
      accounts: [account('acc1', 'Main Account', periodQuota(10, 6, cycleStart, cycleEnd))],
      now,
    })
    const trajectory = chart.trajectories[0]!
    expect(trajectory.resource).toBe('period')
    expect(trajectory.startAt).toBe(cycleStart)
    expect(trajectory.cycleEndAt).toBe(cycleEnd)
    expect(trajectory.currentPercent).toBeCloseTo(60, 6)
    // 5 kWh of the 6 kWh used happened inside the visible range; the rest is
    // carried as the opening balance.
    expect(trajectory.history.map(point => [point.at, point.percent])).toEqual([
      [cycleStart, 10],
      [local(2026, 12, 9), 30],
      [local(2026, 12, 10), 50],
      [now, 60],
    ])
    // 5 kWh / 2.5 elapsed days = 2 kWh/day = 20 percentage points per day.
    expect(trajectory.averagePercentPerDay).toBeCloseTo(20, 6)
    // 4.5 days to renewal: 60% + 20 * 4.5 = 150%.
    expect(trajectory.horizonAt).toBe(cycleEnd)
    expect(trajectory.projectedPercent).toBeCloseTo(150, 6)
    expect(trajectory.forecast).toEqual([
      { at: now, percent: 60 },
      { at: cycleEnd, percent: trajectory.projectedPercent },
    ])
    // Reaches 100% after 2 days, before the cycle ends.
    expect(trajectory.hitsLimitAt).toBeCloseTo(now + 2 * DAY, -2)
  })

  it('changes the pace and projection when the global range changes', () => {
    const now = local(2026, 12, 10, 12)
    const cycleStart = local(2026, 11, 1)
    const cycleEnd = local(2026, 12, 15)
    const records = [
      record(local(2026, 12, 8, 12), 'acc1', { energyKwh: 2 }),
      record(local(2026, 12, 9, 12), 'acc1', { energyKwh: 2 }),
      record(local(2026, 12, 10, 9), 'acc1', { energyKwh: 1 }),
    ]
    const quota = periodQuota(20, 8, cycleStart, cycleEnd)
    const seven = buildQuotaTrajectories({ report: report(records, '7d', now), accounts: [account('acc1', 'A', quota)], now }).trajectories[0]!
    const thirty = buildQuotaTrajectories({ report: report(records, '30d', now), accounts: [account('acc1', 'A', quota)], now }).trajectories[0]!

    // Neither range is clipped by the cycle, so the divisor is the selected
    // range length: 5 kWh / 7 days vs 5 kWh / 30 days.
    expect(seven.startAt).toBe(local(2026, 12, 4))
    expect(thirty.startAt).toBe(local(2026, 11, 11))
    expect(seven.averagePercentPerDay).toBeCloseTo((5 / 7 / 20) * 100, 6)
    expect(thirty.averagePercentPerDay).toBeCloseTo((5 / 30 / 20) * 100, 6)
    expect(seven.projectedPercent).toBeGreaterThan(thirty.projectedPercent)
    expect(thirty.currentPercent).toBeCloseTo(40, 6)
    expect(thirty.history.length).toBeGreaterThan(seven.history.length)
  })

  it('falls back to credits with the range length as the forecast horizon', () => {
    const now = local(2026, 12, 10, 12)
    const records = [
      record(local(2026, 12, 8, 12), 'acc1', { costUsd: 10 }),
      record(local(2026, 12, 9, 12), 'acc1', { costUsd: 10 }),
    ]
    const analytics = report(records, '7d', now)
    const chart = buildQuotaTrajectories({
      report: analytics,
      accounts: [account('acc1', 'Credits', creditsQuota(100, 40))],
      now,
    })
    const trajectory = chart.trajectories[0]!
    expect(trajectory.resource).toBe('credits')
    expect(trajectory.startAt).toBe(analytics.from)
    expect(trajectory.cycleEndAt).toBeNull()
    expect(trajectory.horizonAt).toBe(now + 7 * DAY)
    expect(trajectory.currentPercent).toBeCloseTo(40, 6)
    // 20 USD spent in the range at 7 days: 2.857 percentage points per day.
    expect(trajectory.averagePercentPerDay).toBeCloseTo((20 / 7 / 100) * 100, 6)
    expect(trajectory.projectedPercent).toBeCloseTo(60, 6)
  })

  it('scales observed range usage when the local ledger exceeds the live snapshot', () => {
    const now = local(2026, 12, 10, 12)
    const records = [
      record(local(2026, 12, 8, 12), 'acc1', { energyKwh: 3 }),
      record(local(2026, 12, 9, 12), 'acc1', { energyKwh: 3 }),
    ]
    const quota = periodQuota(10, 3, local(2026, 11, 1), local(2026, 12, 25))
    const trajectory = buildQuotaTrajectories({
      report: report(records, '7d', now),
      accounts: [account('acc1', 'A', quota)],
      now,
    }).trajectories[0]!
    expect(trajectory.currentPercent).toBeCloseTo(30, 6)
    expect(trajectory.history[0]!.percent).toBeCloseTo(0, 6)
    expect(trajectory.history.at(-1)!.percent).toBeCloseTo(30, 6)
    expect(trajectory.averagePercentPerDay).toBeCloseTo((3 / 7 / 10) * 100, 6)
  })

  it('returns one line per account, using each account resource', () => {
    const now = local(2026, 12, 10, 12)
    const records = [
      record(local(2026, 12, 8, 12), 'acc1', { energyKwh: 1 }),
      record(local(2026, 12, 9, 12), 'acc2', { costUsd: 5 }),
    ]
    const analytics = report(records, '7d', now)
    const chart = buildQuotaTrajectories({
      report: analytics,
      accounts: [
        account('acc1', 'Period Account', periodQuota(10, 4, local(2026, 11, 1), local(2026, 12, 20))),
        account('acc2', 'Credit Account', creditsQuota(50, 10)),
        account('acc3', 'No Quota', null),
      ],
      now,
    })
    expect(chart.trajectories.map(item => [item.accountId, item.name, item.resource])).toEqual([
      ['acc1', 'Period Account', 'period'],
      ['acc2', 'Credit Account', 'credits'],
    ])
    expect(chart.trajectories[0]!.currentPercent).toBeCloseTo(40, 6)
    expect(chart.trajectories[1]!.currentPercent).toBeCloseTo(20, 6)
  })
})
