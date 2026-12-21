import { useEffect, useMemo, useState } from 'react'
import {
  ANALYTICS_RANGES, type AccountView, type AnalyticsBucket, type AnalyticsRange, type AnalyticsReport,
} from '../shared/types.ts'
import { tokensPerSecond } from '../shared/analytics.ts'
import {
  clampPercent, cx, formatDuration, formatKwh, formatPercent, formatTokPerSec, formatTokPerSecNumber, formatTokens, formatUsd,
} from '../shared/format.ts'
import { errorText, type NeuralwattClient } from './client.ts'
import { NeuralwattMark, IconRefresh } from './icons.tsx'
import { formatAxisLabel, formatDateTime, formatTime, type TranslateFn } from './helpers.ts'
import { Alert, LevelBar, Segmented, Spinner, useClient, useNow, useScheme } from './ui.tsx'

export interface PluginPageInjected {
  client: NeuralwattClient
  t: TranslateFn
  /** Optional starting state for embedded previews/tests; slot registration never passes these. */
  initialRange?: AnalyticsRange
  initialMetric?: Metric
  initialReport?: AnalyticsReport
}

type Metric = 'tokens' | 'cost' | 'energy' | 'requests' | 'speed' | 'decode'

const RANGE_LABEL: Record<AnalyticsRange, string> = {
  today: 'rangeToday', '7d': 'range7', '30d': 'range30', '90d': 'range90',
}

const METRIC_LABEL: Record<Metric, string> = {
  tokens: 'metricTokens', cost: 'metricCost', energy: 'metricEnergy',
  requests: 'metricRequests', speed: 'metricTokPerSec', decode: 'metricTpsDecode',
}

