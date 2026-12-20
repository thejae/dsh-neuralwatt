import { describe, expect, it } from 'vitest'
import {
  normalizeQuota, parseModelCatalog, reconcileModelVisibility, summarizeQuota, estimateCostUsd, quotaMetrics,
} from '../src/shared/quota.ts'
import { buildAnalytics, rangeStart, tokensPerSecond } from '../src/shared/analytics.ts'
import { validateSettingsPatch, resolveConfig, assertBaseURL, assertProxyURL, applyModelVisibility, SettingsError } from '../src/shared/settings.ts'
import { formatKwh, formatPercent, formatReset, formatTokPerSec, formatTokPerSecNumber, formatTokens, formatUsd } from '../src/shared/format.ts'
import { makeConfig, sampleModel, sampleQuota } from './support/fixtures.ts'
import type { UsageRecord } from '../src/shared/types.ts'

describe('quota normalization', () => {
  it('parses the documented quota response into metrics', () => {
    const quota = normalizeQuota({
      snapshot_at: '2026-04-16T18:30:00Z',
      balance: { credits_remaining_usd: 32.6774, total_credits_usd: 52.34, credits_used_usd: 19.6626, accounting_method: 'energy' },
      usage: { lifetime: { cost_usd: 1, requests: 2, tokens: 3, energy_kwh: 4 }, current_month: { cost_usd: 1, requests: 2, tokens: 3, energy_kwh: 4 } },
      limits: { overage_limit_usd: null, rate_limit_tier: 'standard' },
      subscription: { plan: 'standard', status: 'active', kwh_included: 20, kwh_used: 13.9023, kwh_remaining: 6.0977, in_overage: false, current_period_end: '2026-05-11T05:05:25Z' },
      daily_free_energy: { kwh_included: 0.15, kwh_used: 0.0421, kwh_remaining: 0.1079, reset_at: '2026-04-17T00:00:00Z', model_labels: ['DeepSeek-V4.1-Flash'] },
      key: { name: 'my-key', allowance: null },
    }, 123)
    expect(quota.fetchedAt).toBe(123)
    expect(quota.subscription?.kwhUsed).toBeCloseTo(13.9023)
    expect(quota.dailyFreeEnergy?.kwhRemaining).toBeCloseTo(0.1079)
    const summary = summarizeQuota(quota)
    expect(summary.metrics.map(m => m.key)).toEqual(['period', 'daily', 'credits'])
    expect(summary.primary.key).toBe('period')
    expect(summary.primary.usedPercent).toBeCloseTo(69.5, 1)
    expect(summary.primary.tone).toBe('elevated')
    expect(summary.health).toBe('elevated')
    expect(summary.available).toBe(true)
    expect(summary.headroom).toBeGreaterThan(0)
    expect(summary.headroom).toBeLessThanOrEqual(1)
  })

  it('tolerates malformed payloads and missing sections', () => {
    expect(() => normalizeQuota(null)).not.toThrow()
    expect(() => normalizeQuota('garbage')).not.toThrow()
    expect(quotaMetrics(normalizeQuota({}))).toEqual([])
    const summary = summarizeQuota(null)
    expect(summary.primary.usedPercent).toBeNull()
    expect(summary.health).toBe('unknown')
  })

  it('marks an exhausted credit balance unavailable', () => {
    const quota = normalizeQuota({
      balance: { credits_remaining_usd: 0, total_credits_usd: 10, credits_used_usd: 10 },
      subscription: null, daily_free_energy: null, key: { allowance: null },
    })
    const summary = summarizeQuota(quota)
    expect(summary.primary.key).toBe('credits')
    expect(summary.health).toBe('exhausted')
    expect(summary.available).toBe(false)
    expect(summary.headroom).toBe(0)
  })

  it('uses key allowance when no other resource exists', () => {
    const quota = normalizeQuota({ balance: null, subscription: null, daily_free_energy: null, key: { allowance: { limit_usd: 10, period: 'weekly', spent_usd: 8.5, remaining_usd: 1.5, blocked: false } } })
    const summary = summarizeQuota(quota)
    expect(summary.primary.key).toBe('key')
    expect(summary.primary.usedPercent).toBeCloseTo(85)
    expect(summary.primary.tone).toBe('high')
  })
})

