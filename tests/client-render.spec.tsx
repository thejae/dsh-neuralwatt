import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { SettingsSection } from '../src/client/SettingsSection.tsx'
import { SidebarCard, TrendTab } from '../src/client/SidebarCard.tsx'
import { ComposerUsage } from '../src/client/ComposerUsage.tsx'
import { QuotaPopoverBody } from '../src/client/QuotaPopover.tsx'
import { PluginPage } from '../src/client/PluginPage.tsx'
import { OverviewTab } from '../src/client/settings/OverviewTab.tsx'
import { ModelsTab } from '../src/client/settings/ModelsTab.tsx'
import { AppearanceTab } from '../src/client/settings/AppearanceTab.tsx'
import { AdvancedTab } from '../src/client/settings/AdvancedTab.tsx'
import { buildAnalytics } from '../src/shared/analytics.ts'
import { summarizeQuota } from '../src/shared/quota.ts'
import type { AppState, NeuralwattConfig, UsageRecord } from '../src/shared/types.ts'
import type { NeuralwattClient } from '../src/client/client.ts'
import { makeConfig, sampleModel, sampleQuota } from './support/fixtures.ts'
import { PLUGIN_CSS } from '../src/client/styles.ts'

const t = (key: string, params?: Record<string, string | number>) => params ? `${key}:${JSON.stringify(params)}` : key

function makeState(patch: Partial<NeuralwattConfig> = {}): AppState {
  const now = Date.now()
  const records: UsageRecord[] = [
    { at: now - 60_000, accountId: 'acc1', accountName: 'Main Account', model: 'deepseek-v4.1-flash', inputTokens: 40_000, outputTokens: 2_000, cachedTokens: 60_000, costUsd: 0.0132, energyKwh: 0.0005, durationMs: 4200 },
    { at: now - 2 * 86_400_000, accountId: 'acc1', accountName: 'Main Account', model: 'deepseek-v4.1-flash', inputTokens: 10_000, outputTokens: 500, cachedTokens: 5_000, costUsd: 0.002, energyKwh: 0.0001, durationMs: 2500 },
  ]
  const analytics = buildAnalytics(records, { range: '30d', now })
  const quota = { ...sampleQuota, fetchedAt: now }
  return {
    version: '0.1.0', writable: true,
    config: makeConfig({
      accounts: [
        { id: 'acc1', name: 'Main Account', apiKeyEnv: 'DSH_NEURALWATT_ACCOUNT_ACC1', enabled: true },
        { id: 'acc2', name: 'Backup', apiKeyEnv: 'DSH_NEURALWATT_ACCOUNT_ACC2', enabled: false },
      ],
      knownModelIds: [sampleModel.id, 'glm-5.3-flex'], modelVisibility: { 'glm-5.3-flex': false }, ...patch,
    }),
    accounts: [
      {
        id: 'acc1', name: 'Main Account', ref: 'DSH_NEURALWATT_ACCOUNT_ACC1', enabled: true, configured: true, masked: 'sk-…3456',
        quota, quotaSummary: summarizeQuota(quota), quotaFetchedAt: now, lastUsedAt: now,
      },
      {
        id: 'acc2', name: 'Backup', ref: 'DSH_NEURALWATT_ACCOUNT_ACC2', enabled: false, configured: false, quota: null, quotaSummary: null,
      },
    ],
    catalog: {
      models: [sampleModel, { ...sampleModel, id: 'glm-5.3-flex', name: 'GLM 5.3 (flex)', inputModalities: ['text'] }],
      fetchedAt: now, scope: 'customer', stale: false,
    },
    enabledModelIds: [sampleModel.id],
    analytics,
    sessionRoutes: { s1: { accountId: 'acc1', pinned: true } },
    updatedAt: now, busy: false,
  }
}

function fakeClient(state: AppState): NeuralwattClient {
  const snapshot = { status: 'ready' as const, state, refreshing: false, error: null }
  return {
    subscribe: () => () => {},
    getSnapshot: () => snapshot,
    ensureLoaded: () => {},
    refresh: async () => {},
    notify: () => {},
    scheme: { getSnapshot: () => 'dark' as const, subscribe: () => () => {} },
    openPage: () => true,
    fetchAnalytics: async () => state.analytics,
    saveSettings: async () => {},
    account: async () => ({}),
    models: async () => ({}),
    refreshQuota: async () => {},
    getRange: () => '30d' as const,
    setRange: async () => {},
    start: () => () => {},
    dispose: () => {},
  } as unknown as NeuralwattClient
}

