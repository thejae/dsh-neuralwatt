import { useCallback, useRef, useState } from 'react'
import { PROVIDER_ID } from '../shared/types.ts'
import { clampPercent, formatPercent } from '../shared/format.ts'
import { errorText, type NeuralwattClient } from './client.ts'
import { NeuralwattMark } from './icons.tsx'
import { resolveSessionAccount, selectedProviderId, type TranslateFn } from './helpers.ts'
import { QuotaPopoverBody } from './QuotaPopover.tsx'
import { Popover, useClient, useDirectorySelection, useNow, useScheme, type DirectoryStore } from './ui.tsx'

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

  const { account, pinned } = resolveSessionAccount(state, sessionId)
  const summary = account?.quotaSummary ?? null
  const primary = summary?.primary
  const pct = primary?.usedPercent ?? null
  const tone = primary?.tone ?? 'unknown'

  if (!account) {
    return (
      <div className="nw-root" data-nw-scheme={scheme} data-nw-theme={config.theme}
        data-nw-bars={config.barberShopBars ? 'hatched' : undefined}>
        <button
          ref={anchorRef} type="button" className="nw-pill" data-tone="unknown" aria-haspopup="dialog" aria-expanded={open}
          onClick={() => setOpen(value => !value)}
          aria-label={t('pillSetup')}
        >
          <span className="nw-pill__mark"><NeuralwattMark size={14} /></span>
          <span className="nw-pill__label">{t('pillSetup')}</span>
        </button>
        {open ? (
          <Popover anchor={anchorRef.current} onClose={close} label={t('quotaTitle')} scheme={scheme} theme={config.theme}
            barberShopBars={config.barberShopBars}>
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
    <div className="nw-root" data-nw-scheme={scheme} data-nw-theme={config.theme}
      data-nw-bars={config.barberShopBars ? 'hatched' : undefined}>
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
        <Popover anchor={anchorRef.current} onClose={close} label={t('quotaTitle')} scheme={scheme} theme={config.theme}
          barberShopBars={config.barberShopBars}>
          <QuotaPopoverBody
            account={account}
            accounts={state.accounts}
            pinned={pinned}
            busyId={busyId}
            pinError={pinError}
            refreshing={refreshing}
            t={t}
            now={now}
            decodeTokensPerSecond={state.analytics.totals.medianDecodeTokensPerSecond}
            onPin={(accountId) => { void pin(accountId) }}
            onRefresh={() => { void refresh() }}
            onOpenDashboard={() => { close(); client.openPage() }}
          />
        </Popover>
      ) : null}
    </div>
  )
}