describe('catalog parsing', () => {
  const raw = {
    scope: 'public',
    data: [
      {
        id: 'deepseek-v4.1-flash', max_model_len: 1048560,
        architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] },
        metadata: {
          display_name: 'DeepSeek V4.1 Flash', description: 'MoE', provider: 'DeepSeek', priority_tier: 'standard',
          pricing: { input_per_million: 0.15, output_per_million: 0.6, cached_input_per_million: 0.015, currency: 'USD', pricing_tbd: false, service_tier: 'standard' },
          capabilities: { tools: true, vision: true, reasoning: true },
          reasoning: { mandatory: false, default_enabled: true, supported_efforts: ['max', 'high', 'low', 'none'], default_effort: 'high', accepted_efforts: ['max', 'high', 'medium', 'low', 'none'] },
          limits: { max_context_length: 1048560, max_output_tokens: 393216 },
        },
      },
      { id: 'nw-decision', architecture: { input_modalities: ['text'], output_modalities: ['decisions'] }, metadata: { display_name: 'Decision', capabilities: { task: 'decision' } } },
      { id: 'deepseek-v4.1-flash', metadata: { display_name: 'Duplicate' } },
      { id: '', metadata: {} },
      'not-an-object',
    ],
  }

  it('keeps chat models, drops decision models, duplicates and garbage', () => {
    const parsed = parseModelCatalog(raw)
    expect(parsed.scope).toBe('public')
    expect(parsed.models.map(m => m.id)).toEqual(['deepseek-v4.1-flash'])
    const m = parsed.models[0]!
    expect(m.name).toBe('DeepSeek V4.1 Flash')
    expect(m.contextWindow).toBe(1048560)
    expect(m.maxOutputTokens).toBe(393216)
    expect(m.inputModalities).toEqual(['text', 'image'])
    expect(m.pricing?.inputPerMillion).toBe(0.15)
    expect(m.reasoning?.supportedEfforts).toEqual(['max', 'high', 'low', 'none'])
    expect(m.reasoning?.defaultEffort).toBe('high')
  })

  it('reconciles auto-enable state: new models disabled when auto is off, manual choices kept, delisted forgotten', () => {
    const disabledNew = reconcileModelVisibility(['a', 'b'], { knownModelIds: ['a'], modelVisibility: {}, autoEnableNewModels: false })
    expect(disabledNew.modelVisibility).toEqual({ b: false })
    expect(disabledNew.knownModelIds.sort()).toEqual(['a', 'b'])
    expect(disabledNew.models).toEqual({ a: true, b: false })
    expect(disabledNew.changed).toBe(true)

    const kept = reconcileModelVisibility(['a', 'b', 'c'], { knownModelIds: ['a', 'b'], modelVisibility: { a: false, gone: true }, autoEnableNewModels: true })
    expect(kept.models).toEqual({ a: false, b: true, c: true })
    expect(kept.modelVisibility).toEqual({ a: false })
    expect(kept.knownModelIds.sort()).toEqual(['a', 'b', 'c'])

    // A model that disappeared and came back counts as new.
    const returned = reconcileModelVisibility(['b'], { knownModelIds: ['a'], modelVisibility: { b: false }, autoEnableNewModels: true })
    expect(returned.models).toEqual({ b: false })
  })

  it('estimates list-price cost with cached tokens priced separately', () => {
    const cost = estimateCostUsd(sampleModel.pricing, { inputTokens: 1_000_000, cachedTokens: 0, outputTokens: 100_000 })
    expect(cost).toBeCloseTo(0.15 + 0.06)
    expect(estimateCostUsd(sampleModel.pricing, { inputTokens: 0, cachedTokens: 1_000_000, outputTokens: 0 })).toBeCloseTo(0.015)
    expect(estimateCostUsd(undefined, { inputTokens: 1, cachedTokens: 0, outputTokens: 1 })).toBeNull()
  })
})

