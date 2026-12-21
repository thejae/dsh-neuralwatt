import { useState, type ReactNode } from 'react'
import { errorText, UI_VERSION, type NeuralwattClient } from './client.ts'
import { IconChat, IconDashboard, IconSliders, IconSpark } from './icons.tsx'
import type { TranslateFn } from './helpers.ts'
import { Alert, Spinner, TabBar, useClient, useScheme } from './ui.tsx'
import { OverviewTab } from './settings/OverviewTab.tsx'
import { ModelsTab } from './settings/ModelsTab.tsx'
import { AppearanceTab } from './settings/AppearanceTab.tsx'
import { AdvancedTab } from './settings/AdvancedTab.tsx'
import type { SettingsTabProps } from './settings/types.ts'

export interface SettingsSectionInjected {
  client: NeuralwattClient
  t: TranslateFn
  /** Optional starting tab for embedded previews/tests; slot registration never passes it. */
  initialTab?: SettingsTabId
}

type SettingsTabId = 'overview' | 'models' | 'appearance' | 'advanced'

const TAB_IDS: SettingsTabId[] = ['overview', 'models', 'appearance', 'advanced']

export function SettingsSection(props: SettingsSectionInjected) {
  const { client, t } = props
  const snapshot = useClient(client)
  const scheme = useScheme(client)
  const [tab, setTab] = useState<SettingsTabId>(props.initialTab ?? 'overview')
  const state = snapshot.state

  if (!state) {
    return (
      <div className="nw-root" data-nw-scheme={scheme}>
        <div className="nw-settings">
          <div className="nw-settings__head">
            <div>
              <h2 className="nw-title">{t('brand')}</h2>
              <p className="nw-sub">{t('settingsSubtitle')}</p>
            </div>
          </div>
          {snapshot.status === 'error' ? (
            <Alert tone="error">
              <div className="nw-grow">{t('settingsLoadError', { error: snapshot.error ?? errorText(new Error('unknown')) })}</div>
              <button type="button" className="nw-btn nw-btn--sm" onClick={() => { void client.refresh() }}>{t('retry')}</button>
            </Alert>
          ) : (
            <div className="nw-row nw-muted" role="status"><Spinner /> {t('loading')}</div>
          )}
        </div>
      </div>
    )
  }

  const tabs: Array<{ id: SettingsTabId; label: string; icon: ReactNode }> = [
    { id: 'overview', label: t('tabOverview'), icon: <IconDashboard size={14} /> },
    { id: 'models', label: t('tabModels'), icon: <IconSpark size={14} /> },
    { id: 'appearance', label: t('tabAppearance'), icon: <IconChat size={14} /> },
    { id: 'advanced', label: t('tabAdvanced'), icon: <IconSliders size={14} /> },
  ]
  const tabProps: SettingsTabProps = { client, t, state, writable: state.writable }
  // The client bundle hot-reloads on disk changes while the Host module
  // normally keeps running until DSH restarts. Surface that mismatch instead
  // of letting newer settings fail with "Unknown or read-only setting".
  const hostOutdated = UI_VERSION !== 'dev' && state.version !== UI_VERSION

  return (
    <div className="nw-root" data-nw-scheme={scheme} data-nw-theme={state.config.theme}
      data-nw-bars={state.config.barberShopBars ? 'hatched' : undefined}>
      <div className="nw-settings">
        <div className="nw-settings__head">
          <div>
            <div className="nw-row" style={{ gap: 9 }}>
              <h2 className="nw-title">{t('brand')}</h2>
              <span className={`nw-badge ${state.config.enabled ? 'nw-badge--good' : ''}`}>
                <span className={state.config.enabled ? 'nw-dot nw-dot--on' : 'nw-dot'} aria-hidden="true" />
                {state.config.enabled ? t('statusOn') : t('statusOff')}
              </span>
            </div>
            <p className="nw-sub">{t('settingsSubtitle')}</p>
          </div>
          <div className="nw-row" style={{ flex: 'none' }}>
            {snapshot.refreshing ? <Spinner /> : null}
            <button type="button" className="nw-btn nw-btn--sm" onClick={() => { void client.refresh() }} disabled={snapshot.refreshing}>
              {t('refresh')}
            </button>
          </div>
        </div>

        <TabBar<SettingsTabId>
          ariaLabel={t('brand')} idPrefix="nw-settings" tabs={tabs} value={tab} onChange={setTab}
        />

        {!state.writable ? <Alert tone="info">{t('readOnly')}</Alert> : null}
        {hostOutdated ? <Alert tone="warn">{t('hostOutdated', { host: state.version, ui: UI_VERSION })}</Alert> : null}
        {snapshot.error && state ? <Alert tone="warn">{t('settingsLoadError', { error: snapshot.error })}</Alert> : null}

        <div
          className="nw-settings__body" role="tabpanel"
          id={`nw-settings-panel-${tab}`} aria-labelledby={`nw-settings-tab-${tab}`}
        >
          {tab === 'overview' ? <OverviewTab {...tabProps} /> : null}
          {tab === 'models' ? <ModelsTab {...tabProps} /> : null}
          {tab === 'appearance' ? <AppearanceTab {...tabProps} /> : null}
          {tab === 'advanced' ? <AdvancedTab {...tabProps} /> : null}
        </div>
      </div>
    </div>
  )
}

export type { SettingsTabId }
