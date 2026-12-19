import { useState, type FormEvent } from 'react'
import type { AccountView } from '../../shared/types.ts'
import { formatClock, formatPercent, formatReset, formatTokens } from '../../shared/format.ts'
import { errorText } from '../client.ts'
import { IconKey, IconPlus, IconRefresh, IconTrash } from '../icons.tsx'
import { Alert, LevelBar, Spinner, Toggle, useNow } from '../ui.tsx'
import type { SettingsTabProps } from './types.ts'

export function OverviewTab({ client, t, state, writable }: SettingsTabProps) {
  const now = useNow()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(state.accounts.length === 0)
  const [name, setName] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const run = async (key: string, operation: () => Promise<unknown>) => {
    setBusy(key)
    setError(null)
    try { await operation() } catch (caught) { setError(errorText(caught)) } finally { setBusy(null) }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setFormError(null)
    if (name.trim().length === 0) { setFormError(t('accountName') + ' — required'); return }
    if (apiKey.trim().length === 0) { setFormError(t('apiKey') + ' — required'); return }
    setAdding(true)
    try {
      await client.account({ action: 'add', name: name.trim(), apiKey: apiKey.trim() })
      setName('')
      setApiKey('')
      setShowForm(false)
    } catch (caught) {
      setFormError(errorText(caught))
    } finally {
      setAdding(false)
    }
  }

  const remove = async (account: AccountView) => {
    if (confirmId !== account.id) { setConfirmId(account.id); return }
    setConfirmId(null)
    await run(`remove:${account.id}`, () => client.account({ action: 'remove', id: account.id }))
  }

  return (
    <div className="nw-section">
      <div className="nw-section__head">
        <h3 className="nw-section__title">{t('providerSection')}</h3>
        <span className="nw-row nw-small nw-muted">
          <span className={state.config.enabled ? 'nw-dot nw-dot--on' : 'nw-dot'} />
          {state.config.enabled ? t('statusOn') : t('statusOff')}
        </span>
      </div>
      <div className="nw-card nw-switch-row">
        <div className="nw-switch-row__text">
          <span className="nw-switch-row__title">{t('enableTitle')}</span>
          <span className="nw-switch-row__hint">{t('enableHint')}</span>
        </div>
        <Toggle
          checked={state.config.enabled} label={t('enableTitle')} disabled={!writable || busy !== null}
          onChange={(next) => { void run('enabled', () => client.saveSettings({ enabled: next })) }}
        />
      </div>
      {state.routeError ? (
        <Alert tone="warn">
          <div>
            <strong>{t('routeErrorTitle')}.</strong> {state.routeError}
          </div>
        </Alert>
      ) : null}
      {state.migrationNote ? <Alert tone="info">{state.migrationNote}</Alert> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="nw-section" style={{ marginTop: 6 }}>
        <div className="nw-section__head">
          <div>
            <h3 className="nw-section__title">{t('poolSection')}</h3>
            <p className="nw-section__desc" style={{ maxWidth: 620, marginTop: 3 }}>{t('poolHint')}</p>
          </div>
          <div className="nw-row" style={{ flex: 'none' }}>
            <button type="button" className="nw-btn nw-btn--sm" disabled={busy !== null || state.accounts.length === 0} onClick={() => { void run('quota', () => client.refreshQuota()) }}>
              {busy === 'quota' ? <Spinner /> : <IconRefresh size={14} />}{t('refreshQuotas')}
            </button>
            <button type="button" className="nw-btn nw-btn--sm nw-btn--primary" disabled={!writable || busy !== null} onClick={() => setShowForm(value => !value)} aria-expanded={showForm}>
              <IconPlus size={14} />{t('addAccount')}
            </button>
          </div>
        </div>

        {state.accounts.length === 0 ? (
          <div className="nw-card">
            <div className="nw-empty" style={{ padding: '22px 16px', alignItems: 'center', textAlign: 'center' }}>
              <span className="nw-empty__title">{t('noAccounts')}</span>
              <span>{t('noAccountsHint')}</span>
            </div>
          </div>
        ) : null}

        {state.accounts.map(account => (
          <AccountCard
            key={account.id} account={account} t={t} now={now} writable={writable} busy={busy}
            confirm={confirmId === account.id} onConfirmExpire={() => setConfirmId(value => value === account.id ? null : value)}
            onToggle={(next) => { void run(`toggle:${account.id}`, () => client.account({ action: 'update', id: account.id, enabled: next })) }}
            onRemove={() => { void remove(account) }}
          />
        ))}

        {showForm || state.accounts.length === 0 ? (
          <form className="nw-add-form" onSubmit={submit}>
            <div className="nw-row nw-row--between">
              <span className="nw-section__title">{t('addAccount')}</span>
              {state.accounts.length > 0 ? (
                <button type="button" className="nw-icon-btn" aria-label={t('cancel')} title={t('close')} onClick={() => { setShowForm(false); setFormError(null) }}>✕</button>
              ) : null}
            </div>
            <div className="nw-add-form__row">
              <label className="nw-field">
                <span className="nw-field__label">{t('accountName')}</span>
                <input className="nw-input" value={name} placeholder={t('accountNamePlaceholder')} maxLength={60} autoComplete="off"
                  disabled={adding || !writable} onChange={event => setName(event.target.value)} />
              </label>
              <label className="nw-field">
                <span className="nw-field__label">{t('apiKey')}</span>
                <input className="nw-input nw-input--mono" value={apiKey} placeholder={t('apiKeyPlaceholder')} type="password"
                  autoComplete="off" spellCheck={false} disabled={adding || !writable} onChange={event => setApiKey(event.target.value)} />
              </label>
              <button type="submit" className="nw-btn nw-btn--primary" disabled={adding || !writable}>
                {adding ? <Spinner /> : <IconPlus size={14} />}{adding ? t('adding') : t('addAccountSubmit')}
              </button>
            </div>
            {formError ? <div className="nw-field__error" role="alert">{formError}</div> : null}
            <p className="nw-field__hint" style={{ margin: 0 }}>{t('addAccountHint')}</p>
          </form>
        ) : null}
      </div>
    </div>
  )
}

function AccountCard(props: {
  account: AccountView
  t: (key: string, params?: Record<string, string | number>) => string
  now: number
  writable: boolean
  busy: string | null
  confirm: boolean
  onConfirmExpire: () => void
  onToggle: (next: boolean) => void
  onRemove: () => void
}) {
  const { account, t, now, writable, busy, confirm } = props
  const summary = account.quotaSummary
  const metrics = summary?.metrics ?? []
  const removing = busy === `remove:${account.id}`
  const toggling = busy === `toggle:${account.id}`
  return (
    <article className="nw-card nw-account" aria-label={account.name}>
      <div className="nw-account__head">
        <div className="nw-grow">
          <div className="nw-row" style={{ gap: 8 }}>
            <span className="nw-account__name nw-truncate">{account.name}</span>
            {account.enabled ? <span className="nw-badge nw-badge--good">{t('enabled')}</span> : <span className="nw-badge">{t('disabled')}</span>}
          </div>
          <div className="nw-account__meta">
            {account.masked ? (
              <span className="nw-badge"><IconKey size={11} />{account.masked}</span>
            ) : account.configured ? (
              <span className="nw-badge"><IconKey size={11} />{t('keyEnvLabel')}</span>
            ) : (
              <span className="nw-badge nw-badge--warn"><IconKey size={11} />{t('keyLabel')} ?</span>
            )}
            {account.lastUsedAt ? <span className="nw-small nw-faint">{t('lastRequest', { time: formatClock(account.lastUsedAt, 'en') })}</span> : null}
            {account.quotaFetchedAt ? (
              <span className="nw-small nw-faint">{t('updated', { time: formatClock(account.quotaFetchedAt, 'en') })}
                {summary?.primary.resetsAt ? ` · ${formatReset(summary.primary.resetsAt, now)}` : ''}</span>
            ) : null}
          </div>
        </div>
        <div className="nw-account__actions">
          {toggling ? <Spinner /> : null}
          <Toggle checked={account.enabled} label={`${t('enabled')}: ${account.name}`} disabled={!writable || busy !== null} onChange={props.onToggle} />
          <button type="button" className={confirm ? 'nw-btn nw-btn--sm nw-btn--danger' : 'nw-icon-btn'} disabled={!writable || busy !== null}
            aria-label={confirm ? t('confirmRemove') : `${t('remove')} ${account.name}`} title={confirm ? t('confirmRemove') : t('remove')}
            onClick={props.onRemove} onBlur={props.onConfirmExpire}>
            {confirm ? <>{removing ? <Spinner /> : <IconTrash size={14} />}{t('confirmRemove')}</> : (removing ? <Spinner /> : <IconTrash size={15} />)}
          </button>
        </div>
      </div>

      {account.quotaError ? <Alert tone={account.quota ? 'warn' : 'error'}>{t('quotaError')}: {account.quotaError}</Alert> : null}
      {metrics.length > 0 ? (
        <div className="nw-account__metrics">
          {metrics.map(metric => (
            <div className="nw-quota-row" key={metric.key} style={{ marginBottom: 0 }}>
              <div className="nw-quota-row__top">
                <span className="nw-quota-row__label">{metric.label}</span>
                <span className="nw-quota-row__pct nw-num">{formatPercent(metric.usedPercent)}</span>
              </div>
              <LevelBar value={metric.usedPercent} tone={metric.tone} label={metric.label} />
              <div className="nw-quota-row__meta"><span>{metric.detail}</span></div>
              {metric.resetsAt ? <div className="nw-small nw-faint">{formatReset(metric.resetsAt, now)}</div> : null}
            </div>
          ))}
        </div>
      ) : (
        <div className="nw-small nw-faint">{account.enabled ? t('quotaLoading') : t('disabled')}</div>
      )}
      {account.quota?.usage?.lifetime ? (
        <div className="nw-small nw-faint">
          {t('tokens')}: {formatTokens(account.quota.usage.lifetime.tokens)} · {t('requests')}: {account.quota.usage.lifetime.requests.toLocaleString('en-US')}
        </div>
      ) : null}
    </article>
  )
}
