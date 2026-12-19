import { useCallback, useRef, useState } from 'react'
import { PROVIDER_ID, type AccountView, type AppState } from '../shared/types.ts'
import { clampPercent, cx, formatClock, formatPercent, formatReset, TONE_LABEL } from '../shared/format.ts'
import { errorText, type NeuralwattClient } from './client.ts'
import { NeuralwattMark, IconRefresh, IconChevronRight } from './icons.tsx'
import { enabledAccounts, pickBestAccount, resolveSessionAccount, selectedProviderId, type TranslateFn } from './helpers.ts'
import { LevelBar, MetricRows, Popover, Spinner, useClient, useDirectorySelection, useNow, useScheme, type DirectoryStore } from './ui.tsx'

export interface ComposerUsageInjected {
  client: NeuralwattClient
  sessionId: string
  directory?: DirectoryStore
  t: TranslateFn
}

export function ComposerUsage(props: ComposerUsageInjected) {
  const { client, sessionId, directory, t } = props
  const snapshot = useClient(client)
  const scheme = useScheme(client)
  const selection = useDirectorySelection(directory)
  const now = useNow()
  const [open, setOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pinError, setPinError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const anchorRef = useRef<HTMLButtonElement | null>(null)
  const close = useCallback(() => setOpen(false), [])

  const state = snapshot.state
  if (!state) return null
  const config = state.config
  if (!config.enabled || config.usageDisplay === 'off') return null
  const providerId = selectedProviderId(selection?.pending ?? selection?.current)
  if (config.usageDisplay === 'auto' && providerId !== PROVIDER_ID) return null

  const enabled = enabledAccounts(state.accounts)
  const { account, pinned } = resolveSessionAccount(state, sessionId)
  const summary = account?.quotaSummary ?? null
  const primary = summary?.primary
  const pct = primary?.usedPercent ?? null
  const tone = primary?.tone ?? 'unknown'

  if (!account) {
    return (
      <div className="nw-root" data-nw-scheme={scheme} data-nw-theme={config.theme}>
        <button
          ref={anchorRef} type="button" className="nw-pill" data-tone="unknown" aria-haspopup="dialog" aria-expanded={open}
          onClick={() => setOpen(value => !value)}
          aria-label={t('pillSetup')}
        >
          <span className="nw-pill__mark"><NeuralwattMark size={14} /></span>
          <span className="nw-pill__label">{t('pillSetup')}</span>
        </button>
        {open ? (
          <Popover anchor={anchorRef.current} onClose={close} label={t('quotaTitle')} scheme={scheme} theme={config.theme}>
            <div className="nw-pop__head">
              <span className="nw-brand__mark"><NeuralwattMark size={15} /></span>
              <span className="nw-pop__title">{t('quotaTitle')}</span>
            </div>
            <p className="nw-muted nw-small" style={{ margin: 0 }}>{t('poolEmptyHint')}</p>
          </Popover>
        ) : null}
      </div>
    )
  }

  const pin = async (accountId: string | null) => {
    const key = accountId ?? '__auto__'
    setBusyId(key)
    setPinError(null)
    try {
      await client.account({ action: 'session-pin', sessionId, accountId })
    } catch (error) {
      setPinError(t('switchFailed', { error: errorText(error) }))
    } finally {
      setBusyId(null)
    }
  }

  const refresh = async () => {
    setRefreshing(true)
    try { await client.refreshQuota() } catch (error) { setPinError(errorText(error)) } finally { setRefreshing(false) }
  }

  const aria = t('pillAria', { percent: pct === null ? t('noQuota') : formatPercent(pct) })
  return (
    <div className="nw-root" data-nw-scheme={scheme} data-nw-theme={config.theme}>
      <button
        ref={anchorRef} type="button" className="nw-pill" data-tone={tone} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => { setPinError(null); setOpen(value => !value) }} aria-label={aria} title={aria}
      >
        <span className="nw-pill__mark"><NeuralwattMark size={14} /></span>
        <span className="nw-pill__label">{account.name}</span>
        <span className="nw-pill__track" aria-hidden="true"><span className="nw-pill__fill" style={{ width: `${pct === null ? 0 : clampPercent(pct)}%` }} /></span>
        <span className="nw-pill__pct">{pct === null ? '—' : formatPercent(pct)}</span>
      </button>
      {open ? (
        <Popover anchor={anchorRef.current} onClose={close} label={t('quotaTitle')} scheme={scheme} theme={config.theme}>
          <div className="nw-pop__head">
            <span className="nw-brand__mark"><NeuralwattMark size={15} /></span>
            <div className="nw-grow nw-col" style={{ gap: 0 }}>
              <span className="nw-pop__title">{t('quotaTitle')}</span>
              <span className="nw-small nw-muted">{account.name} · {formatPercent(pct)} · {TONE_LABEL[tone]}</span>
            </div>
            <button type="button" className="nw-icon-btn" aria-label={t('refreshQuota')} title={t('refreshQuota')} onClick={() => { void refresh() }} disabled={refreshing}>
              {refreshing ? <Spinner /> : <IconRefresh size={15} />}
            </button>
          </div>

          {account.quotaError ? <div className="nw-alert nw-alert--error" role="alert">{t('quotaError')}: {account.quotaError}</div> : null}
          {summary && summary.metrics.length > 0
            ? <MetricRows metrics={summary.metrics} t={t} now={now} />
            : <p className="nw-muted nw-small" style={{ margin: '4px 0 8px' }}>{t('noQuota')}</p>}
          {account.quotaFetchedAt ? <div className="nw-small nw-faint">{t('updated', { time: formatClock(account.quotaFetchedAt, 'en') })}{summary?.primary.resetsAt ? ` · ${formatReset(summary.primary.resetsAt, now)}` : ''}</div> : null}

          <div className="nw-pop__section">
            <div className="nw-row nw-row--between" style={{ marginBottom: 6 }}>
              <span className="nw-kicker">{t('sessionAccount')}</span>
              {pinned ? <span className="nw-badge nw-badge--accent">{t('pinnedBadge')}</span> : null}
            </div>
            <div className="nw-col" role="group" aria-label={t('sessionAccount')} style={{ gap: 2 }}>
              <button type="button" className="nw-account-option" aria-pressed={!pinned} disabled={busyId !== null} onClick={() => { void pin(null) }}>
                <span className="nw-radio" aria-hidden="true" />
                <span className="nw-grow nw-col" style={{ gap: 0 }}>
                  <span style={{ fontWeight: 600 }}>{t('pinAuto')}{pickBestAccount(enabled) ? ` — ${pickBestAccount(enabled)!.name}` : ''}</span>
                  <span className="nw-small nw-faint">{t('pinAutoHint')}</span>
                </span>
                {busyId === '__auto__' ? <Spinner /> : null}
              </button>
              {enabled.map((item: AccountView) => {
                const selected = pinned && account.id === item.id
                const itemPct = item.quotaSummary?.primary.usedPercent ?? null
                return (
                  <button key={item.id} type="button" className="nw-account-option" aria-pressed={selected} disabled={busyId !== null} onClick={() => { void pin(item.id) }}>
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

          <div className="nw-pop__foot">
            <span className="nw-small nw-faint">{t('liveQuota')}</span>
            <button type="button" className="nw-link" onClick={() => { close(); client.openPage() }}>
              {t('usageDashboard')}<IconChevronRight size={13} />
            </button>
          </div>
        </Popover>
      ) : null}
    </div>
  )
}
