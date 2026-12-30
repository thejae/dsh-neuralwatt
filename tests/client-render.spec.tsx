import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { SettingsSection } from '../src/client/SettingsSection.tsx'
import { SidebarCard, TrendTab } from '../src/client/SidebarCard.tsx'
import { ComposerUsage } from '../src/client/ComposerUsage.tsx'
import { QuotaPopoverBody } from '../src/client/QuotaPopover.tsx'
import { PluginPage, nextRecentSort, sortRecentRequests } from '../src/client/PluginPage.tsx'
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
    // End-to-end 476 tok/s and 200 tok/s; decode-only (TTFT excluded) 571 tok/s and 227 tok/s.
    { at: now - 60_000, accountId: 'acc1', accountName: 'Main Account', model: 'deepseek-v4.1-flash', inputTokens: 40_000, outputTokens: 2_000, cachedTokens: 60_000, costUsd: 0.0132, energyKwh: 0.0005, durationMs: 4200, ttftMs: 700, decodeMs: 3500 },
    { at: now - 2 * 86_400_000, accountId: 'acc1', accountName: 'Main Account', model: 'deepseek-v4.1-flash', inputTokens: 10_000, outputTokens: 500, cachedTokens: 5_000, costUsd: 0.002, energyKwh: 0.0001, durationMs: 2500, ttftMs: 300, decodeMs: 2200 },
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
    expect(appearance).toContain('sidebarViewLabel')
    expect(appearance).toContain('barsSection')
    expect(appearance).toContain('barberShopBars')
    expect(appearance).toContain('barberShopBarsPlain')
    expect(appearance).not.toContain('barsPreviewLabel')
    expect(appearance).not.toContain('aria-label="barberShopBars"')
    expect(appearance.match(/class="nw-theme-card nw-bar-style-card"/g)?.length).toBe(2)
    expect(appearance.match(/class="nw-view-preview nw-bar-preview nw-root"/g)?.length).toBe(2)
    expect(appearance).toContain('data-nw-bars-preview="hatched"')
    expect(appearance).toContain('data-nw-bars-preview="solid"')
    expect(appearance).toContain('data-nw-bars="hatched"')
    expect(appearance).toContain('role="radio" aria-checked="true" class="nw-theme-card nw-bar-style-card"')
    for (const mode of ['modeAuto', 'modeAlways', 'modeOff']) expect(appearance).toContain(mode)
    for (const theme of ['themeSection', 'themeNeuralwatt', 'themeHarness', 'themePreviewPeriod', 'themePreviewPill']) expect(appearance).toContain(theme)
    expect(appearance.match(/class="nw-theme-card"/g)?.length).toBe(2)
    expect(appearance.match(/class="nw-theme-preview nw-root"/g)?.length).toBe(2)
    expect(appearance.match(/class="nw-theme-card nw-view-card"/g)?.length).toBe(3)
    expect(appearance.match(/class="nw-view-preview nw-root"/g)?.length).toBe(3)
    for (const view of ['expanded', 'compact', 'minimal']) {
      expect(appearance).toContain(`data-nw-view="${view}"`)
      expect(appearance).toContain(`sidebarView${view[0]!.toUpperCase()}${view.slice(1)}`)
    }
    expect(appearance).toContain('data-nw-theme="harness"')
    expect(appearance).toContain('data-nw-theme="neuralwatt"')
    expect(appearance).toContain('aria-checked="true"')
    // The selected radio cards stay enabled-looking (not dimmed by :disabled).
    expect(appearance).not.toMatch(/role="radio" aria-checked="true"[^>]*\bdisabled\b/)
    // One selected theme card, one selected usage-visibility card, one selected sidebar view and one selected bar style.
    expect(appearance.match(/role="radio" aria-checked="true"/g)?.length).toBe(4)

    const compactState = makeState({ sidebarView: 'compact' })
    const compactAppearance = renderToStaticMarkup(<AppearanceTab {...{ client: fakeClient(compactState), t, state: compactState, writable: true }} />)
    const checkedViewStart = compactAppearance.indexOf('role="radio" aria-checked="true" class="nw-theme-card nw-view-card"')
    expect(checkedViewStart).toBeGreaterThan(0)
    const checkedView = compactAppearance.slice(checkedViewStart, compactAppearance.indexOf('</button>', checkedViewStart))
    expect(checkedView).toContain('sidebarViewCompact')
    expect(checkedView).toContain('data-nw-view="compact"')

    const solidState = makeState({ barberShopBars: false })
    const solidAppearance = renderToStaticMarkup(<AppearanceTab {...{ client: fakeClient(solidState), t, state: solidState, writable: true }} />)
    const checkedBarsStart = solidAppearance.indexOf('role="radio" aria-checked="true" class="nw-theme-card nw-bar-style-card"')
    expect(checkedBarsStart).toBeGreaterThan(0)
    const checkedBars = solidAppearance.slice(checkedBarsStart, solidAppearance.indexOf('</button>', checkedBarsStart))
    expect(checkedBars).toContain('barberShopBarsPlain')
    expect(checkedBars).toContain('data-nw-bars="solid"')
    expect(checkedBars).toContain('data-nw-bars-preview="solid"')

    const advanced = renderToStaticMarkup(<AdvancedTab {...props} />)
    for (const label of ['gatewayUrl', 'proxyLabel', 'refreshMinutes', 'streamIdleTimeout', 'requestPrepTimeout', 'requestTimeout', 'retryMode', 'maxRetries', 'maxRetryDelay']) {
      expect(advanced).toContain(label)
    }
    // The Transport selector is hidden for now while Neuralwatt only offers HTTP SSE.
    expect(advanced).not.toContain('transportLabel')
    expect(advanced).not.toContain('transportWebsocket')
    expect(advanced).not.toContain('transportHttp')
    expect(advanced).toContain('https://api.neuralwatt.com/v1')
    expect(advanced).toContain('value="300000"')
    expect(advanced).toContain('value="1800000"')
  })

  it('hatches unfilled usage bars on every surface by default and only when enabled', () => {
    const off = makeState({ barberShopBars: false })
    const on = makeState()
    const offClient = fakeClient(off)
    const onClient = fakeClient(on)

    const offSettings = renderToStaticMarkup(<SettingsSection client={offClient} t={t} initialTab="appearance" />)
    expect(offSettings).toMatch(/^<div class="nw-root" data-nw-scheme="dark" data-nw-theme="neuralwatt">/)
    // Only the hatched option's own preview carries the hatch; applied surfaces stay solid.
    expect(offSettings.match(/data-nw-bars="hatched"/g)?.length).toBe(1)
    expect(offSettings).toContain('data-nw-bars-preview="solid"')
    expect(offSettings).not.toContain('aria-label="barberShopBars"')
    const settings = renderToStaticMarkup(<SettingsSection client={onClient} t={t} initialTab="appearance" />)
    expect(settings).toContain('data-nw-bars="hatched"')
    // The setting root plus the theme, sidebar-view and selected bar-style previews carry the hatch.
    expect(settings.match(/data-nw-bars="hatched"/g)?.length).toBe(7)
    expect(settings).toContain('role="radio" aria-checked="true" class="nw-theme-card nw-bar-style-card"')
    expect(settings).toContain('class="nw-bar nw-bar--lg"')

    const sidebar = renderToStaticMarkup(<SidebarCard client={onClient} t={t} wide />)
    expect(sidebar).toContain('data-nw-bars="hatched"')
    const directory = { subscribe: () => () => {}, getSnapshot: () => ({ current: { provider: 'neuralwatt', model: 'deepseek-v4.1-flash' }, pending: null, status: 'ready' }) }
    const pill = renderToStaticMarkup(<ComposerUsage client={onClient} t={t} sessionId="s1" directory={directory} />)
    expect(pill).toContain('data-nw-bars="hatched"')
    const page = renderToStaticMarkup(<PluginPage client={onClient} t={t} />)
    expect(page).toContain('data-nw-bars="hatched"')

    // Track colours and stripes match the Neuralwatt portal's pricing bars.
    expect(PLUGIN_CSS).toContain('--nw-bar-hatch: hsla(50, 60%, 98%, 0.16)')
    expect(PLUGIN_CSS).toContain('--nw-bar-hatch-gap: hsla(50, 60%, 98%, 0.05)')
    expect(PLUGIN_CSS).toContain('--nw-bar-edge: hsla(50, 60%, 98%, 0.22)')
    expect(PLUGIN_CSS).toContain('background: repeating-linear-gradient(135deg, var(--nw-bar-hatch) 0 2px, var(--nw-bar-hatch-gap) 2px 7px)')
    expect(PLUGIN_CSS).toMatch(/\.nw-root\[data-nw-bars="hatched"\] \.nw-bar,\s*\.nw-root\[data-nw-bars="hatched"\] \.nw-pill__track/)
    // The solid option's preview must stay plain even inside a hatched settings root.
    const hatchRule = PLUGIN_CSS.indexOf('.nw-root[data-nw-bars="hatched"] .nw-bar')
    const solidRule = PLUGIN_CSS.indexOf('.nw-root[data-nw-bars="solid"] .nw-bar')
    expect(hatchRule).toBeGreaterThanOrEqual(0)
    expect(solidRule).toBeGreaterThan(hatchRule)
    expect(PLUGIN_CSS).toContain('.nw-root[data-nw-bars="solid"] .nw-pill__track')
  })

  it('keeps quota bars at their intrinsic height inside stretched metric rows', () => {
    // Grid rows equalise the height of their metrics; the bar must not absorb that extra space.
    expect(PLUGIN_CSS).toContain('.nw-bar { position: relative; height: 6px; border-radius: 999px; background: var(--nw-track); overflow: hidden; flex: 1 1 auto; min-width: 24px; }')
    expect(PLUGIN_CSS).toContain('.nw-quota-row > .nw-bar { flex: 0 0 auto; }')
  })

  it('scrolls the quota popover vertically without exposing a horizontal scrollbar', () => {
    const popover = PLUGIN_CSS.match(/\.nw-pop\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(popover).toMatch(/overflow-y:\s*auto/)
    expect(popover).toMatch(/overflow-x:\s*hidden/)
    expect(popover).not.toMatch(/overflow:\s*auto/)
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

  it('renders the model filter in the dashboard toolbar and labels the selection', () => {
    const state = makeState()
    const client = fakeClient(state)
    const page = renderToStaticMarkup(
      <PluginPage client={client} t={t} initialRange="30d" initialReport={state.analytics} />,
    )
    expect(page).toContain('aria-label="modelFilter"')
    expect(page).toContain('nw-model-filter__label">allModels<')
    // The model filter sits beside the account filter, before the range control.
    expect(page.indexOf('aria-label="accountFilter"')).toBeLessThan(page.indexOf('aria-label="modelFilter"'))
    expect(page.indexOf('aria-label="modelFilter"')).toBeLessThan(page.indexOf('class="nw-seg"'))

    const now = Date.now()
    const analytics = buildAnalytics([
      { at: now - 60_000, accountId: 'acc1', accountName: 'Main Account', model: 'deepseek-v4.1-flash', inputTokens: 10, outputTokens: 1, cachedTokens: 0, costUsd: 0.1, energyKwh: 0.001 },
      { at: now - 60_000, accountId: 'acc1', accountName: 'Main Account', model: 'glm-5.3', inputTokens: 20, outputTokens: 2, cachedTokens: 0, costUsd: 0.2, energyKwh: 0.002 },
    ], { range: '30d', now })
    const one = renderToStaticMarkup(
      <PluginPage client={client} t={t} initialRange="30d" initialReport={analytics} initialModels={['deepseek-v4.1-flash']} />,
    )
    expect(one).toContain('nw-model-filter__label">deepseek-v4.1-flash<')
    const two = renderToStaticMarkup(
      <PluginPage client={client} t={t} initialRange="30d" initialReport={analytics} initialModels={['deepseek-v4.1-flash', 'glm-5.3']} />,
    )
    expect(two).toContain('nw-model-filter__label">modelsSelected:{&quot;count&quot;:2}<')
  })

  it('renders the quota trajectory panel with per-account forecast lines', () => {
    const state = makeState()
    const client = fakeClient(state)
    const page = renderToStaticMarkup(
      <PluginPage client={client} t={t} initialRange="30d" initialReport={state.analytics} />,
    )
    expect(page).toContain('aria-label="quotaTrajectory"')
    expect(page).toContain('quotaTrajectoryHint:{&quot;range&quot;:&quot;range30&quot;}')
    expect(page).toContain('trajectoryUsage')
    expect(page).toContain('trajectoryForecast')
    expect(page).toContain('trajectoryLimit')
    expect(page).toContain('stroke-dasharray="4 4"')
    expect(page).toMatch(/nw-trajectory-legend__name">Main Account</)
    expect(page).toContain('nw-trajectory-swatch__usage')
    expect(page).toContain('nw-trajectory-swatch__forecast')
    expect(page.indexOf('aria-label="quotaTrajectory"')).toBeLessThan(page.indexOf('aria-label="dailyActivity"'))

    const multi = makeState()
    multi.accounts[1]!.quota = {
      fetchedAt: Date.now(),
      balance: { creditsRemainingUsd: 40, totalCreditsUsd: 50, creditsUsedUsd: 10 },
      usage: null, subscription: null, dailyFreeEnergy: null, key: null,
    }
    multi.accounts[1]!.quotaSummary = summarizeQuota(multi.accounts[1]!.quota)
    const two = renderToStaticMarkup(
      <PluginPage client={fakeClient(multi)} t={t} initialRange="30d" initialReport={multi.analytics} />,
    )
    expect(two.match(/nw-trajectory-legend__name/g)?.length).toBe(2)
    expect(two).toContain('Backup')
  })

  it('renders the sidebar footer and one clickable quota group according to the saved account count', () => {
    const state = makeState()
    const two = renderToStaticMarkup(<SidebarCard client={fakeClient(state)} t={t} wide />)
    expect(two.startsWith('<div class="nw-root nw-sidebar-root" data-nw-scheme="dark" data-nw-theme="neuralwatt" data-nw-bars="hatched">')).toBe(true)
    expect(two).toContain('<div class="nw-sidebar">')
    expect(two).toContain('<div class="nw-sidebar__tabs">')
    expect(two).not.toContain('usageDashboardLink')
    expect(two.match(/nw-sidebar__foot/g)?.length).toBe(1)
    const foot = two.slice(two.indexOf('nw-sidebar__foot'))
    expect(foot).toContain('updated:')
    expect(foot).toContain('class="nw-updated"')
    expect(foot).toContain('class="nw-foot-rate nw-num"')
    // Footer shows only the median decode TPS number (with a hover tooltip), not end-to-end tok/s.
    expect(foot).not.toContain('tpsDecodeShort')
    expect(foot).toContain('decodeTokPerSecHint')
    expect(foot).toContain('399 tok/s')
    expect(foot).not.toContain('338 tok/s')
    expect(two).toContain('<span class="nw-foot-rate nw-num" title="decodeTokPerSecHint">399 tok/s</span>')
    expect(foot).toContain('poolSummary')
    // Updated time appears once, after the metric rows, inside the footer.
    expect(two.match(/updated:/g)?.length).toBe(1)
    expect(two.indexOf('updated:')).toBeGreaterThan(two.indexOf('nw-sidebar__foot'))
    // The whole quota group, from the first allowance row through Credits, is one button opening the dashboard.
    expect(two.match(/nw-quota-group--clickable/g)?.length).toBe(1)
    expect(two).not.toContain('nw-quota-row--clickable')
    const groupStart = two.indexOf('nw-quota-group--clickable')
    expect(two.slice(0, groupStart)).toContain('<button type="button" class="nw-quota-group ')
    const group = two.slice(groupStart, two.indexOf('</button>', groupStart))
    expect(group).toContain('aria-label="openDashboardAria"')
    expect(group).toContain('title="openDashboardAria"')
    expect(group.indexOf('Period allowance')).toBeGreaterThan(0)
    expect(group).toContain('Daily free energy')
    expect(group).toContain('Credits')
    expect(two.match(/class="nw-quota-row"/g)?.length).toBe(3)
    // Every metric row carries the same disclosure chevron, since the whole group is clickable.
    expect(group.match(/nw-quota-row__chevron/g)?.length).toBe(3)

    const singleState = makeState()
    singleState.accounts = [singleState.accounts[0]!]
    const single = renderToStaticMarkup(<SidebarCard client={fakeClient(singleState)} t={t} wide />)
    expect(single).not.toContain('poolSummary')
    expect(single.match(/updated:/g)?.length).toBe(1)
    expect(single).toContain('nw-sidebar__foot')
    expect(single.match(/nw-quota-group--clickable/g)?.length).toBe(1)
    expect(single).toContain('aria-label="openDashboardAria"')
    // The card and its root fill the host sidebar width and adapt to narrow columns.
    expect(PLUGIN_CSS).toMatch(/\.nw-sidebar-root\s*\{[^}]*width:\s*100%/)
    expect(PLUGIN_CSS).toMatch(/\.nw-sidebar\s*\{[^}]*width:\s*100%/)
    expect(PLUGIN_CSS).toMatch(/\.nw-sidebar\s*\{[^}]*min-width:\s*0/)
    expect(PLUGIN_CSS).toContain('container-type: inline-size')
    expect(PLUGIN_CSS).toContain('@container (max-width: 250px)')
  })

  it('dims the sidebar quota while cached data awaits a live refresh', () => {
    const state = makeState()
    const live = renderToStaticMarkup(<SidebarCard client={fakeClient(state)} t={t} wide />)
    expect(live).not.toContain('nw-sidebar__cache-note')
    expect(live).not.toContain('nw-quota-view--cached')
    expect(live).not.toContain('showingCachedQuota')
    expect(live).not.toContain('data-nw-cached')

    state.accounts[0] = { ...state.accounts[0]!, quotaStale: true }
    const stale = renderToStaticMarkup(<SidebarCard client={fakeClient(state)} t={t} wide />)
    // The cached values are already on screen, dimmed, with a calm status note.
    for (const text of ['Period allowance', 'Daily free energy', 'Credits']) expect(stale).toContain(text)
    expect(stale).toContain('<div class="nw-sidebar__cache-note" role="status"><span class="nw-spinner" aria-hidden="true"></span><span>showingCachedQuota</span></div>')
    expect(stale).toContain('<div class="nw-quota-view nw-quota-view--cached" data-nw-cached="true">')
    expect(stale.indexOf('nw-sidebar__cache-note')).toBeLessThan(stale.indexOf('nw-quota-view--cached'))
    expect(stale.indexOf('nw-quota-view--cached')).toBeLessThan(stale.indexOf('nw-quota-group--clickable'))
    expect(stale).toContain('nw-quota-group--clickable')

    // A stale flag without any cached metrics still shows the normal loading state.
    const pending = makeState()
    pending.accounts[0] = { ...pending.accounts[0]!, quota: null, quotaSummary: null, quotaStale: true }
    const loading = renderToStaticMarkup(<SidebarCard client={fakeClient(pending)} t={t} wide />)
    expect(loading).not.toContain('showingCachedQuota')
    expect(loading).not.toContain('nw-quota-view--cached')
    expect(loading).toContain('quotaLoading')

    // Dimming is a smooth, reduced-opacity cue in the sidebar body.
    expect(PLUGIN_CSS).toContain('.nw-quota-view { transition: opacity 160ms ease; }')
    expect(PLUGIN_CSS).toContain('.nw-quota-view--cached { opacity: 0.5; }')
    expect(PLUGIN_CSS).toContain('.nw-sidebar__cache-note { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; color: var(--nw-fg3); font-size: 11.5px; line-height: 1.4; }')
  })

  it('renders compact and minimal sidebar layouts with less information', () => {
    const compact = renderToStaticMarkup(<SidebarCard client={fakeClient(makeState({ sidebarView: 'compact' }))} t={t} wide />)
    expect(compact).toContain('data-nw-view="compact"')
    expect(compact).toContain('class="nw-sidebar nw-sidebar--compact"')
    expect(compact).toContain('Period allowance')
    expect(compact).toContain('Daily free energy')
    expect(compact).not.toContain('Credits')
    expect(compact).not.toContain('nw-sidebar__tabs')
    expect(compact).not.toContain('nw-sidebar__foot')
    expect(compact).not.toContain('updated:')
    expect(compact.match(/nw-compact-row__bar/g)?.length).toBe(2)
    expect(compact.match(/role="progressbar"/g)?.length).toBe(2)
    expect(compact).toContain('aria-label="openDashboardAria: Main Account, Period allowance 70%, Daily free energy 28%"')
    expect(compact).toContain('aria-label="refreshQuotas"')

    const compactStaleState = makeState({ sidebarView: 'compact' })
    compactStaleState.accounts[0] = { ...compactStaleState.accounts[0]!, quotaStale: true }
    const compactStale = renderToStaticMarkup(<SidebarCard client={fakeClient(compactStaleState)} t={t} wide />)
    expect(compactStale).toContain('nw-sidebar__cache-note nw-sidebar__cache-note--compact')
    expect(compactStale).toContain('showingCachedQuota')
    expect(compactStale).toContain('nw-compact-quota nw-quota-view--cached')
    expect(compactStale).toContain('data-nw-cached="true"')

    const minimal = renderToStaticMarkup(<SidebarCard client={fakeClient(makeState({ sidebarView: 'minimal' }))} t={t} wide />)
    expect(minimal).toContain('data-nw-view="minimal"')
    expect(minimal).toContain('nw-sidebar-root--minimal')
    expect(minimal).toContain('class="nw-sidebar-pill"')
    expect(minimal).toContain('nw-sidebar-pill__mark')
    expect(minimal).toContain('nw-sidebar-pill__bar')
    expect(minimal).toContain('nw-sidebar-pill__pct')
    expect(minimal).toMatch(/nw-sidebar-pill__pct nw-num">\d+(?:\.\d+)?%</)
    expect(minimal).not.toContain('class="nw-sidebar"')
    expect(minimal).not.toContain('nw-sidebar__tabs')
    expect(minimal).not.toContain('nw-sidebar__foot')
    expect(minimal).not.toContain('nw-compact-row')
    expect(minimal).toContain('aria-label="openDashboardAria: Main Account, Period allowance 70%"')
    // The minimal pill spans the sidebar and its quota bar fills the remaining width.
    expect(PLUGIN_CSS).toMatch(/\.nw-sidebar-root--minimal\s*\{[^}]*align-items:\s*stretch/)
    expect(PLUGIN_CSS).toMatch(/\.nw-sidebar-pill\s*\{[^}]*width:\s*100%/)
    expect(PLUGIN_CSS).toMatch(/\.nw-sidebar-pill\s*\{[^}]*min-width:\s*0/)
    expect(PLUGIN_CSS).toMatch(/\.nw-sidebar-pill__bar\s*\{[^}]*flex:\s*1 1 auto[^}]*width:\s*auto/)
    expect(PLUGIN_CSS).not.toMatch(/\.nw-view-preview__pill \.nw-sidebar-pill__bar\s*\{[^}]*width:\s*52px/)

    const minimalStaleState = makeState({ sidebarView: 'minimal' })
    minimalStaleState.accounts[0] = { ...minimalStaleState.accounts[0]!, quotaStale: true }
    const minimalStale = renderToStaticMarkup(<SidebarCard client={fakeClient(minimalStaleState)} t={t} wide />)
    expect(minimalStale).toContain('nw-sidebar-pill nw-sidebar-pill--cached')
    expect(minimalStale).toContain('data-nw-cached="true"')
    expect(minimalStale).toContain('showingCachedQuota')

    // The view prop overrides the saved layout, which also drives the settings previews.
    const override = renderToStaticMarkup(<SidebarCard client={fakeClient(makeState({ sidebarView: 'expanded' }))} t={t} wide view="minimal" />)
    expect(override).toContain('data-nw-view="minimal"')
    expect(override).not.toContain('nw-sidebar__tabs')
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
        t={t} now={Date.now()} decodeTokensPerSecond={state.analytics.totals.medianDecodeTokensPerSecond} onPin={() => {}} onRefresh={() => {}} onOpenDashboard={() => {}}
      />,
    )
    expect(html).not.toContain('sessionAccount')
    expect(html).not.toContain('perChatHint')
    expect(html).not.toContain('nw-pop__section')
    expect(html).not.toContain('liveQuota')
    // The updated time appears once, and inside the footer beside the TPS number.
    expect(html.match(/updated:/g)?.length).toBe(1)
    const footer = html.slice(html.indexOf('nw-pop__foot'))
    expect(footer).toContain('updated:')
    expect(footer).toContain('class="nw-updated"')
    expect(footer).toContain('class="nw-foot-rate nw-num"')
    expect(footer).not.toContain('tpsDecodeShort')
    expect(footer).toContain('decodeTokPerSecHint')
    expect(footer).toContain('399 tok/s')
    expect(html).toContain('<span class="nw-foot-rate nw-num" title="decodeTokPerSecHint">399 tok/s</span>')
    expect(html).not.toContain('usageDashboard')
    // One clickable button wraps all metric rows and opens the dashboard.
    expect(html.match(/nw-quota-group--clickable/g)?.length).toBe(1)
    expect(html).not.toContain('nw-quota-row--clickable')
    const groupStart = html.indexOf('nw-quota-group--clickable')
    expect(html.slice(0, groupStart)).toContain('<button type="button" class="nw-quota-group ')
    const group = html.slice(groupStart, html.indexOf('</button>', groupStart))
    expect(group).toContain('aria-label="openDashboardAria"')
    expect(group).toContain('title="openDashboardAria"')
    expect(group.indexOf('Period allowance')).toBeGreaterThan(0)
    expect(group.indexOf('Credits')).toBeGreaterThan(0)
    expect(html.match(/class="nw-quota-row"/g)?.length).toBe(3)
    expect(group.match(/nw-quota-row__chevron/g)?.length).toBe(3)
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
        t={t} now={Date.now()} decodeTokensPerSecond={state.analytics.totals.medianDecodeTokensPerSecond} onPin={() => {}} onRefresh={() => {}} onOpenDashboard={() => {}}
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
        t={t} now={Date.now()} decodeTokensPerSecond={null} onPin={() => {}} onRefresh={() => {}} onOpenDashboard={() => {}}
      />,
    )
    const footer = html.slice(html.indexOf('nw-pop__foot'))
    expect(footer).toContain('liveQuota')
    expect(footer).not.toContain('updated:')
    expect(footer).not.toContain('tpsDecodeShort')
    expect(footer).toContain('decodeTokPerSecHint')
    expect(footer).toContain('—')
  })

  it('shows end-to-end and decode tok/s in the overview cards, recent requests and the daily activity graphs', () => {
    const state = makeState()
    const client = fakeClient(state)
    const page = renderToStaticMarkup(
      <PluginPage client={client} t={t} initialRange="30d" initialReport={state.analytics} />,
    )
    // Median end-to-end tok/s card follows Energy and Cache hit rate, with peak/low in the subcaption.
    expect(page.indexOf('kpiCache')).toBeGreaterThan(page.indexOf('kpiEnergy'))
    expect(page.indexOf('kpiTokPerSec')).toBeGreaterThan(page.indexOf('kpiCache'))
    expect(page.indexOf('kpiTpsDecode')).toBeGreaterThan(page.indexOf('kpiTokPerSec'))
    expect(page).toContain('kpiTokPerSec')
    expect(page).toContain('kpiTpsDecode')
    expect(page).toContain('kpiPeakLow')
    expect(page).toContain('338 tok/s')
    expect(page).toContain('399 tok/s')
    expect(page).toContain('title="tokPerSecHint"')
    expect(page).toContain('title="decodeTokPerSecHint"')
    // Recent requests include a per-request tok/s column.
    expect(page).toContain('columnTokPerSec')
    expect(page).toContain('476 tok/s')
    // ...and a decode TPS column (2000 output tokens over a 3.5 s window).
    expect(page).toContain('columnTpsDecode')
    expect(page).toContain('571 tok/s')
    expect(page).toContain('227 tok/s')
    // Every Recent requests header toggles sorting; Time starts newest first.
    expect(page.match(/class="nw-sort"/g)?.length).toBe(9)
    expect(page).toContain('aria-sort="descending"')
    expect(page.match(/aria-sort="none"/g)?.length).toBe(8)
    // The Daily activity metric switcher gains end-to-end and decode throughput views.
    expect(page).toContain('metricTokPerSec')
    expect(page).toContain('metricTpsDecode')

    const chartOf = (markup: string): string => {
      const labelAt = markup.indexOf('aria-label="dailyActivity —')
      const start = markup.lastIndexOf('<svg', labelAt)
      return markup.slice(start, markup.indexOf('</svg>', labelAt) + '</svg>'.length)
    }
    const barWidths = (markup: string): string[] => [...chartOf(markup).matchAll(/<rect x="[^"]+" y="[^"]+" width="([^"]+)" height="[^"]+" rx=/g)].map(match => match[1]!)
    const rateBands = (chart: string): { band: string; width: string; top: string }[] => [
      ...chart.matchAll(/<rect class="nw-chart__rate-band" data-band="(peak|median|low)" x="[^"]+" y="([^"]+)" width="([^"]+)" height="[^"]+"/g),
    ].map(match => ({ band: match[1]!, top: match[2]!, width: match[3]! }))
    const rateLabels = (chart: string): { band: string; y: string; text: string }[] => [
      ...chart.matchAll(/<text class="nw-chart__rate-label[^"]*" data-band="(peak|median|low)" x="[^"]+" y="([^"]+)"[^>]*>([^<]+)<\/text>/g),
    ].map(match => ({ band: match[1]!, y: match[2]!, text: match[3]! }))

    const speed = renderToStaticMarkup(
      <PluginPage client={client} t={t} initialRange="30d" initialReport={state.analytics} initialMetric="speed" />,
    )
    const speedChart = chartOf(speed)
    expect(speed).toContain('aria-label="dailyActivity — metricTokPerSec"')
    // Throughput uses a stacked peak/median/low range bar per bucket, with the
    // three values printed inside the bar. No separate range lines or point markers.
    expect(speed).toContain('nw-legend-swatch--peak')
    expect(speed).toContain('nw-legend-swatch--median')
    expect(speed).toContain('nw-legend-swatch--low')
    expect(speedChart).not.toContain('<circle')
    expect(speedChart).not.toContain('<path')
    expect(speedChart).not.toContain('stroke-dasharray="3 3"')
    expect(speedChart.match(/<rect x=/g)?.length).toBeGreaterThan(0)
    // One bar per populated bucket in the shared fixture, each with three bands and labels.
    expect(rateBands(speedChart).map(band => band.band)).toEqual(['low', 'median', 'peak', 'low', 'median', 'peak'])
    expect(rateLabels(speedChart).map(label => `${label.band}:${label.text}`)).toEqual([
      'peak:200', 'median:200', 'low:200', 'peak:476', 'median:476', 'low:476',
    ])
    // The hover tooltip still repeats that bucket's peak/median/low.
    expect(speedChart).toContain('speedPeak')
    expect(speedChart).toContain('speedMedian')
    expect(speedChart).toContain('speedLow')
    expect(speedChart).toContain('476 tok/s')
    expect(speedChart).toContain('200 tok/s')
    expect(speedChart).toContain('speedPeak 476 tok/s · speedMedian 476 tok/s · speedLow 476 tok/s')
    expect(speedChart).toContain('speedPeak 200 tok/s · speedMedian 200 tok/s · speedLow 200 tok/s')

    const decode = renderToStaticMarkup(
      <PluginPage client={client} t={t} initialRange="30d" initialReport={state.analytics} initialMetric="decode" />,
    )
    const decodeChart = chartOf(decode)
    expect(decode).toContain('aria-label="dailyActivity — metricTpsDecode"')
    expect(decodeChart).toContain('speedPeak 571 tok/s · speedMedian 571 tok/s · speedLow 571 tok/s')
    expect(decodeChart).toContain('speedPeak 227 tok/s · speedMedian 227 tok/s · speedLow 227 tok/s')
    expect(decode).toContain('nw-legend-swatch--peak')
    expect(decode).toContain('nw-legend-swatch--median')
    expect(decode).toContain('nw-legend-swatch--low')
    expect(decodeChart).not.toContain('<circle')
    expect(decodeChart).not.toContain('<path')
    expect(decodeChart).not.toContain('stroke-dasharray="3 3"')
    expect(rateBands(decodeChart)).toHaveLength(6)
    expect(rateLabels(decodeChart)).toHaveLength(6)
    // Range bars are wider than the token bars so three labels can sit inside
    // them; their width is stable across the two throughput metrics.
    expect(rateBands(speedChart).every(band => band.width === rateBands(speedChart)[0]!.width)).toBe(true)
    expect(rateBands(decodeChart).every(band => band.width === rateBands(speedChart)[0]!.width)).toBe(true)
    expect(rateBands(speedChart)[0]!.width).not.toBe(barWidths(page)[0])
  })

  it('keeps peak, median and low labels on every populated 30-day throughput bar', () => {
    const now = Date.now()
    const records: UsageRecord[] = Array.from({ length: 30 }, (_, day) => ({
      at: now - day * 86_400_000,
      accountId: 'acc1', accountName: 'Main Account', model: 'deepseek-v4.1-flash',
      inputTokens: 0, outputTokens: 100, cachedTokens: 0, costUsd: 0, energyKwh: 0,
      // One tall day sets the scale; the other 29 bars are too short to hold
      // three rows, but must still print their values.
      durationMs: day === 0 ? 100 : day === 1 ? 500 : 10_000,
    }))
    const analytics = buildAnalytics(records, { range: '30d', now })
    const state = { ...makeState(), analytics }
    const page = renderToStaticMarkup(
      <PluginPage client={fakeClient(state)} t={t} initialRange="30d" initialReport={analytics} initialMetric="speed" />,
    )
    const labelAt = page.indexOf('aria-label="dailyActivity —')
    const start = page.lastIndexOf('<svg', labelAt)
    const chart = page.slice(start, page.indexOf('</svg>', labelAt) + '</svg>'.length)
    const bands = [...chart.matchAll(/<rect class="nw-chart__rate-band" data-band="(peak|median|low)"/g)]
    const labels = [...chart.matchAll(/<text class="(nw-chart__rate-label[^"]*)" data-band="(peak|median|low)" x="[^"]+" y="([^"]+)"[^>]*>([^<]+)<\/text>/g)]
      .map(match => ({ className: match[1]!, band: match[2]!, y: Number(match[3]!), text: match[4]! }))
    expect(bands).toHaveLength(90)
    expect(labels).toHaveLength(90)
    expect(labels.every(label => label.y >= 14 && label.y <= 152)).toBe(true)
    const isOutside = (label: { className: string }): boolean => label.className.includes('nw-chart__rate-label--outside')
    // Short bars lift their label stack onto the chart background; those rows
    // need the foreground ink rather than the dark in-band ink.
    expect(labels.slice(0, 3).every(isOutside)).toBe(true)
    // A medium bar keeps its median and low rows inside, moving out only the
    // peak row that no longer fits.
    expect(labels.slice(-6, -3).map(label => [label.band, isOutside(label)])).toEqual([
      ['peak', true], ['median', false], ['low', false],
    ])
    expect(labels.slice(-6, -3).map(label => `${label.band}:${label.text}`)).toEqual(['peak:200', 'median:200', 'low:200'])
    expect(labels.slice(-3).every(label => label.className === 'nw-chart__rate-label')).toBe(true)
    expect(labels.slice(0, 3).map(label => `${label.band}:${label.text}`)).toEqual(['peak:10', 'median:10', 'low:10'])
    expect(labels.slice(-3).map(label => `${label.band}:${label.text}`)).toEqual(['peak:1.0K', 'median:1.0K', 'low:1.0K'])
  })

  it('plots daily cache hit rate on a fixed 0-100% scale', () => {
    const state = makeState()
    const client = fakeClient(state)
    const page = renderToStaticMarkup(
      <PluginPage client={client} t={t} initialRange="30d" initialReport={state.analytics} initialMetric="cache" />,
    )
    // The metric switcher offers the cache hit rate view.
    expect(page).toContain('metricCache')
    expect(page).toContain('aria-label="dailyActivity — metricCache"')
    const labelAt = page.indexOf('aria-label="dailyActivity —')
    const start = page.lastIndexOf('<svg', labelAt)
    const chart = page.slice(start, page.indexOf('</svg>', labelAt) + '</svg>'.length)
    // The axis is always 0-100%, not rescaled to the best day.
    expect(chart).toContain('>0%</text>')
    expect(chart).toContain('>50%</text>')
    expect(chart).toContain('>100%</text>')
    // Fixed fixture: 60% today (60k cached of 100k input) and 33% two days ago
    // (5k cached of 15k input); all other days have no input tokens.
    expect(chart).toContain('60%')
    expect(chart).toContain('33%')
    const heights = [...chart.matchAll(/<rect x="[^"]+" y="[^"]+" width="[^"]+" height="([^"]+)" rx=/g)]
      .map(match => Number(match[1]!))
      .filter(height => height > 0)
    expect(heights).toHaveLength(2)
    // 138 px plot height: 60% -> 82.8 px, 33.3% -> 46 px.
    expect(heights.sort((a, b) => a - b)[0]).toBeCloseTo((5000 / 15000) * 138)
    expect(heights[1]).toBeCloseTo(0.6 * 138)
  })

  it('shows time to first token with median, peak and low in the overview and daily chart', () => {
    const state = makeState()
    const client = fakeClient(state)
    const page = renderToStaticMarkup(
      <PluginPage client={client} t={t} initialRange="30d" initialReport={state.analytics} />,
    )
    expect(page.indexOf('kpiTtft')).toBeGreaterThan(page.indexOf('kpiTpsDecode'))
    expect(page).toContain('500 ms')
    expect(page).toContain('kpiTtftPeakLow')
    expect(page).toContain('700 ms')
    expect(page).toContain('300 ms')
    expect(page).toContain('title="ttftHint"')
    expect(page).toContain('metricTtft')

    const ttft = renderToStaticMarkup(
      <PluginPage client={client} t={t} initialRange="30d" initialReport={state.analytics} initialMetric="ttft" />,
    )
    expect(ttft).toContain('aria-label="dailyActivity — metricTtft"')
    expect(ttft).toContain('nw-legend-swatch--peak')
    const labelAt = ttft.indexOf('aria-label="dailyActivity —')
    const start = ttft.lastIndexOf('<svg', labelAt)
    const chart = ttft.slice(start, ttft.indexOf('</svg>', labelAt) + '</svg>'.length)
    const labels = [...chart.matchAll(/<text class="nw-chart__rate-label[^"]*" data-band="(peak|median|low)" x="[^"]+" y="[^"]+"[^>]*>([^<]+)<\/text>/g)]
      .map(match => `${match[1]}:${match[2]}`)
    expect(labels).toEqual([
      'peak:0.3s', 'median:0.3s', 'low:0.3s', 'peak:0.7s', 'median:0.7s', 'low:0.7s',
    ])
    expect(chart).toContain('speedPeak 700 ms · speedMedian 700 ms · speedLow 700 ms')
    expect(chart).toContain('speedPeak 300 ms · speedMedian 300 ms · speedLow 300 ms')
  })

  it('explains an empty TTFT view when no first-token times were recorded', () => {
    const now = Date.now()
    const records: UsageRecord[] = Array.from({ length: 30 }, (_, day) => ({
      at: now - day * 86_400_000,
      accountId: 'acc1', accountName: 'Main Account', model: 'deepseek-v4.1-flash',
      inputTokens: 10, outputTokens: 10, cachedTokens: 0,
    }))
    const analytics = buildAnalytics(records, { range: '30d', now })
    const state = { ...makeState(), analytics }
    const page = renderToStaticMarkup(
      <PluginPage client={fakeClient(state)} t={t} initialRange="30d" initialReport={analytics} initialMetric="ttft" />,
    )
    expect(page).toContain('noTtftData')
    expect(page).toContain('ttftHint')
    expect(page).not.toContain('aria-label="dailyActivity — metricTtft"')
  })

  it('explains an empty cache hit rate view when no input tokens were recorded', () => {
    const now = Date.now()
    const records: UsageRecord[] = Array.from({ length: 30 }, (_, day) => ({
      at: now - day * 86_400_000,
      accountId: 'acc1', accountName: 'Main Account', model: 'deepseek-v4.1-flash',
      inputTokens: 0, outputTokens: 0, cachedTokens: 0,
    }))
    const analytics = buildAnalytics(records, { range: '30d', now })
    const state = { ...makeState(), analytics }
    const page = renderToStaticMarkup(
      <PluginPage client={fakeClient(state)} t={t} initialRange="30d" initialReport={analytics} initialMetric="cache" />,
    )
    expect(page).toContain('noCacheData')
    expect(page).not.toContain('aria-label="dailyActivity — metricCache"')
  })

  it('prints the day value above every ordinary daily activity bar when it fits', () => {
    const state = makeState()
    const client = fakeClient(state)
    const chartOf = (markup: string): string => {
      const labelAt = markup.indexOf('aria-label="dailyActivity —')
      const start = markup.lastIndexOf('<svg', labelAt)
      return markup.slice(start, markup.indexOf('</svg>', labelAt) + '</svg>'.length)
    }
    const valueLabels = (chart: string): { y: number; text: string }[] => [
      ...chart.matchAll(/<text class="nw-chart__value-label" x="[^"]+" y="([^"]+)"[^>]*>([^<]+)<\/text>/g),
    ].map(match => ({ y: Number(match[1]!), text: match[2]! }))
    const cases: Array<['tokens' | 'cost' | 'energy' | 'requests' | 'cache', string[]]> = [
      ['tokens', ['15.5K', '102K']],
      ['cost', ['$0.002', '$0.01']],
      ['energy', ['0.0001', '0.0005']],
      ['requests', ['1', '1']],
      ['cache', ['33%', '60%']],
    ]
    for (const [metric, expected] of cases) {
      const page = renderToStaticMarkup(
        <PluginPage client={client} t={t} initialRange="30d" initialReport={state.analytics} initialMetric={metric} />,
      )
      const chart = chartOf(page)
      const labels = valueLabels(chart)
      expect(labels.map(label => label.text)).toEqual(expected)
      const bars = [...chart.matchAll(/<rect x="[^"]+" y="([^"]+)" width="[^"]+" height="([^"]+)" rx=/g)]
        .filter(match => Number(match[2]) > 0)
        .map(match => Number(match[1]))
      expect(labels).toHaveLength(bars.length)
      labels.forEach((label, index) => expect(label.y).toBeCloseTo(bars[index]! - 2, 5))
      // Empty days stay unlabelled; every bar keeps its hover tooltip.
      expect(chart.match(/<title>/g)?.length).toBe(30)
    }
    // Ninety-day bars are too narrow for readable labels; the tooltip covers them.
    const now = Date.now()
    const records: UsageRecord[] = [
      { at: now - 60_000, accountId: 'acc1', accountName: 'Main Account', model: 'deepseek-v4.1-flash', inputTokens: 40_000, outputTokens: 2_000, cachedTokens: 60_000, costUsd: 0.0132, energyKwh: 0.0005 },
      { at: now - 2 * 86_400_000, accountId: 'acc1', accountName: 'Main Account', model: 'deepseek-v4.1-flash', inputTokens: 10_000, outputTokens: 500, cachedTokens: 5_000, costUsd: 0.002, energyKwh: 0.0001 },
    ]
    const narrowAnalytics = buildAnalytics(records, { range: '90d', now })
    const narrowState = { ...state, analytics: narrowAnalytics }
    const narrow = renderToStaticMarkup(
      <PluginPage client={fakeClient(narrowState)} t={t} initialRange="90d" initialReport={narrowAnalytics} initialMetric="tokens" />,
    )
    expect(narrow).not.toContain('nw-chart__value-label')
  })

  it('sorts recent requests by every column, keeping missing values last', () => {
    const base = { accountId: 'acc1', inputTokens: 0, outputTokens: 0, cachedTokens: 0 }
    const records: UsageRecord[] = [
      // E2E 50 tok/s, decode 67 tok/s (100 tokens / 1.5 s).
      { ...base, at: 1_000, accountName: 'Beta', model: 'm-b', inputTokens: 500, outputTokens: 100, energyKwh: 0.2, costUsd: 0.03, durationMs: 2_000, decodeMs: 1_500 },
      // Untimed and burst-delivered: no E2E rate, no decode window.
      { ...base, at: 3_000, accountName: 'Alpha', model: 'm-a', inputTokens: 100, outputTokens: 200, costUsd: 0.01 },
      // E2E 50 tok/s, decode 100 tok/s (50 tokens / 0.5 s).
      { ...base, at: 2_000, accountName: 'Gamma', model: 'm-c', inputTokens: 50, outputTokens: 50, energyKwh: 0.1, costUsd: 0.02, durationMs: 1_000, decodeMs: 500 },
    ]
    const times = (sort: Parameters<typeof sortRecentRequests>[1]) => sortRecentRequests(records, sort).map(record => record.at)

    expect(times({ key: 'time', dir: 'desc' })).toEqual([3_000, 2_000, 1_000])
    expect(times({ key: 'time', dir: 'asc' })).toEqual([1_000, 2_000, 3_000])
    expect(times({ key: 'model', dir: 'asc' })).toEqual([3_000, 1_000, 2_000])
    expect(times({ key: 'account', dir: 'asc' })).toEqual([3_000, 1_000, 2_000])
    expect(times({ key: 'tokens', dir: 'desc' })).toEqual([1_000, 3_000, 2_000])
    expect(times({ key: 'energy', dir: 'desc' })).toEqual([1_000, 2_000, 3_000])
    expect(times({ key: 'energy', dir: 'asc' })).toEqual([2_000, 1_000, 3_000])
    expect(times({ key: 'cost', dir: 'asc' })).toEqual([3_000, 2_000, 1_000])
    expect(times({ key: 'latency', dir: 'desc' })).toEqual([1_000, 2_000, 3_000])
    expect(times({ key: 'e2e', dir: 'desc' })).toEqual([1_000, 2_000, 3_000])
    expect(times({ key: 'decode', dir: 'desc' })).toEqual([2_000, 1_000, 3_000])
    expect(times({ key: 'decode', dir: 'asc' })).toEqual([1_000, 2_000, 3_000])

    expect(nextRecentSort({ key: 'time', dir: 'desc' }, 'time')).toEqual({ key: 'time', dir: 'asc' })
    expect(nextRecentSort({ key: 'time', dir: 'desc' }, 'model')).toEqual({ key: 'model', dir: 'asc' })
    expect(nextRecentSort({ key: 'model', dir: 'asc' }, 'decode')).toEqual({ key: 'decode', dir: 'desc' })
  })

  it('keeps throughput value labels legible across light and dark themes', () => {
    expect(PLUGIN_CSS).toMatch(/\.nw-chart__rate-label\s*\{\s*fill:\s*var\(--nw-rate-ink\)/)
    // Harness dark (and light) accents pair with the host's accent-contrast
    // ink; hard-coding white here made the labels disappear on dark themes.
    expect(PLUGIN_CSS).toContain('--nw-rate-ink: var(--nw-accent-contrast);')
    expect(PLUGIN_CSS).not.toContain('--nw-rate-peak-ink: #ffffff')
    const harnessRule = PLUGIN_CSS.match(/\.nw-root\[data-nw-theme="harness"\] \{([\s\S]*?)\n\}/)?.[1] ?? ''
    expect(harnessRule).toContain('--nw-rate-ink: var(--nw-accent-contrast);')
    // Labels lifted above a bar sit on the chart background, so they follow
    // the scheme's foreground instead of the fixed dark band ink.
    expect(PLUGIN_CSS).toMatch(/\.nw-chart__rate-label--outside\s*\{\s*fill:\s*var\(--nw-fg\)/)
    // Ordinary bar value labels also sit on the chart background.
    expect(PLUGIN_CSS).toMatch(/\.nw-chart__value-label\s*\{\s*fill:\s*var\(--nw-fg\)/)
  })

  it('draws throughput values at the same weight as the axis labels', () => {
    expect(PLUGIN_CSS).toMatch(/\.nw-chart text\s*\{[^}]*font-weight:\s*400;/)
    expect(PLUGIN_CSS).not.toMatch(/\.nw-chart__rate-label\s*\{[^}]*font-weight/)
    expect(PLUGIN_CSS).not.toMatch(/\.nw-chart__value-label\s*\{[^}]*font-weight/)
  })

  it('opens the Usage dashboard on the 7-day range by default', () => {
    const state = makeState()
    const page = renderToStaticMarkup(<PluginPage client={fakeClient(state)} t={t} />)
    const rangeGroup = page.match(/<div class="nw-seg" role="group" aria-label="pageTitle">.*?<\/div>/)?.[0] ?? ''
    expect(rangeGroup).toContain('aria-pressed="true">range7</button>')
    expect(rangeGroup).not.toContain('aria-pressed="true">range30</button>')
  })

  it('switches the Usage dashboard default to 30 days once history is older than 10 days', () => {
    const now = Date.now()
    const state = makeState()
    state.analytics = buildAnalytics([
      { at: now - 11 * 86_400_000, accountId: 'acc1', accountName: 'Main Account', model: 'deepseek-v4.1-flash', inputTokens: 10, outputTokens: 5, cachedTokens: 0 },
      { at: now - 60_000, accountId: 'acc1', accountName: 'Main Account', model: 'deepseek-v4.1-flash', inputTokens: 10, outputTokens: 5, cachedTokens: 0 },
    ], { range: '30d', now })
    const page = renderToStaticMarkup(<PluginPage client={fakeClient(state)} t={t} />)
    const rangeGroup = page.match(/<div class="nw-seg" role="group" aria-label="pageTitle">.*?<\/div>/)?.[0] ?? ''
    expect(rangeGroup).toContain('aria-pressed="true">range30</button>')
    expect(rangeGroup).not.toContain('aria-pressed="true">range7</button>')

    const explicit = renderToStaticMarkup(<PluginPage client={fakeClient(state)} t={t} initialRange="7d" initialReport={state.analytics} />)
    const explicitGroup = explicit.match(/<div class="nw-seg" role="group" aria-label="pageTitle">.*?<\/div>/)?.[0] ?? ''
    expect(explicitGroup).toContain('aria-pressed="true">range7</button>')
  })

  it('stacks Live Accounts and Usage by Model at full page width', () => {
    const state = makeState()
    const page = renderToStaticMarkup(
      <PluginPage client={fakeClient(state)} t={t} initialRange="30d" initialReport={state.analytics} />,
    )
    expect(page).toContain('aria-label="modelBreakdown"')
    expect(page).toContain('aria-label="liveAccounts"')
    expect(page).not.toContain('nw-two-col')
    expect(page.indexOf('aria-label="modelBreakdown"')).toBeLessThan(page.indexOf('aria-label="liveAccounts"'))
    // Each panel is a direct child of the page column, so it stretches to the full inner width.
    expect(page).toMatch(/<\/section><section class="nw-card nw-panel" aria-label="modelBreakdown">/)
    expect(page).toMatch(/<\/section><section class="nw-card nw-panel" aria-label="liveAccounts">/)
    expect(PLUGIN_CSS).not.toContain('nw-two-col')
    expect(PLUGIN_CSS).toMatch(/\.nw-page__inner\s*\{[^}]*display:\s*flex[^}]*flex-direction:\s*column/)
    // KPI cards grow to share each line and balance wrapped rows; narrow pages stack them.
    expect(PLUGIN_CSS).toMatch(/\.nw-page__inner\s*\{[^}]*container:\s*nw-page\s*\/\s*inline-size/)
    expect(PLUGIN_CSS).toMatch(/\.nw-kpis\s*\{[^}]*display:\s*flex[^}]*flex-wrap:\s*wrap;\s*flex-wrap:\s*balance/)
    expect(PLUGIN_CSS).toMatch(/\.nw-kpi\s*\{[^}]*flex:\s*1 1 140px/)
    expect(PLUGIN_CSS).toMatch(/@container nw-page \(inline-size < 440px\)\s*\{[^}]*\.nw-kpis\s*\{[^}]*display:\s*grid/)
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

  it('keeps button variant colours above the inherited base button colour', () => {
    // `.nw-root button { color: inherit }` used to outrank `.nw-btn--primary`,
    // painting near-white text on the pale dark-mode primary button.
    expect(PLUGIN_CSS).not.toMatch(/\.nw-root button\s*\{[^}]*\bcolor\s*:/)
    expect(PLUGIN_CSS).toMatch(/\.nw-btn--primary\s*\{[^}]*color:\s*var\(--nw-accent-contrast\)/)
  })
})