describe('analytics', () => {
  const now = new Date(2026, 11, 19, 15, 0, 0).getTime()
  const records: UsageRecord[] = [
    { at: now - 60_000, accountId: 'a', accountName: 'A', model: 'deepseek-v4.1-flash', inputTokens: 1000, outputTokens: 200, cachedTokens: 300, costUsd: 0.5, energyKwh: 0.002 },
    { at: now - 120_000, accountId: 'a', accountName: 'A', model: 'deepseek-v4.1-flash', inputTokens: 500, outputTokens: 50, cachedTokens: 100, costUsd: 0.25, energyKwh: 0.001 },
    { at: now - 2 * 86_400_000, accountId: 'b', accountName: 'B', model: 'glm-5.3', inputTokens: 2000, outputTokens: 100, cachedTokens: 0, costUsd: 0.75, energyKwh: 0.003 },
    { at: now - 40 * 86_400_000, accountId: 'b', accountName: 'B', model: 'glm-5.3', inputTokens: 1, outputTokens: 1, cachedTokens: 0, costUsd: 1, energyKwh: 0.1 },
  ]

  it('builds daily buckets over the requested local range', () => {
    const report = buildAnalytics(records, { range: '7d', now, locale: 'en', modelNames: { 'deepseek-v4.1-flash': 'DeepSeek V4.1 Flash' } })
    expect(report.buckets).toHaveLength(7)
    expect(report.buckets.at(-1)!.requests).toBe(2)
    expect(report.buckets[4]!.requests).toBe(1)
    expect(report.buckets.reduce((n, b) => n + b.requests, 0)).toBe(3)
    expect(report.totals.requests).toBe(3)
    expect(report.totals.totalTokens).toBe(1000 + 200 + 300 + 500 + 50 + 100 + 2000 + 100)
    expect(report.totals.costUsd).toBeCloseTo(1.5)
    expect(report.totals.energyKwh).toBeCloseTo(0.006)
    expect(report.totals.cacheHitRate).toBeCloseTo((400 / 3900) * 100)
    expect(report.byModel[0]!.model).toBe('deepseek-v4.1-flash')
    expect(report.byModel.find(m => m.model === 'deepseek-v4.1-flash')!.name).toBe('DeepSeek V4.1 Flash')
    expect(report.byModel.find(m => m.model === 'glm-5.3')!.name).toBe('glm-5.3')
    expect(report.byAccount.map(a => a.accountId).sort()).toEqual(['a', 'b'])
  })

  it('filters by account and range start', () => {
    const report = buildAnalytics(records, { range: '7d', now, accountId: 'a' })
    expect(report.totals.requests).toBe(2)
    expect(report.totals.costUsd).toBeCloseTo(0.75)
    const today = buildAnalytics(records, { range: 'today', now })
    expect(today.buckets).toHaveLength(1)
    expect(today.totals.requests).toBe(2)
    expect(rangeStart('7d', now)).toBe(new Date(2026, 11, 13, 0, 0, 0).getTime())
    const ninety = buildAnalytics(records, { range: '90d', now })
    expect(ninety.buckets).toHaveLength(90)
    expect(ninety.totals.requests).toBe(4)
  })

  it('computes output tok/s peak, average and low per day and overall, ignoring untimed requests', () => {
    const records: UsageRecord[] = [
      { at: now - 60_000, accountId: 'a', accountName: 'A', model: 'm', inputTokens: 1000, outputTokens: 500, cachedTokens: 0, durationMs: 2000 },
      { at: now - 120_000, accountId: 'a', accountName: 'A', model: 'm', inputTokens: 1000, outputTokens: 300, cachedTokens: 0, durationMs: 2000 },
      { at: now - 180_000, accountId: 'a', accountName: 'A', model: 'm', inputTokens: 1000, outputTokens: 100, cachedTokens: 0, durationMs: 4000 },
      { at: now - 2 * 86_400_000, accountId: 'b', accountName: 'B', model: 'm', inputTokens: 1000, outputTokens: 200, cachedTokens: 0, durationMs: 1000 },
      // No duration: excluded from throughput while still counting as a request.
      { at: now - 30_000, accountId: 'a', accountName: 'A', model: 'm', inputTokens: 1000, outputTokens: 999, cachedTokens: 0 },
      { at: now - 2_000, accountId: 'a', accountName: 'A', model: 'm', inputTokens: 1000, outputTokens: 999, cachedTokens: 0, durationMs: 0 },
    ]
    expect(tokensPerSecond(records[0]!)).toBe(250)
    expect(tokensPerSecond({ outputTokens: 10, durationMs: 0 })).toBeNull()
    expect(tokensPerSecond({ outputTokens: 10 })).toBeNull()

    const report = buildAnalytics(records, { range: '7d', now })
    expect(report.totals.requests).toBe(6)
    const today = report.buckets.at(-1)!
    expect(today.requests).toBe(5)
    expect(today.peakTokensPerSecond).toBe(250)
    expect(today.lowTokensPerSecond).toBe(25)
    expect(today.avgTokensPerSecond).toBeCloseTo((250 + 150 + 25) / 3)
    expect(report.buckets[4]!.peakTokensPerSecond).toBe(200)
    expect(report.buckets[4]!.avgTokensPerSecond).toBe(200)
    expect(report.totals.avgTokensPerSecond).toBeCloseTo((250 + 150 + 25 + 200) / 4)
    expect(report.totals.peakTokensPerSecond).toBe(250)
    expect(report.totals.lowTokensPerSecond).toBe(25)
    // Account filtering also narrows throughput stats.
    const accountB = buildAnalytics(records, { range: '7d', now, accountId: 'b' })
    expect(accountB.totals.avgTokensPerSecond).toBe(200)
    expect(accountB.totals.peakTokensPerSecond).toBe(200)
    expect(accountB.totals.lowTokensPerSecond).toBe(200)
    // Untimed-only reports expose null rather than a misleading zero.
    const untimed = buildAnalytics([{ ...records[0]!, durationMs: undefined }], { range: 'today', now })
    expect(untimed.totals.avgTokensPerSecond).toBeNull()
    expect(untimed.totals.peakTokensPerSecond).toBeNull()
    expect(untimed.totals.lowTokensPerSecond).toBeNull()
    expect(untimed.buckets[0]!.avgTokensPerSecond).toBeNull()
    expect(untimed.buckets[0]!.peakTokensPerSecond).toBeNull()
    expect(untimed.buckets[0]!.lowTokensPerSecond).toBeNull()
  })
})