describe('client components render server-side without crashing', () => {
  it('renders the settings section with all four tabs', () => {
    const state = makeState()
    const html = renderToStaticMarkup(<SettingsSection client={fakeClient(state)} t={t} />)
    for (const label of ['tabOverview', 'tabModels', 'tabAppearance', 'tabAdvanced', 'enableTitle', 'poolSection', 'addAccount']) {
      expect(html).toContain(label)
    }
    expect(html).toContain('Main Account')
    expect(html).toContain('sk-…3456')
    expect(html).toContain('data-nw-scheme="dark"')
    expect(html).toContain('data-nw-theme="neuralwatt"')
    expect(html).toContain('nw-switch')
    const harness = renderToStaticMarkup(<SettingsSection client={fakeClient(makeState({ theme: 'harness' }))} t={t} />)
    expect(harness).toContain('data-nw-theme="harness"')
  })

  it('renders each settings tab', () => {
    const state = makeState()
    const client = fakeClient(state)
    const props = { client, t, state, writable: true }
    const overview = renderToStaticMarkup(<OverviewTab {...props} />)
    expect(overview).toContain('Main Account')
    expect(overview).toContain('sk-…3456')
    expect(overview).toContain('Period allowance')

    const models = renderToStaticMarkup(<ModelsTab {...props} />)
    expect(models).toContain('DeepSeek V4.1 Flash')
    expect(models).toContain('glm-5.3-flex')
    expect(models).toContain('1.0M tokens')
    expect(models).toContain('$0.60')
    expect(models).toContain('reasoningEfforts')
    expect(models).toContain('nw-price-grid')
    expect(models).toContain('selectAll')
    expect(models).toContain('deselectAll')
    expect(models).toContain('selectAllHint')
    expect(models).toContain('deselectAllHint')
    expect(models).toContain('tierField')
    expect(models).toContain('title="selectAllHint"')
    expect(models).toContain('title="deselectAllHint"')
    expect(models.match(/title="selectAllHint"/g)?.length).toBe(1)
    expect(models.match(/title="deselectAllHint"/g)?.length).toBe(1)

    const appearance = renderToStaticMarkup(<AppearanceTab {...props} />)
    expect(appearance).toContain('usageDisplayLabel')
    expect(appearance).toContain('showSidebar')
    for (const mode of ['modeAuto', 'modeAlways', 'modeOff']) expect(appearance).toContain(mode)
    for (const theme of ['themeSection', 'themeNeuralwatt', 'themeHarness', 'themePreviewPeriod', 'themePreviewPill']) expect(appearance).toContain(theme)
    expect(appearance.match(/class="nw-theme-card"/g)?.length).toBe(2)
    expect(appearance.match(/class="nw-theme-preview nw-root"/g)?.length).toBe(2)
    expect(appearance).toContain('data-nw-theme="harness"')
    expect(appearance).toContain('data-nw-theme="neuralwatt"')
    expect(appearance).toContain('aria-checked="true"')
    // The selected radio cards stay enabled-looking (not dimmed by :disabled).
    expect(appearance).not.toMatch(/role="radio" aria-checked="true"[^>]*\bdisabled\b/)
    // One selected theme card and one selected usage-visibility card (switches use role="switch").
    expect(appearance.match(/role="radio" aria-checked="true"/g)?.length).toBe(2)

    const advanced = renderToStaticMarkup(<AdvancedTab {...props} />)
    for (const label of ['gatewayUrl', 'transportLabel', 'proxyLabel', 'refreshMinutes', 'streamIdleTimeout', 'requestPrepTimeout', 'requestTimeout', 'retryMode', 'maxRetries', 'maxRetryDelay']) {
      expect(advanced).toContain(label)
    }
    expect(advanced).toContain('https://api.neuralwatt.com/v1')
    expect(advanced).toContain('value="300000"')
    expect(advanced).toContain('value="1800000"')
  })

  it('renders sidebar quota, composer pill and dashboard page', () => {
    const state = makeState()
    const client = fakeClient(state)
    const sidebar = renderToStaticMarkup(<SidebarCard client={client} t={t} wide />)
    expect(sidebar).toContain('Neuralwatt')
    expect(sidebar).toContain('tabQuota')
    expect(sidebar).toContain('tabTrend')
    expect(sidebar).toContain('Period allowance')
    expect(sidebar).toContain('Daily free energy')
    expect(renderToStaticMarkup(<SidebarCard client={client} t={t} wide={false} />)).toBe('')
    expect(renderToStaticMarkup(<SidebarCard client={fakeClient(makeState({ showSidebar: false }))} t={t} wide />)).toBe('')

    const directory = { subscribe: () => () => {}, getSnapshot: () => ({ current: { provider: 'neuralwatt', model: 'deepseek-v4.1-flash' }, pending: null, status: 'ready' }) }
    const pill = renderToStaticMarkup(<ComposerUsage client={client} t={t} sessionId="s1" directory={directory} />)
    expect(pill).toContain('nw-pill')
    expect(pill).toContain('Main Account')
    expect(pill).toContain('70%')
    const off = renderToStaticMarkup(<ComposerUsage client={fakeClient(makeState({ usageDisplay: 'off' }))} t={t} sessionId="s1" directory={directory} />)
    expect(off).toBe('')
    const otherProvider = { subscribe: () => () => {}, getSnapshot: () => ({ current: { provider: 'dsh-opencode-go', model: 'glm-5.3' }, pending: null, status: 'ready' }) }
    expect(renderToStaticMarkup(<ComposerUsage client={client} t={t} sessionId="s1" directory={otherProvider} />)).toBe('')
    expect(renderToStaticMarkup(<ComposerUsage client={fakeClient(makeState({ usageDisplay: 'always' }))} t={t} sessionId="s1" directory={otherProvider} />)).toContain('nw-pill')

    const page = renderToStaticMarkup(<PluginPage client={client} t={t} />)
    expect(page).toContain('pageTitle')
    expect(page).toContain('kpiSpend')
    expect(page).toContain('dailyActivity')
    expect(page).toContain('liveAccounts')
    expect(page).toContain('Main Account')
  })

  it('renders the sidebar footer and a clickable Credits row according to the saved account count', () => {
    const state = makeState()
    const two = renderToStaticMarkup(<SidebarCard client={fakeClient(state)} t={t} wide />)
    expect(two.startsWith('<div class="nw-root nw-sidebar-root" data-nw-scheme="dark" data-nw-theme="neuralwatt">')).toBe(true)
    expect(two).toContain('<div class="nw-sidebar">')
    expect(two).toContain('<div class="nw-sidebar__tabs">')
    expect(two).not.toContain('usageDashboardLink')
    expect(two.match(/nw-sidebar__foot/g)?.length).toBe(1)
    const foot = two.slice(two.indexOf('nw-sidebar__foot'))
    expect(foot).toContain('updated:')
    expect(foot).toContain('class="nw-updated"')
    expect(foot).toContain('class="nw-foot-rate"')
    expect(foot).toContain('avgShort')
    expect(foot).toContain('338 tok/s')
    expect(foot).toContain('poolSummary')
    // Updated time appears once, after the metric rows, inside the footer.
    expect(two.match(/updated:/g)?.length).toBe(1)
    expect(two.indexOf('updated:')).toBeGreaterThan(two.indexOf('nw-sidebar__foot'))
    // Only the Credits row is a clickable button opening the dashboard.
    expect(two.match(/nw-quota-row--clickable/g)?.length).toBe(1)
    expect(two).toContain('aria-label="Credits — openDashboardAria"')
    expect(two).toContain('title="openDashboardAria"')
    expect(two).toContain('class="nw-quota-row nw-quota-row--clickable"')
    expect(two.slice(two.indexOf('nw-quota-row--clickable')).indexOf('Credits')).toBeGreaterThanOrEqual(0)

    const singleState = makeState()
    singleState.accounts = [singleState.accounts[0]!]
    const single = renderToStaticMarkup(<SidebarCard client={fakeClient(singleState)} t={t} wide />)
    expect(single).not.toContain('poolSummary')
    expect(single.match(/updated:/g)?.length).toBe(1)
    expect(single).toContain('nw-sidebar__foot')
    expect(single.match(/nw-quota-row--clickable/g)?.length).toBe(1)
    expect(single).toContain('aria-label="Credits — openDashboardAria"')
    // The card and its root fill the host sidebar width and adapt to narrow columns.
    expect(PLUGIN_CSS).toMatch(/\.nw-sidebar-root\s*\{[^}]*width:\s*100%/)
    expect(PLUGIN_CSS).toMatch(/\.nw-sidebar\s*\{[^}]*width:\s*100%/)
    expect(PLUGIN_CSS).toMatch(/\.nw-sidebar\s*\{[^}]*min-width:\s*0/)
    expect(PLUGIN_CSS).toContain('container-type: inline-size')
    expect(PLUGIN_CSS).toContain('@container (max-width: 250px)')
  })

  it('puts a separator with breathing room between the tabs and the Trend range control', () => {
    const state = makeState()
    const html = renderToStaticMarkup(
      <TrendTab range="30d" onRange={() => {}} report={state.analytics} loading={false} error={null} stateUpdatedAt={state.updatedAt} t={t} />,
    )
    expect(html.startsWith('<div class="nw-trend-pane"><hr class="nw-sidebar__separator"/>')).toBe(true)
    // The separator comes before the Trend heading and 7/30-day segmented control.
    expect(html.indexOf('nw-sidebar__separator')).toBeLessThan(html.indexOf('tabTrend'))
    expect(html.indexOf('nw-sidebar__separator')).toBeLessThan(html.indexOf('trendRange7'))
    expect(html.indexOf('nw-sidebar__separator')).toBeLessThan(html.indexOf('trendRange30'))
    expect(html.match(/nw-sidebar__separator/g)?.length).toBe(1)
    // The range label appears only in the segmented control, never after the chart;
    // the Today / Daily average note remains.
    expect(html.match(/trendRange7/g)?.length).toBe(1)
    expect(html.match(/trendRange30/g)?.length).toBe(1)
    expect(html.lastIndexOf('trendRange30')).toBeLessThan(html.indexOf('nw-trend-note'))
    expect(html.match(/nw-trend-note/g)?.length).toBe(1)
    expect(html).toContain('today')
    expect(html).toContain('dailyAverage')
  })

  it('hides the account switcher with one saved account and moves the updated time to the footer', () => {
    const state = makeState()
    const account = state.accounts[0]!
    const html = renderToStaticMarkup(
      <QuotaPopoverBody
        account={account} accounts={[account]} pinned={false} busyId={null} pinError={null} refreshing={false}
        t={t} now={Date.now()} avgTokensPerSecond={state.analytics.totals.avgTokensPerSecond} onPin={() => {}} onRefresh={() => {}} onOpenDashboard={() => {}}
      />,
    )
    expect(html).not.toContain('sessionAccount')
    expect(html).not.toContain('perChatHint')
    expect(html).not.toContain('nw-pop__section')
    expect(html).not.toContain('liveQuota')
    // The updated time appears once, and inside the footer beside the average tok/s.
    expect(html.match(/updated:/g)?.length).toBe(1)
    const footer = html.slice(html.indexOf('nw-pop__foot'))
    expect(footer).toContain('updated:')
    expect(footer).toContain('class="nw-updated"')
    expect(footer).toContain('class="nw-foot-rate"')
    expect(footer).toContain('avgShort')
    expect(footer).toContain('338 tok/s')
    expect(html).not.toContain('usageDashboard')
    // The Credits row is the only clickable metric row and opens the dashboard.
    expect(html.match(/nw-quota-row--clickable/g)?.length).toBe(1)
    expect(html).toContain('aria-label="Credits — openDashboardAria"')
    expect(html).toContain('title="openDashboardAria"')
    // A single saved account still shows its quota metrics and status.
    expect(html).toContain('Credits')
    expect(html).toContain('Period allowance')
    expect(html.indexOf('updated:')).toBeGreaterThan(html.indexOf('Period allowance'))
    expect(html).toContain('elevated')
  })

  it('shows the per-chat account switcher when more than one account is saved', () => {
    const state = makeState()
    const [primary, backup] = state.accounts
    const html = renderToStaticMarkup(
      <QuotaPopoverBody
        account={primary!} accounts={[primary!, { ...backup!, enabled: true }]} pinned busyId={null} pinError={null} refreshing={false}
        t={t} now={Date.now()} avgTokensPerSecond={state.analytics.totals.avgTokensPerSecond} onPin={() => {}} onRefresh={() => {}} onOpenDashboard={() => {}}
      />,
    )
    expect(html).toContain('sessionAccount')
    expect(html).toContain('pinnedBadge')
    expect(html).toContain('pinAuto')
    expect(html).toContain('perChatHint')
    // Automatic + one option per enabled account.
    expect(html.match(/class="nw-account-option"/g)?.length).toBe(3)
    expect(html.indexOf('nw-pop__section')).toBeLessThan(html.indexOf('nw-pop__foot'))
    // Updated time now lives in the footer, not above the switcher.
    const section = html.slice(html.indexOf('nw-pop__section'), html.indexOf('nw-pop__foot'))
    expect(section).not.toContain('updated:')
    expect(html.slice(html.indexOf('nw-pop__foot'))).toContain('updated:')
  })

  it('falls back to Live quota in the footer when no snapshot time exists yet', () => {
    const state = makeState()
    const account = { ...state.accounts[0]!, quotaFetchedAt: undefined, quotaError: null }
    const html = renderToStaticMarkup(
      <QuotaPopoverBody
        account={account} accounts={[account]} pinned={false} busyId={null} pinError={null} refreshing={false}
        t={t} now={Date.now()} avgTokensPerSecond={null} onPin={() => {}} onRefresh={() => {}} onOpenDashboard={() => {}}
      />,
    )
    const footer = html.slice(html.indexOf('nw-pop__foot'))
    expect(footer).toContain('liveQuota')
    expect(footer).not.toContain('updated:')
    expect(footer).toContain('avgShort')
    expect(footer).toContain('—')
  })

  it('shows tok/s in the overview cards, recent requests and the daily activity speed graph', () => {
    const state = makeState()
    const client = fakeClient(state)
    const page = renderToStaticMarkup(
      <PluginPage client={client} t={t} initialRange="30d" initialReport={state.analytics} />,
    )
    // Average tok/s card follows Energy and Cache hit rate, with peak/low in the subcaption.
    expect(page.indexOf('kpiCache')).toBeGreaterThan(page.indexOf('kpiEnergy'))
    expect(page.indexOf('kpiTokPerSec')).toBeGreaterThan(page.indexOf('kpiCache'))
    expect(page).toContain('kpiTokPerSec')
    expect(page).toContain('kpiPeakLow')
    expect(page).toContain('338 tok/s')
    // Recent requests include a per-request tok/s column.
    expect(page).toContain('columnTokPerSec')
    expect(page).toContain('476 tok/s')
    // The Daily activity metric switcher gains a Tok/s view.
    expect(page).toContain('metricTokPerSec')

    const speed = renderToStaticMarkup(
      <PluginPage client={client} t={t} initialRange="30d" initialReport={state.analytics} initialMetric="speed" />,
    )
    expect(speed).toContain('aria-label="dailyActivity — metricTokPerSec"')
    expect(speed.match(/nw-legend-swatch--peak/g)?.length).toBe(1)
    expect(speed.match(/nw-legend-swatch--avg/g)?.length).toBe(1)
    expect(speed.match(/nw-legend-swatch--low/g)?.length).toBe(1)
    expect(speed).toContain('speedPeak')
    expect(speed).toContain('speedAverage')
    expect(speed).toContain('speedLow')
    expect(speed).toContain('476 tok/s')
    expect(speed).toContain('200 tok/s')
  })

  it('shows an empty-account state gracefully', () => {
    const state = makeState({ accounts: [] })
    state.accounts = []
    const client = fakeClient(state)
    const overview = renderToStaticMarkup(<OverviewTab client={client} t={t} state={state} writable />)
    expect(overview).toContain('noAccounts')
    const sidebar = renderToStaticMarkup(<SidebarCard client={client} t={t} wide />)
    expect(sidebar).toContain('noAccountTitle')
    const directory = { subscribe: () => () => {}, getSnapshot: () => ({ current: { provider: 'neuralwatt', model: 'deepseek-v4.1-flash' }, pending: null, status: 'ready' }) }
    const pill = renderToStaticMarkup(<ComposerUsage client={client} t={t} sessionId="s1" directory={directory} />)
    expect(pill).toContain('pillSetup')
  })
})