export function PluginPage({ client, t, initialRange, initialMetric, initialReport }: PluginPageInjected) {
  const snapshot = useClient(client)
  const scheme = useScheme(client)
  const now = useNow(60_000)
  const [range, setRange] = useState<AnalyticsRange>(initialRange ?? '30d')
  const [metric, setMetric] = useState<Metric>(initialMetric ?? 'tokens')
  const [account, setAccount] = useState<string>('all')
  const [report, setReport] = useState<AnalyticsReport | null>(initialReport ?? null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const state = snapshot.state

  const effectiveAccount = account !== 'all' && state?.accounts.some(item => item.id === account) ? account : 'all'

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    client.fetchAnalytics(range, effectiveAccount).then(result => {
      if (cancelled) return
      setReport(result)
    }, (caught: unknown) => {
      if (cancelled) return
      setError(errorText(caught))
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [client, range, effectiveAccount, reloadKey, snapshot.state?.updatedAt])

  const reload = () => { setReloadKey(value => value + 1); void client.refresh() }
  const current = report && report.range === range ? report : null
  const totals = current?.totals
  const accounts = state?.accounts ?? []
  const hasRequests = current !== null && current.totals.requests > 0
  const hasSpeedData = current !== null && current.totals.medianTokensPerSecond !== null
  const hasDecodeData = current !== null && current.totals.medianDecodeTokensPerSecond !== null
  const speedUnavailable = metric === 'speed' && hasRequests && !hasSpeedData
  const decodeUnavailable = metric === 'decode' && hasRequests && !hasDecodeData
  const rateUnavailable = speedUnavailable || decodeUnavailable
  const unavailableLabel = speedUnavailable ? t('noSpeedData') : t('noDecodeData')
  const unavailableHint = decodeUnavailable ? t('decodeTokPerSecHint') : t('tokPerSecHint')

  return (
    <div className="nw-root nw-page" data-nw-scheme={scheme} data-nw-theme={state?.config.theme ?? 'neuralwatt'}
      data-nw-bars={state?.config.barberShopBars ? 'hatched' : undefined}>
      <div className="nw-page__scroller">
        <div className="nw-page__inner">
          <header className="nw-page__header">
            <div className="nw-page__lead">
              <span className="nw-page__mark"><NeuralwattMark size={22} /></span>
              <div>
                <h1 className="nw-page__title">{t('pageTitle')}</h1>
                <p className="nw-page__sub">{t('pageSubtitle')}</p>
              </div>
            </div>
            <div className="nw-page__tools">
              <select className="nw-input nw-input--sm" style={{ width: 'auto', minWidth: 120 }} aria-label={t('accountFilter')}
                value={effectiveAccount} onChange={event => setAccount(event.target.value)}>
                <option value="all">{t('allAccounts')}</option>
                {accounts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <Segmented<AnalyticsRange>
                ariaLabel={t('pageTitle')} value={range} onChange={setRange}
                options={ANALYTICS_RANGES.map(id => ({ value: id, label: t(RANGE_LABEL[id]) }))}
              />
              <button type="button" className="nw-btn nw-btn--sm" onClick={reload} disabled={loading}
                aria-label={t('refresh')} title={t('refresh')}>
                {loading ? <Spinner /> : <IconRefresh size={14} />}{t('refresh')}
              </button>
            </div>
          </header>

          {state && !state.config.enabled ? <Alert tone="info">{t('pageDisabled')}</Alert> : null}
          {error ? <Alert tone="error">{error}</Alert> : null}

          <div className="nw-kpis">
            <Kpi label={t('kpiSpend')} value={totals ? formatUsd(totals.costUsd) : '—'} meta={totals ? `${t('kpiAvgCost')} ${formatUsd(totals.avgCostPerRequest)}` : ''} />
            <Kpi label={t('kpiTokens')} value={totals ? formatTokens(totals.totalTokens) : '—'} meta={totals ? t('inOut', { input: formatTokens(totals.inputTokens), output: formatTokens(totals.outputTokens) }) : ''} />
            <Kpi label={t('kpiRequests')} value={totals ? totals.requests.toLocaleString('en-US') : '—'} meta={totals ? `${formatTokens(totals.avgTokensPerRequest)} / req` : ''} />
            <Kpi label={t('kpiEnergy')} value={totals ? formatKwh(totals.energyKwh) : '—'} meta={totals ? `${Math.round(totals.energyKwh * 3_600_000).toLocaleString('en-US')} J` : ''} />
            <Kpi label={t('kpiCache')} value={totals ? formatPercent(totals.cacheHitRate) : '—'} meta={totals ? `${formatTokens(totals.cachedTokens)} ${t('columnCached').toLowerCase()}` : ''} />
            <Kpi
              label={t('kpiTokPerSec')} value={totals ? formatTokPerSec(totals.medianTokensPerSecond) : '—'}
              meta={totals && totals.medianTokensPerSecond !== null
                ? t('kpiPeakLow', { peak: formatTokPerSecNumber(totals.peakTokensPerSecond), low: formatTokPerSecNumber(totals.lowTokensPerSecond) })
                : ''}
              title={t('tokPerSecHint')}
            />
            <Kpi
              label={t('kpiTpsDecode')} value={totals ? formatTokPerSec(totals.medianDecodeTokensPerSecond) : '—'}
              meta={totals && totals.medianDecodeTokensPerSecond !== null
                ? t('kpiPeakLow', { peak: formatTokPerSecNumber(totals.peakDecodeTokensPerSecond), low: formatTokPerSecNumber(totals.lowDecodeTokensPerSecond) })
                : ''}
              title={t('decodeTokPerSecHint')}
            />
          </div>

          <section className="nw-card nw-panel" aria-label={t('dailyActivity')}>
            <div className="nw-panel__head">
              <div>
                <h2 className="nw-panel__title">{t('dailyActivity')}</h2>
                <div className="nw-panel__meta">
                  {current
                    ? hasRequests
                      ? rateUnavailable
                        ? unavailableLabel
                        : `${t('peak', { value: formatMetric(peakOf(current.buckets, metric), metric) })}`
                      : t('noRequests')
                    : t('loading')}
                </div>
              </div>
              <Segmented<Metric>
                ariaLabel={t('dailyActivity')} value={metric} onChange={setMetric}
                options={[
                  { value: 'tokens', label: t('metricTokens') }, { value: 'cost', label: t('metricCost') },
                  { value: 'energy', label: t('metricEnergy') }, { value: 'requests', label: t('metricRequests') },
                  { value: 'speed', label: t('metricTokPerSec') },
                  { value: 'decode', label: t('metricTpsDecode') },
                ]}
              />
            </div>
            {current && hasRequests && !rateUnavailable
              ? <ActivityChart report={current} metric={metric} t={t} />
              : <div className="nw-empty" style={{ alignItems: 'center', textAlign: 'center', padding: '28px 0' }}>
                  {loading || !current
                    ? <span className="nw-row"><Spinner /> {t('loading')}</span>
                    : rateUnavailable
                      ? <><span className="nw-empty__title">{unavailableLabel}</span><span>{unavailableHint}</span></>
                      : <><span className="nw-empty__title">{t('noRequests')}</span><span>{t('chartEmpty')}</span></>}
                </div>}
          </section>

          <section className="nw-card nw-panel" aria-label={t('modelBreakdown')}>
            <div className="nw-panel__head">
              <h2 className="nw-panel__title">{t('modelBreakdown')}</h2>
              <span className="nw-panel__meta">{current ? t('modelsCount', { count: current.byModel.length }) : ''}</span>
            </div>
            {current && current.byModel.length > 0 ? (
              <div className="nw-table-wrap">
                <table className="nw-table">
                  <thead>
                    <tr>
                      <th>{t('columnModel')}</th>
                      <th className="nw-right">{t('columnRequests')}</th>
                      <th className="nw-right">{t('columnTokens')}</th>
                      <th className="nw-right">{t('columnCached')}</th>
                      <th className="nw-right">{t('columnCost')}</th>
                      <th className="nw-right">{t('columnShare')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {current.byModel.map(row => (
                      <tr key={row.model}>
                        <td className="nw-wrap-cell">
                          <span className="nw-table__primary">{row.name}</span>
                          {row.name !== row.model ? <span className="nw-table__sub">{row.model}</span> : null}
                        </td>
                        <td className="nw-right nw-num">{row.requests.toLocaleString('en-US')}</td>
                        <td className="nw-right nw-num">
                          {formatTokens(row.totalTokens)}
                          <span className="nw-table__sub">{t('inOut', { input: formatTokens(row.inputTokens), output: formatTokens(row.outputTokens) })}</span>
                        </td>
                        <td className="nw-right nw-num">{row.cachedTokens > 0 ? formatPercent(row.inputTokens + row.cachedTokens > 0 ? (row.cachedTokens / (row.inputTokens + row.cachedTokens)) * 100 : 0) : '—'}</td>
                        <td className="nw-right nw-num">{formatUsd(row.costUsd)}</td>
                        <td className="nw-right">
                          <span className="nw-share">
                            <span className="nw-num">{formatPercent(row.costShare)}</span>
                            <span className="nw-bar" aria-hidden="true"><span className="nw-bar__fill" style={{ width: `${clampPercent(row.costShare)}%` }} /></span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <div className="nw-empty"><span>{t('noRequests')}</span></div>}
          </section>

          <section className="nw-card nw-panel" aria-label={t('liveAccounts')}>
            <div className="nw-panel__head">
              <div>
                <h2 className="nw-panel__title">{t('liveAccounts')}</h2>
                <div className="nw-panel__meta">{t('liveAccountsHint')}</div>
              </div>
              <button type="button" className="nw-btn nw-btn--sm nw-btn--ghost" onClick={() => { void client.refreshQuota() }} aria-label={t('refreshQuotas')} title={t('refreshQuotas')}>
                <IconRefresh size={14} />
              </button>
            </div>
            {accounts.length === 0 ? <div className="nw-empty"><span>{t('poolEmptyHint')}</span></div> : accounts.map(item => (
              <LiveAccount key={item.id} account={item} t={t} now={now} />
            ))}
          </section>

          <section className="nw-card nw-panel" aria-label={t('recentRequests')}>
            <div className="nw-panel__head">
              <h2 className="nw-panel__title">{t('recentRequests')}</h2>
              <span className="nw-panel__meta">{current?.range ? t(RANGE_LABEL[current.range]) : ''}</span>
            </div>
            {current && current.recent.length > 0 ? (
              <div className="nw-table-wrap">
                <table className="nw-table">
                  <thead>
                    <tr>
                      <th>{t('columnTime')}</th><th>{t('columnModel')}</th><th>{t('columnAccount')}</th>
                      <th className="nw-right">{t('columnTokens')}</th><th className="nw-right">{t('columnEnergy')}</th>
                      <th className="nw-right">{t('columnCost')}</th><th className="nw-right">{t('columnLatency')}</th>
                      <th className="nw-right" title={t('tokPerSecHint')}>{t('columnTokPerSec')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {current.recent.map((record, index) => (
                      <tr key={`${record.at}-${index}`}>
                        <td className="nw-recent-time">{formatDateTime(record.at)}</td>
                        <td className="nw-wrap-cell"><span className="nw-table__primary">{record.requestedModel || record.model}</span></td>
                        <td>{record.accountName || record.accountId}</td>
                        <td className="nw-right nw-num">{formatTokens(record.inputTokens + record.outputTokens + record.cachedTokens)}
                          <span className="nw-table__sub">{formatTokens(record.inputTokens)} in · {formatTokens(record.outputTokens)} out</span></td>
                        <td className="nw-right nw-num">{record.energyKwh !== undefined ? formatKwh(record.energyKwh) : '—'}</td>
                        <td className="nw-right nw-num">{record.costUsd !== undefined ? formatUsd(record.costUsd) : '—'}</td>
                        <td className="nw-right nw-num">{record.durationMs !== undefined ? formatDuration(record.durationMs) : '—'}</td>
                        <td className="nw-right nw-num" title={t('tokPerSecHint')}>{formatTokPerSec(tokensPerSecond(record))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <div className="nw-empty"><span>{t('noRequests')}</span></div>}
          </section>

          <footer className="nw-row nw-row--between nw-small nw-faint" style={{ padding: '0 2px' }}>
            <span>Neuralwatt · dsh-neuralwatt {state?.version ?? ''}</span>
            <span>{state ? t('updated', { time: formatTime(state.updatedAt) }) : ''}</span>
          </footer>
        </div>
      </div>
    </div>
  )
}

function Kpi({ label, value, meta, title }: { label: string; value: string; meta: string; title?: string }) {
  return (
    <div className="nw-card nw-kpi" title={title}>
      <span className="nw-kpi__label">{label}</span>
      <span className="nw-kpi__value">{value}</span>
      <span className="nw-kpi__meta nw-truncate">{meta}</span>
    </div>
  )
}

function LiveAccount({ account, t, now }: { account: AccountView; t: TranslateFn; now: number }) {
  const summary = account.quotaSummary
  return (
    <div className="nw-live-account">
      <div className="nw-live-account__top">
        <span className="nw-live-account__name nw-truncate">
          <span className={cx('nw-dot', account.enabled ? (summary?.health === 'exhausted' ? 'nw-dot--warn' : 'nw-dot--on') : '')} />
          {account.name}
          {!account.enabled ? <span className="nw-faint nw-small">· {t('disabled')}</span> : null}
        </span>
        <span className="nw-live-account__meta">{summary ? formatPercent(summary.primary.usedPercent) : t('quotaLoading')}</span>
      </div>
      {summary && summary.metrics.length > 0 ? summary.metrics.slice(0, 3).map(metric => (
        <div key={metric.key} className="nw-col" style={{ gap: 4 }}>
          <div className="nw-row nw-row--between nw-small">
            <span className="nw-muted">{metric.label}</span>
            <span className="nw-num">{formatPercent(metric.usedPercent)}</span>
          </div>
          <LevelBar value={metric.usedPercent} tone={metric.tone} label={metric.label} />
        </div>
      )) : account.quotaError ? <span className="nw-small" style={{ color: 'var(--nw-bad)' }}>{account.quotaError}</span> : null}
      {account.quotaError && summary ? <span className="nw-small" style={{ color: 'var(--nw-bad)' }}>{t('quotaError')}: {account.quotaError}</span> : null}
    </div>
  )
}

function metricValue(bucket: AnalyticsBucket, metric: Metric): number {
  switch (metric) {
    case 'cost': return bucket.costUsd
    case 'energy': return bucket.energyKwh
    case 'requests': return bucket.requests
    case 'speed': return bucket.medianTokensPerSecond ?? 0
    case 'decode': return bucket.medianDecodeTokensPerSecond ?? 0
    default: return bucket.totalTokens
  }
}

function formatMetric(value: number, metric: Metric): string {
  switch (metric) {
    case 'cost': return formatUsd(value)
    case 'energy': return formatKwh(value)
    case 'requests': return Math.round(value).toLocaleString('en-US')
    case 'speed':
    case 'decode': return formatTokPerSec(value)
    default: return formatTokens(value)
  }
}

function isRateMetric(metric: Metric): metric is 'speed' | 'decode' {
  return metric === 'speed' || metric === 'decode'
}

function rateSample(bucket: AnalyticsBucket, metric: 'speed' | 'decode'): { median: number | null; peak: number | null; low: number | null } {
  return metric === 'speed'
    ? { median: bucket.medianTokensPerSecond, peak: bucket.peakTokensPerSecond, low: bucket.lowTokensPerSecond }
    : { median: bucket.medianDecodeTokensPerSecond, peak: bucket.peakDecodeTokensPerSecond, low: bucket.lowDecodeTokensPerSecond }
}

function peakOf(buckets: readonly AnalyticsBucket[], metric: Metric): number {
  if (isRateMetric(metric)) {
    return buckets.reduce((max, bucket) => Math.max(max, rateSample(bucket, metric).peak ?? 0), 0)
  }
  return buckets.reduce((max, bucket) => Math.max(max, metricValue(bucket, metric)), 0)
}

/**
 * Daily activity bars. Every metric uses the same slot, bar width and styling;
 * the two throughput views plot each day's median request rate, with that
 * day's peak/median/low sample repeated in the bar tooltip.
 */
const PLOT = { left: 52, right: 632, top: 14, bottom: 152 }

function ActivityChart({ report, metric, t }: { report: AnalyticsReport; metric: Metric; t: TranslateFn }) {
  const buckets = useMemo(() => report.buckets, [report])
  const values = buckets.map(bucket => metricValue(bucket, metric))
  const max = Math.max(1, ...values)
  const count = buckets.length
  const slot = (PLOT.right - PLOT.left) / Math.max(1, count)
  const barWidth = Math.min(26, Math.max(2, slot * 0.62))
  const labelEvery = count <= 8 ? 1 : count <= 16 ? 2 : count <= 40 ? Math.ceil(count / 7) : Math.ceil(count / 9)
  const dailyPeak = Math.max(0, ...values)
  const rateMetric = isRateMetric(metric)
  const axisValue = (fraction: number): string => {
    const raw = max * fraction
    if (metric === 'tokens') return formatTokens(raw)
    if (metric === 'cost') return formatUsd(raw, { compact: true })
    if (metric === 'energy') return formatKwh(raw, 2).replace(' kWh', '')
    if (rateMetric) return formatTokPerSecNumber(raw)
    return Math.round(raw).toLocaleString('en-US')
  }
  const barTitle = (bucket: AnalyticsBucket, value: number): string => {
    if (isRateMetric(metric)) {
      const sample = rateSample(bucket, metric)
      if (sample.peak === null || sample.median === null || sample.low === null) return `${bucket.label}: —`
      return `${bucket.label}: ${t('speedPeak')} ${formatTokPerSec(sample.peak)} · ${t('speedMedian')} ${formatTokPerSec(sample.median)} · ${t('speedLow')} ${formatTokPerSec(sample.low)} · ${bucket.requests} requests`
    }
    return `${bucket.label}: ${formatMetric(value, metric)} · ${bucket.requests} requests · ${formatUsd(bucket.costUsd)}`
  }
  return (
    <div>
      <svg className="nw-chart" viewBox="0 0 660 190" role="img" aria-label={`${t('dailyActivity')} — ${t(METRIC_LABEL[metric])}`}>
        {[0, 0.5, 1].map(fraction => {
          const y = PLOT.bottom - fraction * (PLOT.bottom - PLOT.top)
          return (
            <g key={fraction}>
              <line x1={PLOT.left} x2={PLOT.right} y1={y} y2={y} stroke="var(--nw-border)" strokeDasharray={fraction === 0 ? undefined : '3 4'} />
              <text x={PLOT.left - 8} y={y + 3.5} textAnchor="end" fontSize="10" fill="var(--nw-fg3)">{axisValue(fraction)}</text>
            </g>
          )
        })}
        {buckets.map((bucket, index) => {
          const value = values[index]!
          const height = value <= 0 ? 0 : Math.max(2, (value / max) * (PLOT.bottom - PLOT.top))
          const x = PLOT.left + index * slot + (slot - barWidth) / 2
          const y = PLOT.bottom - height
          const isLast = index === count - 1
          const isPeak = value > 0 && value === dailyPeak
          return (
            <g key={bucket.date}>
              <rect x={x} y={y} width={barWidth} height={height} rx={Math.min(3, barWidth / 2)} fill={isLast || isPeak ? 'var(--nw-accent)' : 'color-mix(in srgb, var(--nw-accent) 42%, transparent)'}>
                <title>{barTitle(bucket, value)}</title>
              </rect>
              {index % labelEvery === 0 || isLast ? (
                <text x={x + barWidth / 2} y={PLOT.bottom + 16} textAnchor={isLast && count > 1 && index % labelEvery !== 0 ? 'end' : 'middle'} fontSize="10" fill="var(--nw-fg3)">
                  {bucket.label}
                </text>
              ) : null}
            </g>
          )
        })}
      </svg>
      <div className="nw-chart-legend">
        <span>
          <span className="nw-legend-swatch" />
          {rateMetric ? `${t('speedMedian')} · ` : ''}{report.totals.requests} {report.totals.requests === 1 ? 'request' : 'requests'} · {buckets[0]?.label} – {buckets.at(-1)?.label}
        </span>
      </div>
    </div>
  )
}

export { formatAxisLabel }
