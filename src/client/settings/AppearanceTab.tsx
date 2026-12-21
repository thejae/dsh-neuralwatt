import { useState } from 'react'
import type { SidebarView, ThemeMode, UsageDisplayMode } from '../../shared/types.ts'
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

const VIEWS: Array<{ id: SidebarView; titleKey: string; hintKey: string }> = [
  { id: 'expanded', titleKey: 'sidebarViewExpanded', hintKey: 'sidebarViewExpandedHint' },
  { id: 'compact', titleKey: 'sidebarViewCompact', hintKey: 'sidebarViewCompactHint' },
  { id: 'minimal', titleKey: 'sidebarViewMinimal', hintKey: 'sidebarViewMinimalHint' },
]

const BAR_STYLES: Array<{ id: boolean; key: string; titleKey: string; hintKey: string }> = [
  { id: true, key: 'hatched', titleKey: 'barberShopBars', hintKey: 'barberShopBarsHint' },
  { id: false, key: 'solid', titleKey: 'barberShopBarsPlain', hintKey: 'barberShopBarsPlainHint' },
]

function SidebarViewPreview({ view, t, theme, scheme, bars }: {
  view: SidebarView; t: SettingsTabProps['t']; theme: ThemeMode; scheme: ReturnType<typeof useScheme>; bars: boolean
}) {
  const previewMetric = (label: string, value: string) => (
    <span className="nw-view-preview__metric">
      <span className="nw-view-preview__metric-head">
        <span>{label}</span>
        <span className="nw-num">{value}</span>
      </span>
      <span className="nw-bar"><span className="nw-bar__fill" style={{ width: value }} /></span>
    </span>
  )
  return (
    <span className="nw-view-preview nw-root" data-nw-scheme={scheme} data-nw-theme={theme}
      data-nw-bars={bars ? 'hatched' : undefined} data-nw-view={view} aria-hidden="true">
      {view === 'expanded' ? (
        <span className="nw-view-preview__surface">
          <span className="nw-view-preview__head">
            <span className="nw-view-preview__brand"><NeuralwattMark size={11} />{t('brand')}</span>
            <span className="nw-view-preview__acct"><i className="nw-dot nw-dot--on" />{t('sidebarViewPreviewAccount')}</span>
          </span>
          <span className="nw-view-preview__tabs"><span data-on="true">{t('tabQuota')}</span><span>{t('tabTrend')}</span></span>
          {previewMetric(t('themePreviewPeriod'), '42%')}
          {previewMetric(t('sidebarViewPreviewDaily'), '18%')}
          {previewMetric(t('balanceLabel'), '31%')}
          <span className="nw-view-preview__foot"><span>15:16</span><span className="nw-num">{t('sidebarViewPreviewRate')}</span></span>
        </span>
      ) : view === 'compact' ? (
        <span className="nw-view-preview__surface nw-view-preview__surface--compact">
          <span className="nw-view-preview__head">
            <span className="nw-view-preview__brand"><NeuralwattMark size={11} />{t('brand')}</span>
            <span className="nw-view-preview__acct"><i className="nw-dot nw-dot--on" />{t('sidebarViewPreviewAccount')}</span>
          </span>
          {previewMetric(t('themePreviewPeriod'), '42%')}
          {previewMetric(t('sidebarViewPreviewDaily'), '18%')}
        </span>
      ) : (
        <span className="nw-sidebar-pill nw-view-preview__pill">
          <span className="nw-sidebar-pill__mark"><NeuralwattMark size={11} /></span>
          <span className="nw-bar nw-sidebar-pill__bar"><span className="nw-bar__fill" style={{ width: '42%' }} /></span>
          <span className="nw-sidebar-pill__pct nw-num">42%</span>
        </span>
      )}
    </span>
  )
}

function BarsStylePreview({ bars, t, theme, scheme }: {
  bars: boolean; t: SettingsTabProps['t']; theme: ThemeMode; scheme: ReturnType<typeof useScheme>
}) {
  const previewBar = (label: string, value: string) => (
    <span className="nw-bar-preview__row">
      <span className="nw-bar-preview__head">
        <span>{label}</span>
        <span className="nw-num">{value}</span>
      </span>
      <span className="nw-bar nw-bar--lg"><span className="nw-bar__fill" style={{ width: value }} /></span>
    </span>
  )
  return (
    <span className="nw-view-preview nw-bar-preview nw-root" data-nw-scheme={scheme} data-nw-theme={theme}
      data-nw-bars={bars ? 'hatched' : 'solid'} data-nw-bars-preview={bars ? 'hatched' : 'solid'} aria-hidden="true">
      <span className="nw-bar-preview__surface">
        {previewBar(t('themePreviewPeriod'), '42%')}
        {previewBar(t('sidebarViewPreviewDaily'), '18%')}
      </span>
    </span>
  )
}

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
        <div className="nw-theme-cards nw-bar-style-cards" role="radiogroup" aria-label={t('barsSection')}>
          {BAR_STYLES.map(style => {
            const checked = config.barberShopBars === style.id
            return (
              <button
                key={style.key} type="button" role="radio" aria-checked={checked} className="nw-theme-card nw-bar-style-card"
                disabled={!writable || busy !== null}
                onClick={() => { if (!checked) void save(`bars:${style.key}`, { barberShopBars: style.id }) }}
              >
                <span className="nw-theme-card__head">
                  <span className="nw-theme-card__title">{t(style.titleKey)}{busy === `bars:${style.key}` ? <Spinner /> : null}</span>
                  <span className="nw-theme-card__radio" aria-hidden="true" />
                </span>
                <span className="nw-theme-card__hint">{t(style.hintKey)}</span>
                <BarsStylePreview bars={style.id} t={t} theme={config.theme} scheme={scheme} />
              </button>
            )
          })}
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
        <div className="nw-field">
          <span className="nw-field__label">{t('sidebarViewLabel')}</span>
          <p className="nw-field__hint" style={{ margin: 0 }}>{t('sidebarViewHint')}</p>
          <div className="nw-theme-cards nw-view-cards" role="radiogroup" aria-label={t('sidebarViewLabel')}>
            {VIEWS.map(view => {
              const checked = config.sidebarView === view.id
              return (
                <button
                  key={view.id} type="button" role="radio" aria-checked={checked} className="nw-theme-card nw-view-card"
                  disabled={!writable || busy !== null}
                  onClick={() => { if (!checked) void save(`view:${view.id}`, { sidebarView: view.id }) }}
                >
                  <span className="nw-theme-card__head">
                    <span className="nw-theme-card__title">{t(view.titleKey)}{busy === `view:${view.id}` ? <Spinner /> : null}</span>
                    <span className="nw-theme-card__radio" aria-hidden="true" />
                  </span>
                  <span className="nw-theme-card__hint">{t(view.hintKey)}</span>
                  <SidebarViewPreview view={view.id} t={t} theme={config.theme} scheme={scheme} bars={config.barberShopBars} />
                </button>
              )
            })}
          </div>
        </div>
      </section>
    </div>
  )
}
