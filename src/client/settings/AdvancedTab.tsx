import { useEffect, useRef, useState } from 'react'
import {
  DEFAULT_CONFIG, NUMERIC_LIMITS, type NeuralwattConfig, type RetryMode, type Transport,
} from '../../shared/types.ts'
import { validateSettingsPatch } from '../../shared/settings.ts'
import { errorText } from '../client.ts'
import { Alert, Segmented, Spinner } from '../ui.tsx'
import type { SettingsTabProps } from './types.ts'

interface FormState {
  baseURL: string
  transport: Transport
  proxyURL: string
  refreshMinutes: string
  streamIdleTimeoutMs: string
  requestPreparationTimeoutMs: string
  requestTimeoutMs: string
  retryMode: RetryMode
  maxRetries: string
  maxRetryDelayMs: string
}

function toForm(config: NeuralwattConfig): FormState {
  return {
    baseURL: config.baseURL, transport: config.transport, proxyURL: config.proxyURL,
    refreshMinutes: String(config.refreshMinutes), streamIdleTimeoutMs: String(config.streamIdleTimeoutMs),
    requestPreparationTimeoutMs: String(config.requestPreparationTimeoutMs), requestTimeoutMs: String(config.requestTimeoutMs),
    retryMode: config.retryMode, maxRetries: String(config.maxRetries), maxRetryDelayMs: String(config.maxRetryDelayMs),
  }
}

const DEFAULTS: FormState = toForm(DEFAULT_CONFIG)

function toPatch(form: FormState): Record<string, unknown> {
  return {
    baseURL: form.baseURL.trim(), transport: form.transport, proxyURL: form.proxyURL.trim(),
    refreshMinutes: form.refreshMinutes.trim() === '' ? NaN : Number(form.refreshMinutes),
    streamIdleTimeoutMs: form.streamIdleTimeoutMs.trim() === '' ? NaN : Number(form.streamIdleTimeoutMs),
    requestPreparationTimeoutMs: form.requestPreparationTimeoutMs.trim() === '' ? NaN : Number(form.requestPreparationTimeoutMs),
    requestTimeoutMs: form.requestTimeoutMs.trim() === '' ? NaN : Number(form.requestTimeoutMs),
    retryMode: form.retryMode,
    maxRetries: form.maxRetries.trim() === '' ? NaN : Number(form.maxRetries),
    maxRetryDelayMs: form.maxRetryDelayMs.trim() === '' ? NaN : Number(form.maxRetryDelayMs),
  }
}