describe('settings validation', () => {
  it('accepts valid editable fields and normalizes URLs', () => {
    const patch = validateSettingsPatch({
      enabled: false, autoEnableNewModels: false, usageDisplay: 'always', showSidebar: false, theme: 'harness',
      baseURL: 'https://api.neuralwatt.com/v1/', transport: 'http', proxyURL: 'http://127.0.0.1:8080',
      refreshMinutes: 30, streamIdleTimeoutMs: 120000, requestPreparationTimeoutMs: 30000, requestTimeoutMs: 600000,
      retryMode: 'always', maxRetries: 2, maxRetryDelayMs: 5000,
    })
    expect(patch.baseURL).toBe('https://api.neuralwatt.com/v1')
    expect(patch.transport).toBe('http')
    expect(patch.theme).toBe('harness')
    expect(patch.maxRetries).toBe(2)
    expect(validateSettingsPatch({ theme: 'neuralwatt' })).toEqual({ theme: 'neuralwatt' })
    expect(() => validateSettingsPatch({ theme: 'solarized' })).toThrow(/neuralwatt or harness/)
  })

  it('applies bulk model visibility overrides without dropping manual choices', () => {
    const base = makeConfig({ knownModelIds: ['a'], modelVisibility: { a: false, b: true } })
    const disabled = applyModelVisibility(base, ['b', 'c'], false)
    expect(disabled.modelVisibility).toEqual({ a: false, b: false, c: false })
    expect(disabled.knownModelIds.sort()).toEqual(['a', 'b', 'c'])
    const enabled = applyModelVisibility(disabled, ['a', 'b', 'c'], true)
    expect(enabled.modelVisibility).toEqual({ a: true, b: true, c: true })
    // Unknown ids are ignored, and the source config is not mutated.
    expect(applyModelVisibility(base, ['', 42 as never], true)).toEqual({ knownModelIds: ['a'], modelVisibility: { a: false, b: true } })
    expect(base.modelVisibility).toEqual({ a: false, b: true })
  })

  it('rejects unknown keys, read-only keys and invalid values', () => {
    expect(() => validateSettingsPatch({ accounts: [] })).toThrow(SettingsError)
    expect(() => validateSettingsPatch({ modelVisibility: {} })).toThrow(SettingsError)
    expect(() => validateSettingsPatch({ usageDisplay: 'sometimes' })).toThrow(/auto, always or off/)
    expect(() => validateSettingsPatch({ transport: 'ftp' })).toThrow(/websocket or http/)
    expect(() => validateSettingsPatch({ refreshMinutes: 0 })).toThrow(/between 1 and 1440/)
    expect(() => validateSettingsPatch({ maxRetries: 2.5 })).toThrow(/integer/)
    expect(() => validateSettingsPatch({ baseURL: 'ftp://x' })).toThrow(/http or https/)
    expect(() => validateSettingsPatch({ baseURL: 'https://user:pass@x' })).toThrow(/credentials/)
    expect(() => validateSettingsPatch({ baseURL: 'https://x/v1?y=1' })).toThrow(/query/)
    expect(() => validateSettingsPatch({ proxyURL: 'http://proxy/path' })).toThrow(/without a path/)
    expect(() => validateSettingsPatch(null)).toThrow(SettingsError)
    expect(() => validateSettingsPatch({ enabled: 'yes' })).toThrow(/boolean/)
  })

  it('resolves defaults and stored values', () => {
    const config = resolveConfig({ enabled: false, modelVisibility: { a: false, b: 'x' } })
    expect(config.enabled).toBe(false)
    expect(config.baseURL).toBe('https://api.neuralwatt.com/v1')
    expect(config.refreshMinutes).toBe(60)
    expect(config.modelVisibility).toEqual({ a: false })
    expect(assertBaseURL('http://localhost:8080/v1/')).toBe('http://localhost:8080/v1')
    expect(assertProxyURL('')).toBe('')
    expect(assertProxyURL('socks5://127.0.0.1:1080')).toBe('socks5://127.0.0.1:1080')
  })
})

