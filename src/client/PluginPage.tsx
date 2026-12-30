import { useCallback, useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import {
  ANALYTICS_RANGES, type AccountView, type AnalyticsBucket, type AnalyticsRange, type AnalyticsReport,
  type ModelFilterOption, type ThemeMode, type UsageRecord,
} from '../shared/types.ts'
import { decodeTokensPerSecond, defaultDashboardRange, recordModelKey, recordTotalTokens, tokensPerSecond } from '../shared/analytics.ts'
import {
  clampPercent, cx, formatClock, formatDuration, formatKwh, formatLatencyCompact, formatPercent, formatTokPerSec, formatTokPerSecNumber, formatTokens, formatUsd, shortDayLabel,
} from '../shared/format.ts'
import {
  buildQuotaTrajectories, trajectoryPercentAt, type QuotaTrajectoryChart, type QuotaTrajectoryResource,
} from '../shared/trajectory.ts'
import { errorText, type NeuralwattClient, type Scheme } from './client.ts'
import { IconCheck, IconChevronDown, IconRefresh, NeuralwattMark } from './icons.tsx'
import { formatAxisLabel, formatDateTime, formatTime, type TranslateFn } from './helpers.ts'
import { Alert, LevelBar, Popover, Segmented, Spinner, useClient, useNow, useScheme } from './ui.tsx'

export interface PluginPageInjected {
  client: NeuralwattClient
  t: TranslateFn
  /** Optional starting state for embedded previews/tests; slot registration never passes these. */
  initialRange?: AnalyticsRange
  initialMetric?: Metric
  initialReport?: AnalyticsReport
  initialModels?: string[]
}

type Metric = 'tokens' | 'cost' | 'energy' | 'requests' | 'cache' | 'speed' | 'decode' | 'ttft'

type RecentSortKey = 'time' | 'model' | 'account' | 'tokens' | 'energy' | 'cost' | 'latency' | 'e2e' | 'decode'
type SortDir = 'asc' | 'desc'

interface RecentSort {
  key: RecentSortKey
  dir: SortDir
}

const DEFAULT_RECENT_SORT: RecentSort = { key: 'time', dir: 'desc' }

function compareText(a: string, b: string): number {
  return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })
}

function compareOptional(a: number | undefined, b: number | undefined, dir: SortDir): number {
  const aValid = typeof a === 'number' && Number.isFinite(a)
  const bValid = typeof b === 'number' && Number.isFinite(b)
  if (!aValid && !bValid) return 0
  if (!aValid) return 1
  if (!bValid) return -1
  return (a - b) * (dir === 'asc' ? 1 : -1)
}

/**
 * Order the Recent requests rows. Missing numeric values (untimed requests,
 * records without a decode window) always sort to the bottom, whichever
 * direction is active; equal values keep the report's newest-first order.
 */
export function sortRecentRequests(records: readonly UsageRecord[], sort: RecentSort): UsageRecord[] {
  const dir = sort.dir
  return [...records].sort((a, b) => {
    switch (sort.key) {
      case 'time': return (a.at - b.at) * (dir === 'asc' ? 1 : -1)
      case 'model': return compareText(recordModelKey(a), recordModelKey(b)) * (dir === 'asc' ? 1 : -1)
      case 'account': return compareText(a.accountName || a.accountId, b.accountName || b.accountId) * (dir === 'asc' ? 1 : -1)
      case 'tokens': return (recordTotalTokens(a) - recordTotalTokens(b)) * (dir === 'asc' ? 1 : -1)
      case 'energy': return compareOptional(a.energyKwh, b.energyKwh, dir)
      case 'cost': return compareOptional(a.costUsd, b.costUsd, dir)
      case 'latency': return compareOptional(a.durationMs, b.durationMs, dir)
      case 'e2e': return compareOptional(tokensPerSecond(a) ?? undefined, tokensPerSecond(b) ?? undefined, dir)
      case 'decode': return compareOptional(decodeTokensPerSecond(a) ?? undefined, decodeTokensPerSecond(b) ?? undefined, dir)
    }
  })
}

/** Clicking a header toggles its direction; a new column starts at its useful end. */
export function nextRecentSort(current: RecentSort, key: RecentSortKey): RecentSort {
  if (current.key === key) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  return { key, dir: key === 'model' || key === 'account' ? 'asc' : 'desc' }
}

const RANGE_LABEL: Record<AnalyticsRange, string> = {
  today: 'rangeToday', '7d': 'range7', '30d': 'range30', '90d': 'range90',
}

const METRIC_LABEL: Record<Metric, string> = {
  tokens: 'metricTokens', cost: 'metricCost', energy: 'metricEnergy',
  requests: 'metricRequests', cache: 'metricCache', speed: 'metricTokPerSec', decode: 'metricTpsDecode',
  ttft: 'metricTtft',
}

function modelFilterLabel(selected: readonly string[], options: readonly ModelFilterOption[], t: TranslateFn): string {
  if (selected.length === 0) return t('allModels')
  if (selected.length === 1) {
    const key = selected[0]!
    return options.find(option => option.model === key)?.name ?? key
  }
  return t('modelsSelected', { count: selected.length })
}