export function AdvancedTab({ client, t, state, writable }: SettingsTabProps) {
  const baseline = toForm(state.config)
  const baselineKey = JSON.stringify(baseline)
  const [draft, setDraft] = useState<FormState>(baseline)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const seenBaseline = useRef(baselineKey)
  const draftKey = JSON.stringify(draft)
  const dirty = draftKey !== baselineKey

  useEffect(() => {
    if (baselineKey === seenBaseline.current) return
    seenBaseline.current = baselineKey
    // A save or external edit landed: adopt the new saved values unless the user is mid-edit.
    if (!saving) { setDraft(baseline) }
  }, [baselineKey, saving])

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setDraft(previous => ({ ...previous, [key]: value }))
    setNotice(null)
  }

  let validationError: string | null = null
  let patch: ReturnType<typeof validateSettingsPatch> | null = null
  if (dirty) {
    try { patch = validateSettingsPatch(toPatch(draft)) } catch (caught) { validationError = errorText(caught) }
  }

  const save = async () => {
    if (!patch) return
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      await client.saveSettings(patch)
      setDraft(toForm({ ...state.config, ...patch }))
      setNotice(t('savedNotice'))
    } catch (caught) {
      setError(errorText(caught))
    } finally {
      setSaving(false)
    }
  }

  const numeric = (key: keyof typeof NUMERIC_LIMITS, labelKey: string, hintKey: string, disabled = false) => {
    const limit = NUMERIC_LIMITS[key]
    return (
      <label className="nw-field">
        <span className="nw-field__label">{t(labelKey)}</span>
        <input
          className="nw-input nw-num" type="number" inputMode="numeric" min={limit.min} max={limit.max} step={limit.step}
          value={draft[key]} disabled={!writable || saving || disabled} aria-label={t(labelKey)}
          onChange={event => set(key, event.target.value)}
        />
        <span className="nw-field__hint">{t(hintKey)} · {limit.min.toLocaleString('en-US')}–{limit.max.toLocaleString('en-US')}</span>
      </label>
    )
  }

  const locked = !writable || saving

  return (
    <div className="nw-advanced">
      {error ? <Alert tone="error">{error}</Alert> : null}

      <section className="nw-card nw-advanced__card" aria-labelledby="nw-adv-connection">
        <h3 className="nw-advanced__title" id="nw-adv-connection">{t('connectionSection')}</h3>
        <div className="nw-advanced__grid">
          <label className="nw-field" style={{ gridColumn: '1 / -1' }}>
            <span className="nw-field__label">{t('gatewayUrl')}</span>
            <input className="nw-input nw-input--mono" type="url" value={draft.baseURL} spellCheck={false} disabled={locked}
              aria-label={t('gatewayUrl')} onChange={event => set('baseURL', event.target.value)} placeholder="https://api.neuralwatt.com/v1" />
            <span className="nw-field__hint">{t('gatewayHint')}</span>
          </label>
          <div className="nw-field">
            <span className="nw-field__label">{t('transportLabel')}</span>
            <Segmented<Transport>
              ariaLabel={t('transportLabel')} value={draft.transport} disabled={locked}
              onChange={next => set('transport', next)}
              options={[{ value: 'websocket', label: t('transportWebsocket') }, { value: 'http', label: t('transportHttp') }]}
            />
            <span className="nw-field__hint">{t('transportHint')}</span>
          </div>
          <label className="nw-field">
            <span className="nw-field__label">{t('proxyLabel')}</span>
            <input className="nw-input nw-input--mono" type="text" value={draft.proxyURL} spellCheck={false} disabled={locked}
              aria-label={t('proxyLabel')} placeholder={t('proxyPlaceholder')} onChange={event => set('proxyURL', event.target.value)} />
            <span className="nw-field__hint">{t('proxyHint')}</span>
          </label>
        </div>
      </section>

      <section className="nw-card nw-advanced__card" aria-labelledby="nw-adv-cache">
        <h3 className="nw-advanced__title" id="nw-adv-cache">{t('cacheSection')}</h3>
        <div className="nw-advanced__grid">
          {numeric('refreshMinutes', 'refreshMinutes', 'refreshMinutesHint')}
          {numeric('streamIdleTimeoutMs', 'streamIdleTimeout', 'streamIdleHint')}
          {numeric('requestPreparationTimeoutMs', 'requestPrepTimeout', 'requestPrepHint')}
          {numeric('requestTimeoutMs', 'requestTimeout', 'requestTimeoutHint')}
        </div>
      </section>

      <section className="nw-card nw-advanced__card" aria-labelledby="nw-adv-retry">
        <h3 className="nw-advanced__title" id="nw-adv-retry">{t('retrySection')}</h3>
        <div className="nw-field">
          <span className="nw-field__label">{t('retryMode')}</span>
          <Segmented<RetryMode>
            ariaLabel={t('retryMode')} value={draft.retryMode} disabled={locked}
            onChange={next => set('retryMode', next)}
            options={[{ value: 'normal', label: t('retryNormal') }, { value: 'always', label: t('retryAlways') }]}
          />
          <span className="nw-field__hint">{draft.retryMode === 'always' ? t('retryAlwaysHint') : t('retryNormalHint')}</span>
        </div>
        <div className="nw-advanced__grid">
          {numeric('maxRetries', 'maxRetries', 'maxRetriesHint', draft.retryMode === 'always')}
          {numeric('maxRetryDelayMs', 'maxRetryDelay', 'maxRetryDelayHint')}
        </div>
      </section>

      <div className="nw-save-bar">
        <div className="nw-small" role="status" style={{ minWidth: 0 }}>
          {!writable ? <span className="nw-muted">{t('readOnly')}</span>
            : validationError ? <span style={{ color: 'var(--nw-bad)' }}>{t('invalidSettings', { error: validationError })}</span>
              : dirty ? <span className="nw-muted">{t('unsavedChanges')}</span>
                : notice ? <span style={{ color: 'var(--nw-good)' }}>{notice}</span>
                  : <span className="nw-faint">{t('noChanges')}</span>}
        </div>
        <div className="nw-row" style={{ flex: 'none' }}>
          <button type="button" className="nw-btn nw-btn--ghost nw-btn--sm" disabled={!writable || saving || !dirty}
            onClick={() => { setDraft(DEFAULTS); setNotice(null); setError(null) }}>{t('resetDefaults')}</button>
          <button type="button" className="nw-btn nw-btn--sm" disabled={!writable || saving || !dirty}
            onClick={() => { setDraft(baseline); setNotice(null); setError(null) }}>{t('discard')}</button>
          <button type="button" className="nw-btn nw-btn--primary nw-btn--sm" disabled={!writable || saving || !dirty || validationError !== null}
            onClick={() => { void save() }}>{saving ? <Spinner /> : null}{saving ? t('saving') : t('saveChanges')}</button>
        </div>
      </div>
    </div>
  )
}
