import { useEffect, useState } from 'react'
import type { AnalyticsRange, AnalyticsReport, SidebarView } from '../shared/types.ts'
import { clampPercent, cx, formatClock, formatPercent, formatTokPerSec, formatTokens, formatUsd } from '../shared/format.ts'
import type { NeuralwattClient } from './client.ts'
import { NeuralwattMark, IconBars, IconTrendUp, IconRefresh } from './icons.tsx'
import { enabledAccounts, pickBestAccount, type TranslateFn } from './helpers.ts'
import { MetricRows, Segmented, Spinner, TabBar, useClient, useNow, useScheme } from './ui.tsx'

export interface SidebarCardInjected {
  client: NeuralwattClient
  t: TranslateFn
}

type SidebarTab = 'quota' | 'trend'
type TrendRange = Extract<AnalyticsRange, '7d' | '30d'>

export function SidebarCard(props: SidebarCardInjected & { wide?: boolean; initialTab?: SidebarTab; initialTrend?: AnalyticsReport; view?: SidebarView }) {
  const { client, t, wide } = props
  const snapshot = useClient(client)
  const scheme = useScheme(client)
  const now = useNow()
  // The optional initial* props let embedded previews/tests choose a starting
  // tab and supply data; slot registration never passes them.
  const [tab, setTab] = useState<SidebarTab>(props.initialTab ?? 'quota')
  const [range, setRange] = useState<TrendRange>(props.initialTrend?.range === '30d' ? '30d' : '7d')
  const [trend, setTrend] = useState<AnalyticsReport | null>(props.initialTrend ?? null)
  const [trendLoading, setTrendLoading] = useState(false)
  const [trendError, setTrendError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    if (tab !== 'trend') return
    let cancelled = false
    setTrendLoading(true)
    setTrendError(null)
    client.fetchAnalytics(range).then(report => {
      if (cancelled) return
      setTrend(report)
    }, (error: unknown) => {
      if (cancelled) return
      setTrendError(error instanceof Error ? error.message : String(error))
    }).finally(() => { if (!cancelled) setTrendLoading(false) })
    return () => { cancelled = true }
  }, [client, tab, range, snapshot.state?.updatedAt])

  const state = snapshot.state
  if (!wide || !state || !state.config.enabled || !state.config.showSidebar) return null

  const enabled = enabledAccounts(state.accounts)
  const account = pickBestAccount(enabled)
  const summary = account?.quotaSummary ?? null
  const quotaStale = account?.quotaStale === true && summary !== null && summary.metrics.length > 0
  const decodeTokPerSec = state.analytics.totals.medianDecodeTokensPerSecond
  const view = props.view ?? state.config.sidebarView

  const refresh = async () => {
    setRefreshing(true)
    try { await client.refreshQuota() } finally { setRefreshing(false) }
  }

  const toggleTab = (next: SidebarTab) => setTab(next)
  const openDashboard = () => { client.openPage() }

  if (view === 'minimal') {
    const primary = summary?.primary ?? null
    const primaryText = primary ? `${primary.label} ${formatPercent(primary.usedPercent)}` : t('quotaLoading')
    return (
      <div className="nw-root nw-sidebar-root nw-sidebar-root--minimal" data-nw-scheme={scheme} data-nw-theme={state.config.theme}
        data-nw-bars={state.config.barberShopBars ? 'hatched' : undefined} data-nw-view="minimal">
        {account ? (
          <button
            type="button"
            className={cx('nw-sidebar-pill', quotaStale && 'nw-sidebar-pill--cached')}
            data-nw-cached={quotaStale ? 'true' : undefined}
            aria-label={`${t('openDashboardAria')}: ${account.name}, ${primaryText}`}
            title={`${account.name} · ${primaryText}${quotaStale ? ` · ${t('showingCachedQuota')}` : ''} — ${t('openDashboardAria')}`}
            onClick={openDashboard}
          >
            <span className="nw-sidebar-pill__mark"><NeuralwattMark size={13} /></span>
            <span className="nw-bar nw-sidebar-pill__bar" aria-hidden="true">
              <span className="nw-bar__fill" data-tone={primary?.tone ?? 'unknown'} style={{ width: `${clampPercent(primary?.usedPercent ?? 0)}%` }} />
            </span>
            <span className="nw-sidebar-pill__pct nw-num">{formatPercent(primary?.usedPercent ?? null)}</span>
          </button>
        ) : (
          <div className="nw-empty nw-empty--compact"><span className="nw-empty__title">{t('noAccountTitle')}</span></div>
        )}
      </div>
    )
  }

  if (view === 'compact') {
    const compactMetrics = summary
      ? (() => {
          const selected = summary.metrics.filter(metric => metric.key === 'period' || metric.key === 'daily').slice(0, 2)
          return selected.length > 0 ? selected : [summary.primary]
        })()
      : []
    return (
      <div className="nw-root nw-sidebar-root" data-nw-scheme={scheme} data-nw-theme={state.config.theme}
        data-nw-bars={state.config.barberShopBars ? 'hatched' : undefined} data-nw-view="compact">
        <div className="nw-sidebar nw-sidebar--compact">
          <div className="nw-sidebar__head nw-sidebar__head--compact">
            <span className="nw-brand">
              <span className="nw-brand__mark"><NeuralwattMark size={14} /></span>
              <span className="nw-brand__name">Neuralwatt</span>
            </span>
            {account ? (
              <span className="nw-sidebar__acct" title={`${account.name}${summary ? ' · ' + summary.primary.label + ' ' + formatPercent(summary.primary.usedPercent) : ''}`}>
                <span className={cx('nw-dot', summary?.health === 'exhausted' ? 'nw-dot--warn' : 'nw-dot--on')} />
                <span className="nw-truncate">{account.name}</span>
              </span>
            ) : null}
            <button type="button" className="nw-icon-btn" style={{ width: 22, height: 22 }} aria-label={t('refreshQuotas')} title={t('refreshQuotas')} onClick={() => { void refresh() }} disabled={refreshing || !account}>
              {refreshing ? <Spinner /> : <IconRefresh size={13} />}
            </button>
          </div>
          {!account ? (
            <div className="nw-empty nw-empty--compact">
              <span className="nw-empty__title">{t('noAccountTitle')}</span>
              <span>{t('poolEmptyHint')}</span>
            </div>
          ) : compactMetrics.length > 0 ? (
            <>
              {quotaStale
                ? (
                  <div className="nw-sidebar__cache-note nw-sidebar__cache-note--compact" role="status">
                    <Spinner />
                    <span>{t('showingCachedQuota')}</span>
                  </div>
                )
                : null}
              <button
                type="button"
                className={cx('nw-compact-quota', quotaStale && 'nw-quota-view--cached')}
                data-nw-cached={quotaStale ? 'true' : undefined}
                aria-label={`${t('openDashboardAria')}: ${account.name}, ${compactMetrics.map(metric => `${metric.label} ${formatPercent(metric.usedPercent)}`).join(', ')}`}
                title={`${account.name} — ${t('openDashboardAria')}`}
                onClick={openDashboard}
              >
                {compactMetrics.map(metric => (
                  <span className="nw-compact-row" key={metric.key}>
                    <span className="nw-compact-row__top">
                      <span className="nw-compact-row__label">{metric.label}</span>
                      <span className="nw-compact-row__pct nw-num">{formatPercent(metric.usedPercent)}</span>
                    </span>
                    <span
                      className="nw-bar nw-compact-row__bar" role="progressbar"
                      aria-valuemin={0} aria-valuemax={100} aria-valuenow={clampPercent(metric.usedPercent ?? 0)}
                      aria-label={metric.label}
                    >
                      <span className="nw-bar__fill" data-tone={metric.tone}
                        style={{ width: `${clampPercent(metric.usedPercent ?? 0)}%` }} />
                    </span>
                  </span>
                ))}
              </button>
            </>
          ) : (
            <div className="nw-empty"><span className="nw-empty__title">{t('quotaLoading')}</span></div>
          )}
          {account?.quotaError ? <div className="nw-small" style={{ color: 'var(--nw-bad)' }}>{t('quotaError')}: {account.quotaError}</div> : null}
        </div>
      </div>
    )
  }

  return (
    <div className="nw-root nw-sidebar-root" data-nw-scheme={scheme} data-nw-theme={state.config.theme}
      data-nw-bars={state.config.barberShopBars ? 'hatched' : undefined}>
      <div className="nw-sidebar">
        <div className="nw-sidebar__head">
          <span className="nw-brand">
            <span className="nw-brand__mark"><NeuralwattMark size={15} /></span>
            <span className="nw-brand__name">Neuralwatt</span>
          </span>
          {account ? (
            <span className="nw-sidebar__acct" title={`${account.name}${summary ? ' · ' + summary.primary.label + ' ' + formatPercent(summary.primary.usedPercent) : ''}`}>
              <span className={cx('nw-dot', summary?.health === 'exhausted' ? 'nw-dot--warn' : 'nw-dot--on')} />
              <span className="nw-truncate">{account.name}</span>
            </span>
          ) : null}
          <button type="button" className="nw-icon-btn" style={{ width: 24, height: 24 }} aria-label={t('refreshQuotas')} title={t('refreshQuotas')} onClick={() => { void refresh() }} disabled={refreshing || !account}>
            {refreshing ? <Spinner /> : <IconRefresh size={13} />}
          </button>
        </div>

        <div className="nw-sidebar__tabs">
          <TabBar<SidebarTab>
            ariaLabel="Neuralwatt sidebar views"
            value={tab}
            onChange={toggleTab}
            tabs={[
              { id: 'quota', label: t('tabQuota'), icon: <IconBars size={13} /> },
              { id: 'trend', label: t('tabTrend'), icon: <IconTrendUp size={13} /> },
            ]}
          />
        </div>

        <div className="nw-sidebar__body" role="tabpanel">
          {tab === 'quota' ? <QuotaTab account={account} summary={summary} stale={quotaStale} t={t} now={now} onOpenDashboard={openDashboard} /> : (
            <TrendTab
              range={range} onRange={setRange} report={trend} loading={trendLoading} error={trendError}
              stateUpdatedAt={state.updatedAt} t={t}
            />
          )}
        </div>

        {account ? (
          <div className="nw-sidebar__foot">
            <div className="nw-foot-row">
              <span className="nw-updated">
                {account.quotaFetchedAt ? t('updated', { time: formatClock(account.quotaFetchedAt, 'en') }) : '—'}
              </span>
              <span className="nw-foot-rate nw-num" title={t('decodeTokPerSecHint')}>{formatTokPerSec(decodeTokPerSec)}</span>
            </div>
            {state.accounts.length > 1 && enabled.length > 0
              ? <span className="nw-small nw-faint">{t('poolSummary', { enabled: enabled.length, total: state.accounts.length })}</span>
              : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function QuotaTab(props: {
  account: ReturnType<typeof pickBestAccount>
  summary: NonNullable<ReturnType<typeof pickBestAccount>>['quotaSummary'] | null
  stale: boolean
  t: TranslateFn
  now: number
  onOpenDashboard: () => void
}) {
  const { account, summary, stale, t, now } = props
  if (!account) {
    return (
      <div className="nw-empty">
        <span className="nw-empty__title">{t('noAccountTitle')}</span>
        <span>{t('poolEmptyHint')}</span>
      </div>
    )
  }
  return (
    <div aria-label={t('liveQuota')}>
      {summary && summary.metrics.length > 0
        ? (
          <>
            {stale
              ? (
                <div className="nw-sidebar__cache-note" role="status">
                  <Spinner />
                  <span>{t('showingCachedQuota')}</span>
                </div>
              )
              : null}
            <div className={cx('nw-quota-view', stale && 'nw-quota-view--cached')} data-nw-cached={stale ? 'true' : undefined}>
              <MetricRows
                metrics={summary.metrics} t={t} now={now}
                onOpenDashboard={() => { props.onOpenDashboard() }}
              />
            </div>
          </>
        )
        : <div className="nw-empty"><span className="nw-empty__title">{t('quotaLoading')}</span></div>}
      {account.quotaError ? <div className="nw-small" style={{ color: 'var(--nw-bad)', marginTop: 4 }}>{t('quotaError')}: {account.quotaError}</div> : null}
    </div>
  )
}

export function TrendTab(props: {
  range: TrendRange
  onRange: (range: TrendRange) => void
  report: AnalyticsReport | null
  loading: boolean
  error: string | null
  stateUpdatedAt: number
  t: TranslateFn
}) {
  const { report, loading, error, t, range, onRange } = props
  const buckets = report?.buckets ?? []
  const max = Math.max(1, ...buckets.map(bucket => bucket.totalTokens))
  const last = buckets.at(-1)
  const activeIndex = buckets.length - 1
  return (
    <div className="nw-trend-pane">
      {/* Breathing room between the Quota | Trend tabs and the 7/30-day control. */}
      <hr className="nw-sidebar__separator" />
      <div className="nw-row nw-row--between" style={{ marginBottom: 8 }}>
        <span className="nw-section__title">{t('tabTrend')}</span>
        <Segmented<TrendRange>
          ariaLabel={t('tabTrend')}
          value={range}
          onChange={onRange}
          options={[{ value: '7d', label: t('trendRange7') }, { value: '30d', label: t('trendRange30') }]}
        />
      </div>
      {error ? <div className="nw-small" style={{ color: 'var(--nw-bad)' }}>{error}</div> : null}
      {!report ? (
        <div className="nw-empty"><span className="nw-row"><Spinner /> {loading ? t('loading') : ''}</span></div>
      ) : report.totals.requests === 0 ? (
        <div className="nw-empty"><span className="nw-empty__title">{t('noUsage')}</span><span>{t('chartEmpty')}</span></div>
      ) : (
        <>
          <div className="nw-trend-stats">
            <div className="nw-stat">
              <div className="nw-stat__label">{t('tokens')}</div>
              <div className="nw-stat__value">{formatTokens(report.totals.totalTokens)}</div>
            </div>
            <div className="nw-stat">
              <div className="nw-stat__label">{t('requests')}</div>
              <div className="nw-stat__value">{report.totals.requests.toLocaleString('en-US')}</div>
            </div>
            <div className="nw-stat">
              <div className="nw-stat__label">{t('spend')}</div>
              <div className="nw-stat__value">{formatUsd(report.totals.costUsd)}</div>
            </div>
          </div>
          <div className="nw-spark" role="img" aria-label={`${t('tabTrend')} ${range}`}>
            {buckets.map((bucket, index) => (
              <div key={bucket.date} className="nw-spark__col" data-active={index === activeIndex ? 'true' : undefined}
                title={`${bucket.label}: ${formatTokens(bucket.totalTokens)} tokens · ${bucket.requests} requests · ${formatUsd(bucket.costUsd)}`}>
                <span className="nw-spark__bar" style={{ height: bucket.totalTokens <= 0 ? '2px' : `${Math.max(4, (bucket.totalTokens / max) * 100)}%` }} />
              </div>
            ))}
          </div>
          <div className="nw-spark__labels">
            <span>{buckets[0]?.label}</span>
            <span>{buckets.at(-1)?.label}</span>
          </div>
          <div className="nw-trend-note">
            <span>{t('today')} <b>{formatTokens(last?.totalTokens ?? 0)}</b></span>
            <span>{t('dailyAverage')} <b>{formatTokens(report.totals.totalTokens / Math.max(1, buckets.length))}</b></span>
          </div>
        </>
      )}
    </div>
  )
}