function ModelFilter(props: {
  options: readonly ModelFilterOption[]
  selected: readonly string[]
  onChange: (next: string[]) => void
  t: TranslateFn
  scheme: Scheme
  theme: ThemeMode
  barberShopBars: boolean
}) {
  const { options, selected, onChange, t } = props
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLButtonElement | null>(null)
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const close = useCallback(() => setOpen(false), [])
  const label = modelFilterLabel(selected, options, t)
  const toggle = (model: string) => {
    onChange(selectedSet.has(model) ? selected.filter(item => item !== model) : [...selected, model])
  }
  return (
    <>
      <button
        ref={anchorRef} type="button" className="nw-btn nw-btn--sm nw-model-filter"
        aria-haspopup="dialog" aria-expanded={open} aria-label={t('modelFilter')} title={t('modelFilter')}
        onClick={() => setOpen(value => !value)}
      >
        <span className="nw-model-filter__label">{label}</span>
        <IconChevronDown size={13} />
      </button>
      {open && anchorRef.current ? (
        <Popover
          anchor={anchorRef.current} onClose={close} label={t('modelFilter')}
          placement="bottom" scheme={props.scheme} theme={props.theme}
          barberShopBars={props.barberShopBars} width={300}
        >
          <div className="nw-pop__head">
            <span className="nw-pop__title">{t('modelFilter')}</span>
            <button
              type="button" className="nw-btn nw-btn--sm nw-btn--ghost nw-model-filter__clear"
              onClick={() => onChange([])} disabled={selected.length === 0}
            >{t('allModels')}</button>
          </div>
          {options.length === 0
            ? <div className="nw-empty"><span>{t('noRequests')}</span></div>
            : (
              <div className="nw-model-filter__list" role="group" aria-label={t('modelFilter')}>
                {options.map(option => {
                  const checked = selectedSet.has(option.model)
                  return (
                    <button
                      key={option.model} type="button" className="nw-account-option nw-model-filter__option"
                      role="checkbox" aria-checked={checked} onClick={() => toggle(option.model)}
                    >
                      <span className="nw-model-filter__check" aria-hidden="true">{checked ? <IconCheck size={11} /> : null}</span>
                      <span className="nw-model-filter__text">
                        <span className="nw-model-filter__name">{option.name}</span>
                        {option.name !== option.model ? <span className="nw-model-filter__id">{option.model}</span> : null}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
        </Popover>
      ) : null}
    </>
  )
}

export function PluginPage({ client, t, initialRange, initialMetric, initialReport, initialModels }: PluginPageInjected) {
  const snapshot = useClient(client)
  const scheme = useScheme(client)
  const now = useNow(60_000)
  const historyReport = initialReport ?? snapshot.state?.analytics ?? null
  const [range, setRange] = useState<AnalyticsRange>(() => initialRange ?? defaultDashboardRange(historyReport, now))
  // A caller-provided range, an available history report, or a manual choice
  // settles the default; later state updates must not override it.
  const rangeSettled = useRef(initialRange !== undefined || historyReport !== null)
  const [metric, setMetric] = useState<Metric>(initialMetric ?? 'tokens')
  const [account, setAccount] = useState<string>('all')
  const [models, setModels] = useState<string[]>(() => initialModels ?? [])
  const [report, setReport] = useState<AnalyticsReport | null>(initialReport ?? null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [recentSort, setRecentSort] = useState<RecentSort>(DEFAULT_RECENT_SORT)
  const state = snapshot.state

  const effectiveAccount = account !== 'all' && state?.accounts.some(item => item.id === account) ? account : 'all'
  const current = report && report.range === range ? report : null

  useEffect(() => {
    if (rangeSettled.current) return
    const report = initialReport ?? snapshot.state?.analytics
    if (!report) return
    rangeSettled.current = true
    const next = initialRange ?? defaultDashboardRange(report, now)
    if (next !== range) setRange(next)
  }, [initialRange, initialReport, snapshot.state?.analytics, now, range])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    client.fetchAnalytics(range, effectiveAccount, models).then(result => {
      if (cancelled) return
      setReport(result)
    }, (caught: unknown) => {
      if (cancelled) return
      setError(errorText(caught))
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [client, range, effectiveAccount, models, reloadKey, snapshot.state?.updatedAt])

  // Drop selected models that no longer have usage in the current range and
  // account so the filter never points at options the user cannot see.
  useEffect(() => {
    if (!current) return
    const available = new Set(current.modelOptions.map(option => option.model))
    setModels(previous => {
      const next = previous.filter(model => available.has(model))
      return next.length === previous.length ? previous : next
    })
  }, [current])

  const reload = () => { setReloadKey(value => value + 1); void client.refresh() }
  const chooseRange = (next: AnalyticsRange) => {
    rangeSettled.current = true
    setRange(next)
  }
  const totals = current?.totals
  const accounts = state?.accounts ?? []
  const modelOptions = current?.modelOptions ?? report?.modelOptions ?? []
  const hasRequests = current !== null && current.totals.requests > 0
  const hasCacheData = current !== null && current.buckets.some(bucket => typeof bucket.cacheHitRate === 'number')
  const hasSpeedData = current !== null && current.totals.medianTokensPerSecond !== null
  const hasDecodeData = current !== null && current.totals.medianDecodeTokensPerSecond !== null
  const hasTtftData = current !== null && current.totals.medianTtftMs !== null
  const sortedRecent = useMemo(
    () => current ? sortRecentRequests(current.recent, recentSort) : [],
    [current, recentSort],
  )
  const visibleAccounts = useMemo(
    () => (state?.accounts ?? []).filter(item => effectiveAccount === 'all' || item.id === effectiveAccount),
    [state?.accounts, effectiveAccount],
  )
  const trajectory = useMemo(
    () => current ? buildQuotaTrajectories({ report: current, accounts: visibleAccounts, now }) : null,
    [current, visibleAccounts, now],
  )
  const speedUnavailable = metric === 'speed' && hasRequests && !hasSpeedData
  const decodeUnavailable = metric === 'decode' && hasRequests && !hasDecodeData
  const cacheUnavailable = metric === 'cache' && hasRequests && !hasCacheData
  const ttftUnavailable = metric === 'ttft' && hasRequests && !hasTtftData
  const metricUnavailable = speedUnavailable || decodeUnavailable || cacheUnavailable || ttftUnavailable
  const unavailableLabel = speedUnavailable ? t('noSpeedData')
    : decodeUnavailable ? t('noDecodeData')
      : cacheUnavailable ? t('noCacheData') : t('noTtftData')
  const unavailableHint = decodeUnavailable ? t('decodeTokPerSecHint')
    : speedUnavailable ? t('tokPerSecHint')
      : ttftUnavailable ? t('ttftHint') : ''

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
              <ModelFilter
                options={modelOptions} selected={models} onChange={setModels} t={t}
                scheme={scheme} theme={state?.config.theme ?? 'neuralwatt'} barberShopBars={state?.config.barberShopBars ?? false}
              />
              <Segmented<AnalyticsRange>
                ariaLabel={t('pageTitle')} value={range} onChange={chooseRange}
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
            <Kpi
              label={t('kpiTtft')} value={formatDuration(totals?.medianTtftMs)}
              meta={totals && totals.medianTtftMs !== null
                ? t('kpiTtftPeakLow', { peak: formatDuration(totals.peakTtftMs), low: formatDuration(totals.lowTtftMs) })
                : ''}
              title={t('ttftHint')}
            />
          </div>

          <section className="nw-card nw-panel" aria-label={t('quotaTrajectory')}>
            <div className="nw-panel__head">
              <div>
                <h2 className="nw-panel__title">{t('quotaTrajectory')}</h2>
                {current
                  ? <div className="nw-panel__meta">{t('quotaTrajectoryHint', { range: t(RANGE_LABEL[current.range]) })}</div>
                  : null}
              </div>
            </div>
            {current && trajectory && trajectory.trajectories.length > 0
              ? <QuotaTrajectoryPlot chart={trajectory} t={t} />
              : <div className="nw-empty" style={{ alignItems: 'center', textAlign: 'center', padding: '28px 0' }}>
                  {loading || !current
                    ? <span className="nw-row"><Spinner /> {t('loading')}</span>
                    : <span>{t('quotaTrajectoryEmpty')}</span>}
                </div>}
          </section>

          <section className="nw-card nw-panel" aria-label={t('dailyActivity')}>
            <div className="nw-panel__head">
              <div>
                <h2 className="nw-panel__title">{t('dailyActivity')}</h2>
                <div className="nw-panel__meta">
                  {current
                    ? hasRequests
                      ? metricUnavailable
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
                  { value: 'cache', label: t('metricCache') },
                  { value: 'speed', label: t('metricTokPerSec') },
                  { value: 'decode', label: t('metricTpsDecode') },
                  { value: 'ttft', label: t('metricTtft') },
                ]}
              />
            </div>
            {current && hasRequests && !metricUnavailable
              ? <ActivityChart report={current} metric={metric} t={t} />
              : <div className="nw-empty" style={{ alignItems: 'center', textAlign: 'center', padding: '28px 0' }}>
                  {loading || !current
                    ? <span className="nw-row"><Spinner /> {t('loading')}</span>
                    : metricUnavailable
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
                      <SortHeader label={t('columnTime')} sortKey="time" sort={recentSort} onSort={setRecentSort} t={t} />
                      <SortHeader label={t('columnModel')} sortKey="model" sort={recentSort} onSort={setRecentSort} t={t} />
                      <SortHeader label={t('columnAccount')} sortKey="account" sort={recentSort} onSort={setRecentSort} t={t} />
                      <SortHeader label={t('columnTokens')} sortKey="tokens" sort={recentSort} onSort={setRecentSort} right t={t} />
                      <SortHeader label={t('columnEnergy')} sortKey="energy" sort={recentSort} onSort={setRecentSort} right t={t} />
                      <SortHeader label={t('columnCost')} sortKey="cost" sort={recentSort} onSort={setRecentSort} right t={t} />
                      <SortHeader label={t('columnLatency')} sortKey="latency" sort={recentSort} onSort={setRecentSort} right t={t} />
                      <SortHeader label={t('columnTokPerSec')} sortKey="e2e" sort={recentSort} onSort={setRecentSort} right
                        title={t('tokPerSecHint')} t={t} />
                      <SortHeader label={t('columnTpsDecode')} sortKey="decode" sort={recentSort} onSort={setRecentSort} right
                        title={t('decodeTokPerSecHint')} t={t} />
                    </tr>
                  </thead>
                  <tbody>
                    {sortedRecent.map((record, index) => (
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
                        <td className="nw-right nw-num" title={t('decodeTokPerSecHint')}>{formatTokPerSec(decodeTokensPerSecond(record))}</td>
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

function SortHeader({ label, sortKey, sort, onSort, right, title, t }: {
  label: string
  sortKey: RecentSortKey
  sort: RecentSort
  onSort: (update: (current: RecentSort) => RecentSort) => void
  right?: boolean
  title?: string
  t: TranslateFn
}) {
  const active = sort.key === sortKey
  const ariaSort = active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'
  return (
    <th className={right ? 'nw-right' : undefined} aria-sort={ariaSort}>
      <button
        type="button"
        className="nw-sort"
        title={title ?? t('sortBy', { column: label })}
        aria-label={t('sortBy', { column: label })}
        onClick={() => onSort(current => nextRecentSort(current, sortKey))}
      >
        {label}
        <span className={cx('nw-sort__arrow', active && 'nw-sort__arrow--on')} aria-hidden="true">
          {active ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}
        </span>
      </button>
    </th>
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
    case 'cache': return bucket.cacheHitRate ?? 0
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
    case 'cache': return formatPercent(value)
    case 'speed':
    case 'decode': return formatTokPerSec(value)
    case 'ttft': return formatDuration(value)
    default: return formatTokens(value)
  }
}

function isRateMetric(metric: Metric): metric is 'speed' | 'decode' | 'ttft' {
  return metric === 'speed' || metric === 'decode' || metric === 'ttft'
}

/** Chart label for a range-bar value: compact tok/s, or seconds for TTFT. */
function formatRateNumber(value: number, metric: 'speed' | 'decode' | 'ttft'): string {
  return metric === 'ttft' ? formatLatencyCompact(value) : formatTokPerSecNumber(value)
}

/** Tooltip label for a range-bar value: tok/s with unit, or exact duration. */
function formatRateValue(value: number, metric: 'speed' | 'decode' | 'ttft'): string {
  return metric === 'ttft' ? formatDuration(value) : formatTokPerSec(value)
}

function rateSample(bucket: AnalyticsBucket, metric: 'speed' | 'decode' | 'ttft'): { median: number | null; peak: number | null; low: number | null } {
  if (metric === 'speed') {
    return { median: bucket.medianTokensPerSecond, peak: bucket.peakTokensPerSecond, low: bucket.lowTokensPerSecond }
  }
  if (metric === 'decode') {
    return { median: bucket.medianDecodeTokensPerSecond, peak: bucket.peakDecodeTokensPerSecond, low: bucket.lowDecodeTokensPerSecond }
  }
  return { median: bucket.medianTtftMs, peak: bucket.peakTtftMs, low: bucket.lowTtftMs }
}

function peakOf(buckets: readonly AnalyticsBucket[], metric: Metric): number {
  if (isRateMetric(metric)) {
    return buckets.reduce((max, bucket) => Math.max(max, rateSample(bucket, metric).peak ?? 0), 0)
  }
  return buckets.reduce((max, bucket) => Math.max(max, metricValue(bucket, metric)), 0)
}

/**
 * Daily activity bars. Ordinary metrics use one bar per day. The throughput
 * views and time to first token use a stacked range bar per day: the low band
 * runs from zero to the day's low, the median band from low to median, and
 * the peak band from median to peak. The top of the bar and the y-axis
 * therefore stay in the metric's unit (tok/s or seconds), while the three
 * bands mark where the day's statistics fall. When
 * the bars are wide enough (today, 7d and 30d), the three numeric values are
 * printed inside each bar, top-aligned to their bands. When a bar is too
 * short for all three rows, only the overflowing rows move above it and use
 * the theme foreground ink so they stay readable; 90d keeps the tooltip.
 */
const PLOT = { left: 52, right: 632, top: 14, bottom: 152 }

type RateBand = 'peak' | 'median' | 'low'

interface RateLabel {
  band: RateBand
  text: string
  y: number
  outside: boolean
}

function layoutRateLabels(
  sample: { peak: number; median: number; low: number },
  peakTop: number,
  medianTop: number,
  lowTop: number,
  barBottom: number,
  fontSize: number,
  formatValue: (value: number) => string,
): RateLabel[] {
  // SVG glyph boxes are ~1.4em tall; use that for collision and clamping.
  const rowHeight = fontSize * 1.45
  const rowStep = rowHeight + 0.8
  const pad = 2.2
  let peakY = peakTop + pad
  let medianY = Math.max(medianTop + pad, peakY + rowStep)
  let lowY = Math.max(lowTop + pad, medianY + rowStep)
  // Keep each number top-aligned to its band (peak at the bar top), but stack
  // colliding rows (equal values, thin low/median bands) without overlap. A
  // short 30-day bar cannot hold three rows, so lift the stack just enough to
  // keep its bottom inside the bar; any row still above the bar gets the
  // background-aware ink.
  const overflow = lowY - (barBottom - pad - rowHeight)
  if (overflow > 0) {
    peakY -= overflow
    medianY -= overflow
    lowY -= overflow
  }
  const rows: Array<Pick<RateLabel, 'band' | 'text' | 'y'>> = [
    { band: 'peak', text: formatValue(sample.peak), y: peakY },
    { band: 'median', text: formatValue(sample.median), y: medianY },
    { band: 'low', text: formatValue(sample.low), y: lowY },
  ]
  return rows.map(row => ({
    ...row,
    // A row lifted above the bar sits on the chart background, not on a band.
    outside: row.y < peakTop - 0.01 || row.y + rowHeight > barBottom + 0.01,
  }))
}

const TRAJECTORY_COLORS = [
  'var(--nw-series-1)', 'var(--nw-series-2)', 'var(--nw-series-3)',
  'var(--nw-series-4)', 'var(--nw-series-5)', 'var(--nw-series-6)',
]

const TRAJECTORY_PLOT = { width: 660, height: 196, left: 44, right: 644, top: 14, bottom: 166 }

function trajectoryResourceLabel(resource: QuotaTrajectoryResource, t: TranslateFn): string {
  if (resource === 'period') return t('trajectoryResourcePeriod')
  if (resource === 'credits') return t('trajectoryResourceCredits')
  return t('trajectoryResourceKey')
}

function trajectoryPath(
  points: readonly { at: number; percent: number }[],
  xOf: (at: number) => number,
  yOf: (percent: number) => number,
): string {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'}${xOf(point.at).toFixed(2)} ${yOf(point.percent).toFixed(2)}`).join(' ')
}

function TrajectorySwatch({
  color = 'currentColor',
  dash,
  usageAndForecast = false,
}: {
  color?: string
  dash?: string
  usageAndForecast?: boolean
}) {
  if (usageAndForecast) {
    return (
      <svg className="nw-trajectory-swatch" width="34" height="8" viewBox="0 0 34 8" aria-hidden="true">
        <line className="nw-trajectory-swatch__usage" x1="1" y1="4" x2="15" y2="4" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        <line className="nw-trajectory-swatch__forecast" x1="19" y1="4" x2="33" y2="4" stroke={color} strokeWidth="1.8" strokeDasharray="4 4" strokeLinecap="round" />
      </svg>
    )
  }
  return (
    <svg className="nw-trajectory-swatch" width="26" height="8" viewBox="0 0 26 8" aria-hidden="true">
      <line x1="1" y1="4" x2="25" y2="4" stroke={color} strokeWidth="1.8" strokeDasharray={dash} strokeLinecap="round" />
    </svg>
  )
}

function QuotaTrajectoryPlot({ chart, t }: { chart: QuotaTrajectoryChart; t: TranslateFn }) {
  const [hoverAt, setHoverAt] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const plotWidth = TRAJECTORY_PLOT.right - TRAJECTORY_PLOT.left
  const plotHeight = TRAJECTORY_PLOT.bottom - TRAJECTORY_PLOT.top
  const span = Math.max(1, chart.endAt - chart.startAt)
  const xOf = (at: number) => TRAJECTORY_PLOT.left + (Math.min(chart.endAt, Math.max(chart.startAt, at)) - chart.startAt) / span * plotWidth
  const peak = Math.max(
    100,
    ...chart.trajectories.flatMap(item => [item.currentPercent, item.projectedPercent, ...item.history.map(point => point.percent)]),
  )
  const yMax = Math.max(100, Math.ceil((peak + 5) / 50) * 50)
  const yOf = (percent: number) => TRAJECTORY_PLOT.bottom - Math.min(yMax, Math.max(0, percent)) / yMax * plotHeight
  const gridValues: number[] = []
  for (let value = 0; value <= yMax; value += 50) gridValues.push(value)
  const nowX = xOf(chart.now)
  const locale = chart.locale || 'en'
  const spanDays = span / 86_400_000
  const tickCount = 4
  const ticks = Array.from({ length: tickCount }, (_, index) => chart.startAt + (span * index) / (tickCount - 1))
  const tickLabel = (timestamp: number): string => {
    const day = shortDayLabel(timestamp, locale)
    return spanDays < 2 ? `${day} ${formatClock(timestamp, locale)}` : day
  }
  const nowLabelAnchor = nowX > TRAJECTORY_PLOT.left + plotWidth * 0.72 ? 'end' : 'start'
  const nowLabelX = nowLabelAnchor === 'end' ? nowX - 4 : nowX + 4
  const hover = hoverAt === null
    ? null
    : {
        at: hoverAt,
        x: xOf(hoverAt),
        usage: hoverAt <= chart.now,
        rows: chart.trajectories.map((item, index) => ({
          item,
          index,
          percent: hoverAt <= chart.now
            ? trajectoryPercentAt(item.history, hoverAt)
            : trajectoryPercentAt(item.forecast, hoverAt),
        })),
      }
  const tipAlign = hover === null
    ? 'center'
    : hover.x < TRAJECTORY_PLOT.left + plotWidth * 0.33
      ? 'left'
      : hover.x > TRAJECTORY_PLOT.left + plotWidth * 0.67
        ? 'right'
        : 'center'
  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const x = ((event.clientX - rect.left) / rect.width) * TRAJECTORY_PLOT.width
    const y = ((event.clientY - rect.top) / rect.height) * TRAJECTORY_PLOT.height
    if (x < TRAJECTORY_PLOT.left || x > TRAJECTORY_PLOT.right || y < TRAJECTORY_PLOT.top || y > TRAJECTORY_PLOT.bottom) {
      setHoverAt(null)
      return
    }
    setHoverAt(chart.startAt + ((x - TRAJECTORY_PLOT.left) / plotWidth) * span)
  }
  return (
    <div className="nw-trajectory-chart">
      <svg
        ref={svgRef}
        className="nw-chart"
        viewBox={`0 0 ${TRAJECTORY_PLOT.width} ${TRAJECTORY_PLOT.height}`}
        role="img"
        aria-label={t('quotaTrajectory')}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHoverAt(null)}
      >
        {gridValues.map(value => {
          const y = yOf(value)
          return (
            <g key={value}>
              <line
                x1={TRAJECTORY_PLOT.left} x2={TRAJECTORY_PLOT.right} y1={y} y2={y}
                stroke={value === 100 ? 'var(--nw-fg3)' : 'var(--nw-border)'}
                strokeDasharray={value === 100 ? '4 4' : undefined}
              />
              <text x={TRAJECTORY_PLOT.left - 8} y={y + 3.5} textAnchor="end" fontSize="10" fill="var(--nw-fg3)">{value}%</text>
            </g>
          )
        })}
        <line x1={nowX} x2={nowX} y1={TRAJECTORY_PLOT.top} y2={TRAJECTORY_PLOT.bottom} stroke="var(--nw-border-strong)" strokeDasharray="2 4" />
        <text x={nowLabelX} y={TRAJECTORY_PLOT.top - 3} textAnchor={nowLabelAnchor} fontSize="9" fill="var(--nw-fg3)">{t('trajectoryNow')}</text>
        {ticks.map((timestamp, index) => {
          const anchor = index === 0 ? 'start' : index === ticks.length - 1 ? 'end' : 'middle'
          return (
            <text key={timestamp} x={xOf(timestamp)} y={TRAJECTORY_PLOT.bottom + 16} textAnchor={anchor} fontSize="10" fill="var(--nw-fg3)">
              {tickLabel(timestamp)}
            </text>
          )
        })}
        {chart.trajectories.map((item, index) => {
          const color = TRAJECTORY_COLORS[index % TRAJECTORY_COLORS.length]!
          const currentY = yOf(item.currentPercent)
          const projectedY = yOf(item.projectedPercent)
          return (
            <g key={item.accountId}>
              <path d={trajectoryPath(item.history, xOf, yOf)} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
              <path d={trajectoryPath(item.forecast, xOf, yOf)} fill="none" stroke={color} strokeWidth="1.8" strokeDasharray="4 4" strokeLinejoin="round" strokeLinecap="round" />
              <circle cx={nowX} cy={currentY} r="3.2" fill={color} stroke="var(--nw-surface)" strokeWidth="1" />
              <circle cx={xOf(item.horizonAt)} cy={projectedY} r="3" fill="var(--nw-surface)" stroke={color} strokeWidth="1.8" />
            </g>
          )
        })}
        {hover && (
          <g className="nw-trajectory-crosshair" pointerEvents="none">
            <line x1={hover.x} x2={hover.x} y1={TRAJECTORY_PLOT.top} y2={TRAJECTORY_PLOT.bottom} stroke="var(--nw-border-strong)" strokeDasharray="2 3" />
            {hover.rows.map(row => row.percent === null ? null : (
              <circle
                key={row.item.accountId}
                cx={hover.x}
                cy={yOf(row.percent)}
                r="3.2"
                fill="var(--nw-surface)"
                stroke={TRAJECTORY_COLORS[row.index % TRAJECTORY_COLORS.length]!}
                strokeWidth="1.8"
              />
            ))}
          </g>
        )}
      </svg>
      {hover && (
        <div
          className={`nw-trajectory-tooltip nw-trajectory-tooltip--${tipAlign}`}
          style={{
            left: `${(hover.x / TRAJECTORY_PLOT.width) * 100}%`,
            top: `${(TRAJECTORY_PLOT.top / TRAJECTORY_PLOT.height) * 100}%`,
          }}
          role="tooltip"
        >
          <div className="nw-trajectory-tooltip__head">
            <span className="nw-trajectory-tooltip__date">
              {shortDayLabel(hover.at, locale)} {formatClock(hover.at, locale)}
            </span>
            <span className="nw-trajectory-tooltip__kind">
              {hover.usage ? t('trajectoryUsage') : t('trajectoryForecast')}
            </span>
          </div>
          {hover.rows.map(row => (
            <div className="nw-trajectory-tooltip__row" key={row.item.accountId}>
              <span
                className="nw-trajectory-tooltip__dot"
                style={{ background: TRAJECTORY_COLORS[row.index % TRAJECTORY_COLORS.length]! }}
              />
              <span className="nw-trajectory-tooltip__name">{row.item.name}</span>
              <span className="nw-trajectory-tooltip__resource">{trajectoryResourceLabel(row.item.resource, t)}</span>
              <span className="nw-trajectory-tooltip__value">
                {row.percent === null ? '—' : formatPercent(row.percent)}
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="nw-chart-legend">
        <span><TrajectorySwatch />{t('trajectoryUsage')}</span>
        <span><TrajectorySwatch dash="4 4" />{t('trajectoryForecast')}</span>
        <span><TrajectorySwatch color="var(--nw-fg3)" dash="4 4" />{t('trajectoryLimit')}</span>
      </div>
      <div className="nw-trajectory-legend">
        {chart.trajectories.map((item, index) => {
          const color = TRAJECTORY_COLORS[index % TRAJECTORY_COLORS.length]!
          const limitNote = item.hitsLimitAt === null
            ? null
            : item.currentPercent >= 100
              ? t('trajectoryLimitReached')
              : t('trajectoryReachesLimit', { date: shortDayLabel(item.hitsLimitAt, locale) })
          return (
            <span className="nw-trajectory-legend__item" key={item.accountId}>
              <TrajectorySwatch color={color} usageAndForecast />
              <span className="nw-trajectory-legend__name">{item.name}</span>
              <span className="nw-trajectory-legend__value">
                {formatPercent(item.currentPercent)} → {formatPercent(item.projectedPercent)}{limitNote ? ` · ${limitNote}` : ''}
              </span>
            </span>
          )
        })}
      </div>
    </div>
  )
}

function ActivityChart({ report, metric, t }: { report: AnalyticsReport; metric: Metric; t: TranslateFn }) {
  const clipPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const buckets = useMemo(() => report.buckets, [report])
  const rateMetric = isRateMetric(metric)
  const rateKind: 'speed' | 'decode' | 'ttft' = rateMetric ? metric : 'speed'
  const rateSamples = rateMetric ? buckets.map(bucket => rateSample(bucket, metric)) : []
  // Rate bars are scaled to the day's peak so the stack top and y-axis are real values.
  const values = buckets.map((bucket, index) => rateMetric ? (rateSamples[index]!.peak ?? 0) : metricValue(bucket, metric))
  // Cache hit rate is always a 0–100% scale, never rescaled to the best day.
  const max = metric === 'cache' ? 100 : Math.max(1, ...values)
  const dailyPeak = Math.max(0, ...values)
  const count = buckets.length
  const slot = (PLOT.right - PLOT.left) / Math.max(1, count)
  const barWidth = rateMetric ? Math.min(36, Math.max(2, slot * 0.92)) : Math.min(26, Math.max(2, slot * 0.62))
  const labelEvery = count <= 8 ? 1 : count <= 16 ? 2 : count <= 40 ? Math.ceil(count / 7) : Math.ceil(count / 9)
  let rateLabelChars = 1
  for (const sample of rateSamples) {
    if (sample.peak === null || sample.median === null || sample.low === null) continue
    for (const value of [sample.peak, sample.median, sample.low]) {
      rateLabelChars = Math.max(rateLabelChars, formatRateNumber(value, rateKind).length)
    }
  }
  // Keep four-character values inside a 30-day bar; 90-day bars are too
  // narrow for three legible rows, so they rely on the tooltip.
  const rateFontSize = Math.min(10, (barWidth - 2.2) / (rateLabelChars * 0.62))
  const showRateLabels = rateMetric && barWidth >= 17 && rateFontSize >= 6
  // Ordinary bars are narrower than the throughput range bars, so their day
  // value floats just above the bar in the theme foreground ink. The label
  // shrinks to fit the spacing between bars and is dropped when it would be
  // too small to read (90-day view), where the hover tooltip takes over.
  const compactCount = (value: number): string => formatTokens(value).replace(/\.0(?=[KMBT]$)/, '')
  const valueLabel = (value: number): string => {
    if (metric === 'tokens' || metric === 'requests') return compactCount(value)
    if (metric === 'cost') return formatUsd(value, { compact: true }).replace(/(\.\d*?)0+$/, '$1')
    if (metric === 'energy') return formatKwh(value, value >= 0.01 ? 2 : 4).replace(' kWh', '')
    if (metric === 'cache') return formatPercent(value)
    return formatTokPerSecNumber(value)
  }
  const hasValueLabel = (bucket: AnalyticsBucket, value: number): boolean =>
    metric === 'cache' ? bucket.cacheHitRate !== null : value > 0
  let valueLabelChars = 1
  if (!rateMetric) {
    for (let index = 0; index < count; index++) {
      const value = values[index]!
      if (hasValueLabel(buckets[index]!, value)) valueLabelChars = Math.max(valueLabelChars, valueLabel(value).length)
    }
  }
  const valueFontSize = Math.min(10, (slot - 1.2) / (valueLabelChars * 0.62))
  const showValueLabels = !rateMetric && valueFontSize >= 4.5
  const plotHeight = PLOT.bottom - PLOT.top
  const axisValue = (fraction: number): string => {
    const raw = max * fraction
    if (metric === 'tokens') return formatTokens(raw)
    if (metric === 'cost') return formatUsd(raw, { compact: true })
    if (metric === 'energy') return formatKwh(raw, 2).replace(' kWh', '')
    if (metric === 'cache') return `${Math.round(raw)}%`
    if (rateMetric) return formatRateNumber(raw, rateKind)
    return Math.round(raw).toLocaleString('en-US')
  }
  const barTitle = (bucket: AnalyticsBucket, value: number): string => {
    if (isRateMetric(metric)) {
      const sample = rateSample(bucket, metric)
      if (sample.peak === null || sample.median === null || sample.low === null) return `${bucket.label}: —`
      return `${bucket.label}: ${t('speedPeak')} ${formatRateValue(sample.peak, metric)} · ${t('speedMedian')} ${formatRateValue(sample.median, metric)} · ${t('speedLow')} ${formatRateValue(sample.low, metric)} · ${bucket.requests} requests`
    }
    if (metric === 'cache') {
      return `${bucket.label}: ${formatPercent(bucket.cacheHitRate)} · ${formatTokens(bucket.cachedTokens)} ${t('columnCached').toLowerCase()} · ${bucket.requests} requests`
    }
    return `${bucket.label}: ${formatMetric(value, metric)} · ${bucket.requests} requests · ${formatUsd(bucket.costUsd)}`
  }
  return (
    <div>
      <svg className="nw-chart" viewBox="0 0 660 190" role="img" aria-label={`${t('dailyActivity')} — ${t(METRIC_LABEL[metric])}`}>
        {[0, 0.5, 1].map(fraction => {
          const y = PLOT.bottom - fraction * plotHeight
          return (
            <g key={fraction}>
              <line x1={PLOT.left} x2={PLOT.right} y1={y} y2={y} stroke="var(--nw-border)" strokeDasharray={fraction === 0 ? undefined : '3 4'} />
              <text x={PLOT.left - 8} y={y + 3.5} textAnchor="end" fontSize="10" fill="var(--nw-fg3)">{axisValue(fraction)}</text>
            </g>
          )
        })}
        {buckets.map((bucket, index) => {
          const value = values[index]!
          const sample = rateMetric ? rateSamples[index]! : null
          const rateReady = sample !== null && sample.peak !== null && sample.median !== null && sample.low !== null
          const height = rateMetric
            ? (rateReady ? (sample!.peak! / max) * plotHeight : 0)
            : (value <= 0 ? 0 : Math.max(2, (value / max) * plotHeight))
          const x = PLOT.left + index * slot + (slot - barWidth) / 2
          const y = PLOT.bottom - height
          const isLast = index === count - 1
          const xLabel = isLast && count > 1 && index % labelEvery !== 0
          const label = (
            <text x={x + barWidth / 2} y={PLOT.bottom + 16} textAnchor={xLabel ? 'end' : 'middle'} fontSize="10" fill="var(--nw-fg3)">
              {bucket.label}
            </text>
          )
          return (
            <g key={bucket.date}>
              {rateMetric ? (
                rateReady && height > 0 ? (
                  <>
                    <title>{barTitle(bucket, value)}</title>
                    <clipPath id={`${clipPrefix}-rate-${index}`}>
                      <rect x={x} y={y} width={barWidth} height={height} rx={Math.min(2.5, barWidth / 2)} />
                    </clipPath>
                    {(() => {
                      const peak = sample!.peak!
                      const median = sample!.median!
                      const low = sample!.low!
                      const peakTop = PLOT.bottom - (peak / max) * plotHeight
                      const medianTop = PLOT.bottom - (median / max) * plotHeight
                      const lowTop = PLOT.bottom - (low / max) * plotHeight
                      return (
                        <>
                          <g clipPath={`url(#${clipPrefix}-rate-${index})`}>
                            <rect className="nw-chart__rate-band" data-band="low" x={x} y={lowTop} width={barWidth} height={Math.max(0, PLOT.bottom - lowTop)} fill="var(--nw-rate-low)" />
                            <rect className="nw-chart__rate-band" data-band="median" x={x} y={medianTop} width={barWidth} height={Math.max(0, lowTop - medianTop + 0.2)} fill="var(--nw-rate-median)" />
                            <rect className="nw-chart__rate-band" data-band="peak" x={x} y={peakTop} width={barWidth} height={Math.max(0, medianTop - peakTop + 0.2)} fill="var(--nw-rate-peak)" />
                          </g>
                          {showRateLabels
                            ? layoutRateLabels({ peak, median, low }, peakTop, medianTop, lowTop, PLOT.bottom, rateFontSize, value => formatRateNumber(value, rateKind)).map(row => (
                                <text
                                  key={row.band}
                                  className={`nw-chart__rate-label${row.outside ? ' nw-chart__rate-label--outside' : ''}`}
                                  data-band={row.band}
                                  x={x + barWidth / 2}
                                  y={row.y}
                                  textAnchor="middle"
                                  dominantBaseline="hanging"
                                  fontSize={rateFontSize}
                                >
                                  {row.text}
                                </text>
                              ))
                            : null}
                        </>
                      )
                    })()}
                  </>
                ) : null
              ) : (
                <>
                  <rect x={x} y={y} width={barWidth} height={height} rx={Math.min(3, barWidth / 2)} fill={isLast || (value > 0 && value === dailyPeak) ? 'var(--nw-accent)' : 'color-mix(in srgb, var(--nw-accent) 42%, transparent)'}>
                    <title>{barTitle(bucket, value)}</title>
                  </rect>
                  {showValueLabels && hasValueLabel(bucket, value) ? (
                    <text
                      className="nw-chart__value-label"
                      x={x + barWidth / 2}
                      y={y - 2}
                      textAnchor="middle"
                      fontSize={valueFontSize}
                    >
                      {valueLabel(value)}
                    </text>
                  ) : null}
                </>
              )}
              {index % labelEvery === 0 || isLast ? label : null}
            </g>
          )
        })}
      </svg>
      <div className="nw-chart-legend">
        {rateMetric ? (
          <span className="nw-chart-legend__series">
            <span><span className="nw-legend-swatch nw-legend-swatch--peak" />{t('speedPeak')}</span>
            <span><span className="nw-legend-swatch nw-legend-swatch--median" />{t('speedMedian')}</span>
            <span><span className="nw-legend-swatch nw-legend-swatch--low" />{t('speedLow')}</span>
          </span>
        ) : null}
        <span className="nw-chart-legend__meta">
          {report.totals.requests} {report.totals.requests === 1 ? 'request' : 'requests'} · {buckets[0]?.label} – {buckets.at(-1)?.label}
        </span>
      </div>
    </div>
  )
}

export { formatAxisLabel }
