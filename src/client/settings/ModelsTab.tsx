import { useMemo, useState } from 'react'
import type { ModelInfo } from '../../shared/types.ts'
import { formatClock, formatTokens } from '../../shared/format.ts'
import { errorText } from '../client.ts'
import { IconCheck, IconClose, IconRefresh, IconSearch } from '../icons.tsx'
import { Alert, Spinner, Toggle } from '../ui.tsx'
import { tierLabel } from '../helpers.ts'
import type { SettingsTabProps } from './types.ts'

const CAPABILITY_LABELS: Record<string, string> = {
  tools: 'Tools', native_tools: 'Native tools', vision: 'Vision', audio_input: 'Audio input', reasoning: 'Reasoning',
  reasoning_effort: 'Reasoning effort', json_mode: 'JSON mode', streaming: 'Streaming', system_role: 'System role',
  developer_role: 'Developer role', flex: 'Flex tier', hosted_tools: 'Hosted tools',
}

function price(value: number | null | undefined, tbd: boolean): string {
  if (tbd || value === null || value === undefined) return 'TBD'
  const rounded = value >= 1 ? value.toFixed(2) : value >= 0.1 ? value.toFixed(2) : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
  return `$${rounded}`
}

function capital(value: string): string {
  return value.length > 0 ? value[0]!.toUpperCase() + value.slice(1) : value
}

