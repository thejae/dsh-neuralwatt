import { useState } from 'react'
import type { ThemeMode, UsageDisplayMode } from '../../shared/types.ts'
import { errorText } from '../client.ts'
import { NeuralwattMark } from '../icons.tsx'
import { Alert, Spinner, Toggle, useScheme } from '../ui.tsx'
import type { SettingsTabProps } from './types.ts'

const MODES: Array<{ id: UsageDisplayMode; titleKey: string; hintKey: string }> = [
  { id: 'auto', titleKey: 'modeAuto', hintKey: 'modeAutoHint' },
  { id: 'always', titleKey: 'modeAlways', hintKey: 'modeAlwaysHint' },
  { id: 'off', titleKey: 'modeOff', hintKey: 'modeOffHint' },
]

const THEMES: Array<{ id: ThemeMode; titleKey: string; hintKey: string; subKey: string }> = [
  { id: 'neuralwatt', titleKey: 'themeNeuralwatt', hintKey: 'themeNeuralwattHint', subKey: 'themePreviewSubWarm' },
  { id: 'harness', titleKey: 'themeHarness', hintKey: 'themeHarnessHint', subKey: 'themePreviewSubNative' },
]

export function AppearanceTab({ client, t, state, writable }: SettingsTabProps) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const config = state.config
  const scheme = useScheme(client)

  const save = async (key: string, patch: Parameters<typeof client.saveSettings>[0]) => {
    setBusy(key)
    setError(null)
    try { await client.saveSettings(patch) } catch (caught) { setError(errorText(caught)) } finally { setBusy(null) }
  }

  return (
    <div className="nw-section">
      {error ? <Alert tone="error">{error}</Alert> : null}
      <section className="nw-section" aria-labelledby="nw-appearance-theme">
        <div>
          <h3 className="nw-section__title" id="nw-appearance-theme">{t('themeSection')}</h3>
          <p className="nw-section__desc" style={{ marginTop: 3 }}>{t('themeSectionHint')}</p>
        </div>
        <div className="nw-theme-cards" role="radiogroup" aria-label={t('themeSection')}>
          {THEMES.map(theme => {
            const checked = config.theme === theme.id
            return (
              <button
                key={theme.id} type="button" role="radio" aria-checked={checked} className="nw-theme-card"
                disabled={!writable || busy !== null}
                onClick={() => { if (!checked) void save(`theme:${theme.id}`, { theme: theme.id }) }}
              >
                <span className="nw-theme-card__head">
                  <span className="nw-theme-card__title">{t(theme.titleKey)}{busy === `theme:${theme.id}` ? <Spinner /> : null}</span>
                  <span className="nw-theme-card__radio" aria-hidden="true" />
                </span>
                <span className="nw-theme-card__hint">{t(theme.hintKey)}</span>
                <span className="nw-theme-preview nw-root" data-nw-scheme={scheme} data-nw-theme={theme.id}
                  data-nw-bars={config.barberShopBars ? 'hatched' : undefined} aria-hidden="true">
                  <span className="nw-theme-preview__brand">
                    <span className="nw-theme-preview__name"><NeuralwattMark size={13} />{t('brand')}</span>
                    <span className="nw-theme-preview__dots"><i /><i /><i /></span>
                  </span>
                  <span className="nw-theme-preview__sub">{t(theme.subKey)}</span>
                  <span className="nw-theme-preview__quota">
                    <span className="nw-row nw-row--between">
                      <span>{t('themePreviewPeriod')}</span>
                      <span className="nw-num">42%</span>
                    </span>
                    <span className="nw-bar"><span className="nw-bar__fill" style={{ width: '42%' }} /></span>
                  </span>
                  <span className="nw-pill nw-theme-preview__pill">{t('themePreviewPill')}</span>
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <hr className="nw-divider" />

      <section className="nw-section" aria-labelledby="nw-appearance-bars">
        <div>
          <h3 className="nw-section__title" id="nw-appearance-bars">{t('barsSection')}</h3>
          <p className="nw-section__desc" style={{ marginTop: 3 }}>{t('barsSectionHint')}</p>
        </div>
        <div className="nw-card nw-switch-row">
          <div className="nw-switch-row__text">
            <span className="nw-switch-row__title">{t('barberShopBars')}</span>
            <span className="nw-switch-row__hint">{t('barberShopBarsHint')}</span>
          </div>
          {busy === 'bars' ? <Spinner /> : null}
          <Toggle checked={config.barberShopBars} label={t('barberShopBars')} disabled={!writable || busy !== null}
            onChange={(next) => { void save('bars', { barberShopBars: next }) }} />
        </div>
        <div className="nw-preview-box" aria-hidden="true">
          <span className="nw-preview-box__label">{t('barsPreviewLabel')}</span>
          <span className="nw-bars-preview__sample">
            <span className="nw-bar nw-bar--lg"><span className="nw-bar__fill" style={{ width: '42%' }} /></span>
            <span className="nw-bars-preview__value nw-num">42%</span>
          </span>
        </div>
      </section>

      <hr className="nw-divider" />

      <section className="nw-section" aria-labelledby="nw-appearance-pill">
        <div>
          <h3 className="nw-section__title" id="nw-appearance-pill">{t('appearancePillSection')}</h3>
          <p className="nw-section__desc" style={{ marginTop: 3 }}>{t('appearancePillHint')}</p>
        </div>
        <div className="nw-field">
          <span className="nw-field__label">{t('usageDisplayLabel')}</span>
          <div className="nw-radio-cards" role="radiogroup" aria-label={t('usageDisplayLabel')}>
            {MODES.map(mode => {
              const checked = config.usageDisplay === mode.id
              return (
                <button key={mode.id} type="button" role="radio" aria-checked={checked} className="nw-radio-card"
                  disabled={!writable || busy !== null} onClick={() => { if (!checked) void save(`mode:${mode.id}`, { usageDisplay: mode.id }) }}>
                  <span className="nw-radio-card__title">
                    <span className="nw-radio-card__dot" aria-hidden="true" />
                    {t(mode.titleKey)}
                    {busy === `mode:${mode.id}` ? <Spinner /> : null}
                  </span>
                  <span className="nw-radio-card__hint">{t(mode.hintKey)}</span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="nw-preview-box">
          <span className="nw-preview-box__label">{t('inputBarPreview')}</span>
          <span className="nw-pill" data-tone={config.usageDisplay === 'off' ? 'unknown' : 'elevated'} style={{ marginLeft: 'auto', cursor: 'default' }} aria-hidden="true">
            <span className="nw-pill__mark"><NeuralwattMark size={14} /></span>
            <span className="nw-pill__label">{t('appearancePreviewPill')}</span>
            <span className="nw-pill__track"><span className="nw-pill__fill" style={{ width: config.usageDisplay === 'off' ? '0%' : '69%' }} /></span>
            <span className="nw-pill__pct">{config.usageDisplay === 'off' ? '—' : '69%'}</span>
          </span>
        </div>
      </section>

      <hr className="nw-divider" />

      <section className="nw-section" aria-labelledby="nw-appearance-sidebar">
        <div>
          <h3 className="nw-section__title" id="nw-appearance-sidebar">{t('sidebarSection')}</h3>
          <p className="nw-section__desc" style={{ marginTop: 3 }}>{t('showSidebarHint')}</p>
        </div>
        <div className="nw-card nw-switch-row">
          <div className="nw-switch-row__text">
            <span className="nw-switch-row__title">{t('showSidebar')}</span>
            <span className="nw-switch-row__hint">{config.showSidebar ? t('showSidebarHint') : t('sidebarHiddenNote')}</span>
          </div>
          {busy === 'sidebar' ? <Spinner /> : null}
          <Toggle checked={config.showSidebar} label={t('showSidebar')} disabled={!writable || busy !== null}
            onChange={(next) => { void save('sidebar', { showSidebar: next }) }} />
        </div>
      </section>
    </div>
  )
}
