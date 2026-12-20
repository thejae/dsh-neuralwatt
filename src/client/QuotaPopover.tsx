import type { AccountView } from '../shared/types.ts'
import { formatClock, formatPercent, formatTokPerSec, TONE_LABEL } from '../shared/format.ts'
import { NeuralwattMark, IconRefresh } from './icons.tsx'
import { enabledAccounts, pickBestAccount, shouldShowAccountSwitcher, type TranslateFn } from './helpers.ts'
import { LevelBar, MetricRows, Spinner } from './ui.tsx'

export interface QuotaPopoverBodyProps {
  account: AccountView
  /** Every saved account, including disabled ones; decides whether switching is offered. */
  accounts: readonly AccountView[]
  pinned: boolean
  busyId: string | null
  pinError: string | null
  refreshing: boolean
  t: TranslateFn
  now: number
  /** Average output-token rate across the current analytics window; null when untimed. */
  avgTokensPerSecond: number | null
  onPin: (accountId: string | null) => void
  onRefresh: () => void
  onOpenDashboard: () => void
}

/**
 * Content of the composer quota popover: account summary, quota fill bars,
 * an optional per-chat account switcher (only with more than one saved
 * account) and a footer with the last-updated time and average tok/s. The
 * Credits row opens the usage dashboard, matching the sidebar card.
 */
export function QuotaPopoverBody(props: QuotaPopoverBodyProps) {
  const { account, accounts, pinned, busyId, pinError, refreshing, t, now } = props
  const enabled = enabledAccounts(accounts)
  const showSwitcher = shouldShowAccountSwitcher(accounts)
  const summary = account.quotaSummary
  const primary = summary?.primary
  const pct = primary?.usedPercent ?? null
  const tone = primary?.tone ?? 'unknown'
  const best = pickBestAccount(enabled)
  return (
    <>
      <div className="nw-pop__head">
        <span className="nw-brand__mark"><NeuralwattMark size={15} /></span>
        <div className="nw-grow nw-col" style={{ gap: 0 }}>
          <span className="nw-pop__title">{t('quotaTitle')}</span>
          <span className="nw-small nw-muted">{account.name} · {formatPercent(pct)} · {TONE_LABEL[tone]}</span>
        </div>
        <button type="button" className="nw-icon-btn" aria-label={t('refreshQuota')} title={t('refreshQuota')} onClick={props.onRefresh} disabled={refreshing}>
          {refreshing ? <Spinner /> : <IconRefresh size={15} />}
        </button>
      </div>

      {account.quotaError ? <div className="nw-alert nw-alert--error" role="alert">{t('quotaError')}: {account.quotaError}</div> : null}
      {summary && summary.metrics.length > 0
        ? (
          <MetricRows
            metrics={summary.metrics} t={t} now={now}
            clickableKeys={['credits']} onMetricClick={() => { props.onOpenDashboard() }}
          />
        )
        : <p className="nw-muted nw-small" style={{ margin: '4px 0 8px' }}>{t('noQuota')}</p>}

      {showSwitcher ? (
        <div className="nw-pop__section">
          <div className="nw-row nw-row--between" style={{ marginBottom: 6 }}>
            <span className="nw-kicker">{t('sessionAccount')}</span>
            {pinned ? <span className="nw-badge nw-badge--accent">{t('pinnedBadge')}</span> : null}
          </div>
          <div className="nw-col" role="group" aria-label={t('sessionAccount')} style={{ gap: 2 }}>
            <button type="button" className="nw-account-option" aria-pressed={!pinned} disabled={busyId !== null} onClick={() => props.onPin(null)}>
              <span className="nw-radio" aria-hidden="true" />
              <span className="nw-grow nw-col" style={{ gap: 0 }}>
                <span style={{ fontWeight: 600 }}>{t('pinAuto')}{best ? ` — ${best.name}` : ''}</span>
                <span className="nw-small nw-faint">{t('pinAutoHint')}</span>
              </span>
              {busyId === '__auto__' ? <Spinner /> : null}
            </button>
            {enabled.map((item: AccountView) => {
              const selected = pinned && account.id === item.id
              const itemPct = item.quotaSummary?.primary.usedPercent ?? null
              return (
                <button key={item.id} type="button" className="nw-account-option" aria-pressed={selected} disabled={busyId !== null} onClick={() => props.onPin(item.id)}>
                  <span className="nw-radio" aria-hidden="true" />
                  <span className="nw-grow nw-col" style={{ gap: 0 }}>
                    <span style={{ fontWeight: 600 }}>{item.name}</span>
                    <span className="nw-small nw-faint">
                      {item.quotaSummary ? `${item.quotaSummary.primary.label} ${formatPercent(itemPct)}` : t('quotaLoading')}
                      {!item.configured ? ' · ' + t('keyLabel') + ' ?' : ''}
                    </span>
                  </span>
                  {busyId === item.id ? <Spinner /> : item.quotaSummary ? (
                    <span style={{ width: 42 }}><LevelBar value={itemPct} tone={item.quotaSummary.primary.tone} /></span>
                  ) : null}
                </button>
              )
            })}
          </div>
          {pinError ? <div className="nw-alert nw-alert--error" role="alert" style={{ marginTop: 8 }}>{pinError}</div> : null}
          <p className="nw-small nw-faint" style={{ margin: '8px 2px 0' }}>{t('perChatHint')}</p>
        </div>
      ) : null}

      <div className="nw-pop__foot">
        <span className="nw-updated">
          {account.quotaFetchedAt ? t('updated', { time: formatClock(account.quotaFetchedAt, 'en') }) : t('liveQuota')}
        </span>
        <span className="nw-foot-rate" title={t('tokPerSecHint')}>
          {t('avgShort')} <b className="nw-num">{formatTokPerSec(props.avgTokensPerSecond)}</b>
        </span>
      </div>
    </>
  )
}