export function ModelsTab({ client, t, state, writable }: SettingsTabProps) {
  const models = state.catalog.models
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return models
    return models.filter(model => model.name.toLowerCase().includes(needle) || model.id.toLowerCase().includes(needle)
      || (model.description ?? '').toLowerCase().includes(needle) || (model.providerName ?? '').toLowerCase().includes(needle))
  }, [models, query])

  const enabled = (id: string) => state.config.modelVisibility[id] !== false
  const selected = models.find(model => model.id === selectedId) ?? models.find(model => enabled(model.id)) ?? models[0]

  const refresh = async () => {
    setBusy('refresh')
    setError(null)
    setNotice(null)
    try {
      await client.models({ action: 'refresh' })
      setNotice(t('savedNotice'))
    } catch (caught) {
      setError(errorText(caught))
    } finally { setBusy(null) }
  }

  const toggleAuto = async (next: boolean) => {
    setBusy('auto')
    setError(null)
    setNotice(null)
    try { await client.models({ action: 'set-auto-enable', enabled: next }) } catch (caught) { setError(errorText(caught)) } finally { setBusy(null) }
  }

  const toggleModel = async (model: ModelInfo, next: boolean) => {
    setBusy(model.id)
    setError(null)
    setNotice(null)
    try { await client.models({ action: 'set-enabled', id: model.id, enabled: next }) } catch (caught) { setError(errorText(caught)) } finally { setBusy(null) }
  }

  const allOn = models.length > 0 && models.every(model => enabled(model.id))
  const allOff = models.length > 0 && models.every(model => !enabled(model.id))
  const bulk = async (next: boolean) => {
    if (models.length === 0) return
    setBusy(next ? 'bulk:on' : 'bulk:off')
    setError(null)
    setNotice(null)
    try {
      await client.models({ action: 'set-enabled-many', ids: models.map(model => model.id), enabled: next })
    } catch (caught) {
      setError(errorText(caught))
    } finally {
      setBusy(null)
    }
  }

  const refreshButton = (
    <button type="button" className="nw-btn nw-btn--sm" onClick={() => { void refresh() }} disabled={busy !== null || !state.config.enabled}>
      {busy === 'refresh' ? <Spinner /> : <IconRefresh size={14} />}{busy === 'refresh' ? t('refreshing') : t('refreshModels')}
    </button>
  )

  return (
    <div className="nw-section">
      <div className="nw-card nw-switch-row">
        <div className="nw-switch-row__text">
          <span className="nw-switch-row__title">{t('modelsAutoTitle')}</span>
          <span className="nw-switch-row__hint">{t('modelsAutoHint')}</span>
        </div>
        <Toggle checked={state.config.autoEnableNewModels} label={t('modelsAutoTitle')} disabled={!writable || busy !== null} onChange={(next) => { void toggleAuto(next) }} />
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="ok">{notice}</Alert> : null}
      {state.catalog.stale && state.catalog.error ? <Alert tone="warn">{t('staleWarning', { error: state.catalog.error })}</Alert> : null}

      <div className="nw-models">
        <div className="nw-models__toolbar">
          <div className="nw-search" style={{ width: 260, maxWidth: '100%' }}>
            <span className="nw-search__icon"><IconSearch size={14} /></span>
            <input className="nw-input nw-input--sm" type="search" value={query} placeholder={t('searchModels')} aria-label={t('searchModels')} onChange={event => setQuery(event.target.value)} />
          </div>
          <button type="button" className="nw-btn nw-btn--sm" onClick={() => { void bulk(true) }} disabled={!writable || busy !== null || allOn} title={t('selectAllHint')}>
            {busy === 'bulk:on' ? <Spinner /> : <IconCheck size={14} />}{t('selectAll')}
          </button>
          <button type="button" className="nw-btn nw-btn--sm" onClick={() => { void bulk(false) }} disabled={!writable || busy !== null || allOff} title={t('deselectAllHint')}>
            {busy === 'bulk:off' ? <Spinner /> : <IconClose size={14} />}{t('deselectAll')}
          </button>
          {refreshButton}
          <div className="nw-models__status">
            <div>{models.length > 0 ? t('modelsCount', { count: models.length }) : t('modelsNeverFetched')}
              {state.catalog.fetchedAt > 0 ? ` · ${t('updated', { time: formatClock(state.catalog.fetchedAt, 'en') })}` : ''}</div>
            {state.catalog.scope ? <div>{t('modelsSource', { scope: state.catalog.scope })}</div> : null}
          </div>
        </div>

        {models.length === 0 ? (
          <div className="nw-card nw-models-empty">
            <span style={{ fontWeight: 600, color: 'var(--nw-fg)' }}>{t('noModelsLoaded')}</span>
            {refreshButton}
          </div>
        ) : (
          <div className="nw-models__split">
            <div className="nw-card nw-models__list" role="listbox" aria-label={t('tabModels')}>
              {filtered.length === 0 ? <div className="nw-small nw-muted" style={{ padding: '12px 8px' }}>{t('noModelsMatch')}</div> : null}
              {filtered.map(model => {
                const on = enabled(model.id)
                const isSelected = selected?.id === model.id
                return (
                  <div key={model.id} role="option" aria-selected={isSelected} className="nw-model-row" data-selected={isSelected ? 'true' : undefined}
                    tabIndex={0} onClick={() => setSelectedId(model.id)}
                    onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedId(model.id) } }}>
                    <span className="nw-model-row__main">
                      <span className="nw-model-row__name" style={{ opacity: on ? 1 : 0.62 }}>{model.name}</span>
                      <span className="nw-model-row__id">{model.id}</span>
                    </span>
                    {busy === model.id ? <Spinner /> : null}
                    <Toggle checked={on} label={`${t('modelDetails')}: ${model.name}`} disabled={!writable || busy !== null}
                      onChange={(next) => { void toggleModel(model, next) }} />
                  </div>
                )
              })}
            </div>

            <div className="nw-card nw-models__detail">
              {selected ? <ModelDetail model={selected} enabled={enabled(selected.id)} t={t} /> : <p className="nw-muted nw-small" style={{ margin: 0 }}>{t('selectModel')}</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function ModelDetail({ model, enabled, t }: { model: ModelInfo; enabled: boolean; t: SettingsTabProps['t'] }) {
  const pricing = model.pricing
  const tbd = pricing?.pricingTbd === true
  const caps = Object.entries(model.capabilities).filter(([, on]) => on).map(([key]) => CAPABILITY_LABELS[key] ?? key)
  return (
    <>
      <div className="nw-detail__head">
        <div className="nw-grow">
          <h4 className="nw-detail__name">{model.name}</h4>
          <div className="nw-detail__id">{model.id}</div>
        </div>
        <div className="nw-row" style={{ flexWrap: 'wrap', justifyContent: 'flex-end', gap: 5 }}>
          <span className={`nw-badge ${enabled ? 'nw-badge--accent' : ''}`}>{enabled ? t('modelEnabled') : t('modelHidden')}</span>
          <span className="nw-badge">{tierLabel(model.priorityTier, t)}</span>
        </div>
      </div>
      {model.description ? <p className="nw-detail__desc">{model.description}</p> : null}

      <div className="nw-detail-grid">
        <div className="nw-detail-item">
          <span className="nw-detail-item__label">{t('contextWindow')}</span>
          <span className="nw-detail-item__value">{model.contextWindow > 0 ? formatTokens(model.contextWindow) + ' tokens' : '—'}</span>
        </div>
        <div className="nw-detail-item">
          <span className="nw-detail-item__label">{t('maxOutput')}</span>
          <span className="nw-detail-item__value">{model.maxOutputTokens ? formatTokens(model.maxOutputTokens) + ' tokens' : '—'}</span>
        </div>
        <div className="nw-detail-item">
          <span className="nw-detail-item__label">{t('inputModalities')}</span>
          <span className="nw-detail-item__value">{model.inputModalities.map(capital).join(' · ')}</span>
        </div>
        <div className="nw-detail-item">
          <span className="nw-detail-item__label">{t('outputModalities')}</span>
          <span className="nw-detail-item__value">{model.outputModalities.map(m => m === 'decisions' ? t('outputDecisions') : capital(m)).join(' · ')}</span>
        </div>
        {model.providerName ? (
          <div className="nw-detail-item">
            <span className="nw-detail-item__label">{t('providerLabel')}</span>
            <span className="nw-detail-item__value">{model.providerName}</span>
          </div>
        ) : null}
        <div className="nw-detail-item">
          <span className="nw-detail-item__label">{t('transportLabel')}</span>
          <span className="nw-detail-item__value">{model.priorityTier === 'flex' ? t('tierFlex') : model.priorityTier === 'speed' ? t('tierSpeed') : t('tierStandard')}</span>
        </div>
      </div>

      {model.reasoning && model.reasoning.supportedEfforts.length > 0 ? (
        <div className="nw-detail-section">
          <span className="nw-detail-item__label">{t('reasoningEfforts')}</span>
          <div className="nw-chips">
            {model.reasoning.supportedEfforts.map(effort => (
              <span key={effort} className="nw-chip" style={{ textTransform: 'capitalize' }}>
                {effort}
                {model.reasoning?.defaultEffort === effort ? <span className="nw-faint">· {t('defaultBadge')}</span> : null}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div className="nw-detail-section">
        <span className="nw-detail-item__label">{t('pricing')} <span className="nw-faint" style={{ fontWeight: 400 }}>({pricing?.currency ?? 'USD'} {t('perMillion')})</span></span>
        <div className="nw-price-grid">
          <div className="nw-price">
            <div className="nw-price__label">{t('inputPrice')}</div>
            <div className="nw-price__value">{price(pricing?.inputPerMillion, tbd)}</div>
            <div className="nw-price__unit">{t('perMillion')}</div>
          </div>
          <div className="nw-price">
            <div className="nw-price__label">{t('outputPrice')}</div>
            <div className="nw-price__value">{price(pricing?.outputPerMillion, tbd)}</div>
            <div className="nw-price__unit">{t('perMillion')}</div>
          </div>
          <div className="nw-price">
            <div className="nw-price__label">{t('cachedInputPrice')}</div>
            <div className="nw-price__value">{price(pricing?.cachedInputPerMillion ?? pricing?.inputPerMillion, tbd)}</div>
            <div className="nw-price__unit">{t('perMillion')}</div>
          </div>
        </div>
      </div>

      {caps.length > 0 ? (
        <div className="nw-detail-section">
          <span className="nw-detail-item__label">{t('capabilities')}</span>
          <div className="nw-chips">{caps.map(cap => <span key={cap} className="nw-chip">{cap}</span>)}</div>
        </div>
      ) : null}
    </>
  )
}