describe('formatters', () => {
  it('formats tokens, money, energy and reset times', () => {
    expect(formatTokens(4_400_000)).toBe('4.4M')
    expect(formatTokens(2_100_000_000)).toBe('2.10B')
    expect(formatTokens(950)).toBe('950')
    expect(formatUsd(0.05)).toBe('$0.05')
    expect(formatUsd(0.000238)).toBe('$0.0002')
    expect(formatUsd(20.5234)).toBe('$20.52')
    expect(formatKwh(0.0051)).toBe('0.0051 kWh')
    expect(formatKwh(0.0000475)).toBe('4.8e-5 kWh')
    expect(formatKwh(0.000002)).toBe('2.0e-6 kWh')
    expect(formatPercent(96.1)).toBe('96%')
    expect(formatPercent(null)).toBe('—')
    expect(formatTokPerSecNumber(476.19)).toBe('476')
    expect(formatTokPerSecNumber(1234)).toBe('1.2K')
    expect(formatTokPerSecNumber(12345)).toBe('12K')
    expect(formatTokPerSecNumber(null)).toBe('—')
    expect(formatTokPerSec(12.34)).toBe('12.3 tok/s')
    expect(formatTokPerSec(null)).toBe('—')
    expect(formatReset(new Date(Date.now() + 2 * 86_400_000 + 3 * 3_600_000 + 5 * 60_000).toISOString())).toBe('resets in 2d 3h')
  })

  it('fixture config is valid', () => {
    expect(validateSettingsPatch({ enabled: makeConfig().enabled })).toEqual({ enabled: true })
    expect(sampleQuota.subscription?.plan).toBe('standard')
  })
})
