import { useEffect, useState } from 'react'
import type { AnalyticsRange, AnalyticsReport } from '../shared/types.ts'
import { cx, formatClock, formatPercent, formatTokPerSec, formatTokens, formatUsd } from '../shared/format.ts'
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

export function SidebarCard(props: SidebarCardInjected & { wide?: boolean; initialTab?: SidebarTab; initialTrend?: AnalyticsReport }) {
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

  const refresh = async () => {
    setRefreshing(true)
    try { await client.refreshQuota() } finally { setRefreshing(false) }
  }

  const toggleTab = (next: SidebarTab) => setTab(next)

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
          {tab === 'quota' ? <QuotaTab account={account} summary={summary} stale={quotaStale} t={t} now={now} onOpenDashboard={() => { client.openPage() }} /> : (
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
