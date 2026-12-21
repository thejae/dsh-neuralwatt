/**
 * Renders the plugin's real React components with fictional sample data into
 * standalone HTML pages for README screenshots.
 *
 * Nothing here connects to a Neuralwatt account or reads the user's profile:
 * every account name, key hint, quota figure and usage record is invented.
 * capture.mjs opens the generated pages in headless Chromium and writes PNGs.
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { SettingsSection } from '../../src/client/SettingsSection.tsx'
import { SidebarCard } from '../../src/client/SidebarCard.tsx'
import { PluginPage } from '../../src/client/PluginPage.tsx'
import { QuotaPopoverBody } from '../../src/client/QuotaPopover.tsx'
import { PLUGIN_CSS } from '../../src/client/styles.ts'
import { en, translate } from '../../src/client/i18n.ts'
import { NeuralwattMark } from '../../src/client/icons.tsx'
import type { NeuralwattClient, Scheme } from '../../src/client/client.ts'
import type {
  AccountView, AnalyticsReport, AppState, ModelInfo, ModelPricing, NeuralwattConfig, QuotaSnapshot, UsageRecord,
} from '../../src/shared/types.ts'
import { DEFAULT_CONFIG } from '../../src/shared/types.ts'
import { buildAnalytics } from '../../src/shared/analytics.ts'
import { estimateCostUsd, normalizeQuota, summarizeQuota } from '../../src/shared/quota.ts'

declare const __NW_VERSION__: string | undefined
const VERSION = typeof __NW_VERSION__ === 'string' ? __NW_VERSION__ : '0.0.0'
const NOW = Date.now()
const HOUR = 3_600_000
const DAY = 86_400_000
const MINUTE = 60_000

const t = ((key: string, params?: Record<string, string | number>) =>
  translate(en as unknown as Record<string, string>, key, params)) as Parameters<typeof SettingsSection>[0]['t']

const FIXED_CLOCK = (() => {
  const d = new Date(NOW)
  d.setHours(15, 16, 0, 0)
  return d.getTime()
})()

// ---------------------------------------------------------------------------
// Fictional accounts and quota
// ---------------------------------------------------------------------------

function makeQuota(opts: {
  remainingUsd: number; totalUsd: number; usedKwh: number; dailyUsedKwh: number; periodDays: number
  lifetimeTokens: number; lifetimeRequests: number; lifetimeCostUsd: number; lifetimeEnergyKwh: number
}): QuotaSnapshot {
  const raw = {
    snapshot_at: new Date(FIXED_CLOCK).toISOString(),
    balance: { credits_remaining_usd: opts.remainingUsd, total_credits_usd: opts.totalUsd, credits_used_usd: opts.totalUsd - opts.remainingUsd, accounting_method: 'energy' },
    usage: {
      lifetime: { cost_usd: opts.lifetimeCostUsd, requests: opts.lifetimeRequests, tokens: opts.lifetimeTokens, energy_kwh: opts.lifetimeEnergyKwh },
      current_month: { cost_usd: opts.lifetimeCostUsd * 0.12, requests: Math.round(opts.lifetimeRequests * 0.14), tokens: Math.round(opts.lifetimeTokens * 0.12), energy_kwh: opts.lifetimeEnergyKwh * 0.12 },
    },
    limits: { overage_limit_usd: null, rate_limit_tier: 'standard' },
    subscription: {
      plan: 'standard', status: 'active', billing_interval: 'month',
      current_period_start: new Date(NOW - 11 * DAY).toISOString(),
      current_period_end: new Date(NOW + opts.periodDays * DAY + 5 * HOUR).toISOString(),
      auto_renew: true, kwh_included: 20, kwh_used: opts.usedKwh, kwh_remaining: 20 - opts.usedKwh, in_overage: false,
    },
    daily_free_energy: {
      kwh_included: 0.15, kwh_used: opts.dailyUsedKwh, kwh_remaining: 0.15 - opts.dailyUsedKwh,
      reset_at: new Date(new Date(NOW).setHours(24, 0, 0, 0)).toISOString(), model_labels: ['DeepSeek-V4.1-Flash'],
    },
    key: { name: 'sample-key', allowance: null },
  }
  return normalizeQuota(raw, FIXED_CLOCK)
}

const mainQuota = makeQuota({ remainingUsd: 42.5, totalUsd: 60, usedKwh: 6.4, dailyUsedKwh: 0.048, periodDays: 12, lifetimeTokens: 86_400_000, lifetimeRequests: 1184, lifetimeCostUsd: 148.2, lifetimeEnergyKwh: 4.32 })
const researchQuota = makeQuota({ remainingUsd: 2.2, totalUsd: 25, usedKwh: 17.2, dailyUsedKwh: 0.112, periodDays: 6, lifetimeTokens: 22_100_000, lifetimeRequests: 412, lifetimeCostUsd: 61.4, lifetimeEnergyKwh: 1.11 })
const teamQuota = makeQuota({ remainingUsd: 31.2, totalUsd: 40, usedKwh: 3.1, dailyUsedKwh: 0.003, periodDays: 19, lifetimeTokens: 9_800_000, lifetimeRequests: 170, lifetimeCostUsd: 24.8, lifetimeEnergyKwh: 0.49 })

const mainAccount: AccountView = {
  id: 'acc-main', name: 'Main Account', ref: 'DSH_NEURALWATT_ACCOUNT_SAMPLE1', enabled: true, configured: true, masked: 'sk-…7Kq2',
  quota: mainQuota, quotaSummary: summarizeQuota(mainQuota), quotaFetchedAt: FIXED_CLOCK, lastUsedAt: NOW - 2 * MINUTE,
}
const researchAccount: AccountView = {
  id: 'acc-research', name: 'Research Pool', ref: 'DSH_NEURALWATT_ACCOUNT_SAMPLE2', enabled: true, configured: true, masked: 'sk-…m4Q9',
  quota: researchQuota, quotaSummary: summarizeQuota(researchQuota), quotaFetchedAt: FIXED_CLOCK, lastUsedAt: NOW - 2 * HOUR,
}
const teamAccount: AccountView = {
  id: 'acc-team', name: 'Team Shared', ref: 'DSH_NEURALWATT_ACCOUNT_SAMPLE3', enabled: false, configured: true, masked: 'sk-…b2X8',
  quota: teamQuota, quotaSummary: summarizeQuota(teamQuota), quotaFetchedAt: FIXED_CLOCK, lastUsedAt: NOW - 3 * DAY,
}

// ---------------------------------------------------------------------------
// Public model catalogue (sample subset)
// ---------------------------------------------------------------------------

interface ModelSpec {
  id: string; name: string; description: string; provider: string; context: number; maxOut?: number
  input: string[]; price: [number, number, number]; efforts: string[]; defaultEffort: string; tier?: 'standard' | 'flex'
}

function makeModel(spec: ModelSpec): ModelInfo {
  const pricing: ModelPricing = {
    inputPerMillion: spec.price[0], outputPerMillion: spec.price[1], cachedInputPerMillion: spec.price[2],
    currency: 'USD', pricingTbd: false, serviceTier: spec.tier === 'flex' ? 'flex' : 'standard',
    flexDiscountMultiplier: spec.tier === 'flex' ? 0.65 : null,
  }
  return {
    id: spec.id, name: spec.name, description: spec.description, providerName: spec.provider,
    contextWindow: spec.context, ...(spec.maxOut ? { maxOutputTokens: spec.maxOut } : {}),
    inputModalities: spec.input, outputModalities: ['text'], pricing,
    capabilities: {
      tools: true, native_tools: true, flex: spec.tier === 'flex' || spec.id !== 'gemma-4-31b', json_mode: true,
      vision: spec.input.includes('image'), audio_input: false, reasoning: true, reasoning_effort: true,
      streaming: true, system_role: true, developer_role: false, hosted_tools: false,
    },
    reasoning: {
      mandatory: false, defaultEnabled: spec.defaultEffort !== 'none', defaultEffort: spec.defaultEffort,
      supportedEfforts: spec.efforts, acceptedEfforts: [...new Set([...spec.efforts, 'medium', 'minimal'])],
    },
    priorityTier: spec.tier ?? 'standard', deprecated: false,
  }
}

const models: ModelInfo[] = [
  makeModel({ id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', provider: 'DeepSeek', context: 1_048_560, maxOut: 393_216, input: ['text', 'image'], price: [0.15, 0.6, 0.015], efforts: ['max', 'xhigh', 'high', 'low', 'none'], defaultEffort: 'high', description: 'DeepSeek V4.1 Flash — MoE with tool calling and adjustable reasoning effort. 1M-token native context.' }),
  makeModel({ id: 'nw-flash', name: 'Neuralwatt Flash', provider: 'DeepSeek', context: 1_048_560, maxOut: 393_216, input: ['text', 'image'], price: [0.15, 0.6, 0.015], efforts: ['max', 'xhigh', 'high', 'low', 'none'], defaultEffort: 'high', description: 'Tracking alias for the current fast model. Behaves like the model it points at: same defaults, same price.' }),
  makeModel({ id: 'glm-5.3', name: 'GLM 5.3', provider: 'ZhipuAI', context: 1_048_560, input: ['text'], price: [1.45, 4.5, 0.145], efforts: ['max', 'high', 'low'], defaultEffort: 'max', description: 'GLM 5.3 (fp8-native), 1M context, strong coding and reasoning.' }),
  makeModel({ id: 'kimi-k3.1-pro', name: 'Kimi K3.1 Pro', provider: 'MoonshotAI', context: 1_048_560, input: ['text', 'image'], price: [2, 10, 0.2], efforts: ['max', 'high', 'medium', 'low', 'none'], defaultEffort: 'max', description: 'Moonshot AI Kimi K3.1 Pro — multimodal, tool calling, graded reasoning, 1M context.' }),
  makeModel({ id: 'qwen-3.8-27b', name: 'Qwen 3.8 27B', provider: 'Qwen', context: 262_128, maxOut: 131_072, input: ['text', 'image'], price: [0.45, 3.2, 0.25], efforts: ['xhigh', 'medium', 'low', 'none'], defaultEffort: 'xhigh', description: 'Qwen3.8 27B — dense vision-language model with MTP speculative decoding and native 262K context.' }),
  makeModel({ id: 'deepseek-v4.1-flash-flex', name: 'DeepSeek V4.1 Flash (flex)', provider: 'DeepSeek', context: 1_048_560, maxOut: 393_216, input: ['text', 'image'], price: [0.0975, 0.39, 0.00975], efforts: ['max', 'xhigh', 'high', 'low', 'none'], defaultEffort: 'high', tier: 'flex', description: 'Discounted async tier. Requests may wait for spare capacity during peak and are billed at a reduced rate.' }),
  makeModel({ id: 'gemma-4-31b', name: 'Gemma 4 31B', provider: 'Google', context: 262_128, maxOut: 16_384, input: ['text', 'image'], price: [0.144, 0.42, 0.0144], efforts: ['max', 'none'], defaultEffort: 'none', description: 'Google Gemma 4 31B — multimodal with tool calling and 262K context.' }),
  makeModel({ id: 'glm-5.3-flash', name: 'GLM-5.3 Flash', provider: 'ZhipuAI', context: 1_048_560, maxOut: 262_144, input: ['text', 'image'], price: [0.15, 0.5, 0.03], efforts: ['max', 'high', 'low'], defaultEffort: 'max', description: 'Fast, reasoning-capable model with native vision and 1M context.' }),
  makeModel({ id: 'qwen4-35b', name: 'Qwen4 35B', provider: 'Qwen', context: 1_048_560, maxOut: 262_144, input: ['text', 'image'], price: [0.06, 0.36, 0.003], efforts: ['xhigh', 'high', 'low', 'none'], defaultEffort: 'high', description: 'Qwen 35B mixture-of-experts model with 3B active parameters, tool calling and adjustable reasoning effort.' }),
]

// ---------------------------------------------------------------------------
// Fictional usage history (30 days)
// ---------------------------------------------------------------------------

function seededRandom(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

function makeRecords(): UsageRecord[] {
  const rand = seededRandom(20261219)
  const byId = new Map(models.map(model => [model.id, model]))
  const mix: Array<[string, number]> = [
    ['deepseek-v4.1-flash', 0.42], ['glm-5.3-flash', 0.24], ['qwen4-35b', 0.18], ['kimi-k3.1-pro', 0.1], ['nw-flash', 0.06],
  ]
  const counts = [0, 3, 4, 6, 2, 5, 7, 0, 6, 8, 7, 9, 5, 10, 0, 8, 11, 9, 12, 10, 13, 9, 14, 12, 15, 11, 16, 13, 17, 12]
  const todayStart = new Date(NOW)
  todayStart.setHours(0, 0, 0, 0)
  const records: UsageRecord[] = []
  for (let i = 0; i < counts.length; i++) {
    const dayStart = todayStart.getTime() - (counts.length - 1 - i) * DAY
    for (let j = 0; j < counts[i]!; j++) {
      const roll = rand()
      let acc = 0
      let modelId = mix[0]![0]
      for (const [id, weight] of mix) { acc += weight; if (roll <= acc) { modelId = id; break } }
      const model = byId.get(modelId)!
      const inputTokens = 7_000 + Math.floor(rand() * 42_000) + (rand() < 0.2 ? 30_000 : 0)
      const cachedTokens = Math.floor(inputTokens * (0.4 + rand() * 1.6))
      const outputTokens = 350 + Math.floor(rand() * 2600)
      const costUsd = estimateCostUsd(model.pricing, { inputTokens, cachedTokens, outputTokens }) ?? 0
      const total = inputTokens + cachedTokens + outputTokens
      const energyKwh = (total / 4_400_000) * 0.005 * (0.75 + rand() * 0.5)
      const account = rand() < 0.72 ? { id: mainAccount.id, name: mainAccount.name } : { id: researchAccount.id, name: researchAccount.name }
      const elapsedToday = Math.max(HOUR, NOW - todayStart.getTime())
      const at = i === counts.length - 1
        ? todayStart.getTime() + Math.floor(elapsedToday * (0.1 + rand() * 0.8))
        : dayStart + (8 + Math.floor(rand() * 11)) * HOUR + Math.floor(rand() * 59) * MINUTE
      const ttftMs = 180 + Math.floor(rand() * 500)
      const decodeMs = 900 + Math.floor(rand() * 3800)
      records.push({
        at: Math.min(at, NOW - MINUTE), accountId: account.id, accountName: account.name, model: modelId, requestedModel: modelId,
        inputTokens, outputTokens, cachedTokens, costUsd, energyKwh, durationMs: ttftMs + decodeMs,
        ttftMs, decodeMs, finishReason: 'stop',
      })
    }
  }
  return records
}

const records = makeRecords()
const modelNames = Object.fromEntries(models.map(model => [model.id, model.name]))
const report30: AnalyticsReport = buildAnalytics(records, { range: '30d', now: NOW, locale: 'en', modelNames })

// ---------------------------------------------------------------------------
// State + fake browser client
// ---------------------------------------------------------------------------

const config: NeuralwattConfig = {
  ...DEFAULT_CONFIG,
  accounts: [mainAccount, researchAccount, teamAccount].map(account => ({ id: account.id, name: account.name, apiKeyEnv: account.ref, enabled: account.enabled })),
  knownModelIds: models.map(model => model.id),
  modelVisibility: { 'deepseek-v4.1-flash-flex': false, 'gemma-4-31b': false },
  barberShopBars: true,
}

const state: AppState = {
  version: VERSION, writable: true, config,
  accounts: [mainAccount, researchAccount, teamAccount],
  catalog: { models, fetchedAt: NOW, scope: 'customer', stale: false },
  enabledModelIds: models.filter(model => config.modelVisibility[model.id] !== false).map(model => model.id),
  analytics: report30,
  sessionRoutes: { 'sample-chat': { accountId: mainAccount.id, pinned: false } },
  updatedAt: NOW, busy: false,
}

const scheme: { getSnapshot(): Scheme; subscribe(listener: () => void): () => void } = {
  getSnapshot: () => 'dark', subscribe: () => () => {},
}

function fakeClient(snapshotState: AppState): NeuralwattClient {
  const snapshot = { status: 'ready' as const, state: snapshotState, refreshing: false, error: null }
  return {
    subscribe: () => () => {}, getSnapshot: () => snapshot, ensureLoaded: () => {}, refresh: async () => {}, notify: () => {},
    scheme, openPage: () => true,
    fetchAnalytics: async (range: string) => buildAnalytics(records, { range: range as AnalyticsReport['range'], now: NOW, locale: 'en', modelNames }),
    saveSettings: async () => {}, account: async () => ({}), models: async () => ({}), refreshQuota: async () => {},
    getRange: () => '30d', setRange: async () => {}, start: () => () => {}, dispose: () => {},
  } as unknown as NeuralwattClient
}

const client = fakeClient(state)

// ---------------------------------------------------------------------------
// Screenshot pages
// ---------------------------------------------------------------------------

const SHOT_CSS = `
:root {
  --dsw-alias-bg-base: #0d1110;
  --dsw-alias-bg-layer-1: #141a18;
  --dsw-alias-bg-layer-2: #1b2321;
  --dsw-alias-bg-overlay: #222b28;
  --dsw-alias-label-primary: #eef2f0;
  --dsw-alias-label-secondary: rgba(238, 242, 240, 0.72);
  --dsw-alias-border-l1: rgba(255, 255, 255, 0.12);
  --dsw-alias-border-l2: rgba(255, 255, 255, 0.28);
  --dsw-alias-brand-primary: #4d6bfe;
  --dsw-alias-state-success-primary: #4cc38a;
  --dsw-alias-state-warn-primary: #e3a341;
  --dsw-alias-state-error-primary: #ef6b6b;
  --dsw-alias-state-idle-primary: #8a8f8d;
  --dsw-font-family-base: "Segoe UI Variable Text", "Segoe UI", "Inter", system-ui, -apple-system, sans-serif;
}
* { -webkit-font-smoothing: antialiased; }
html, body { margin: 0; padding: 0; background: #070a09; }
body { padding: 20px; width: max-content; }
#shot { width: max-content; }
::-webkit-scrollbar { width: 0 !important; height: 0 !important; }
.shot-frame { box-sizing: border-box; width: 980px; background: #0c1110; border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 18px; padding: 22px 26px 6px; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45); }
.shot-frame .nw-settings { padding-bottom: 8px; }
.shot-frame .nw-save-bar { position: static; background: transparent; padding-bottom: 8px; }
.shot-sidebar { box-sizing: border-box; width: 322px; background: #0c1110; border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 18px; padding: 12px; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45); }
.shot-sidebar .nw-sidebar { box-shadow: none; }
.shot-views { display: flex; align-items: flex-start; gap: 18px; }
.shot-views__col { display: flex; flex-direction: column; gap: 8px; }
.shot-views__label { padding-left: 4px; color: #9aa8a2; font: 600 12px/1.4 "Segoe UI", system-ui, sans-serif; letter-spacing: 0.02em; }
.shot-popover { box-sizing: border-box; width: 420px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.08); background: radial-gradient(900px 420px at 50% 0%, #18231f, #0a0e0d 78%); padding: 22px; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45); }
.shot-popover .nw-pop { position: static; width: 100%; max-height: none; overflow: visible; box-sizing: border-box; }
.shot-popover__pillrow { display: flex; justify-content: flex-end; margin-top: 16px; }
.shot-dashboard { width: 1160px; border-radius: 18px; overflow: hidden; border: 1px solid rgba(255, 255, 255, 0.08); box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45); }
.shot-dashboard .nw-page { height: auto; }
.shot-dashboard .nw-page__scroller { overflow: visible; }
.shot-dashboard .nw-page__inner { padding: 26px 28px 24px; }
`

function page(body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>dsh-neuralwatt preview</title><style>${PLUGIN_CSS}${SHOT_CSS}</style></head><body><div id="shot">${body}</div></body></html>`
}

function popoverHtml(): string {
  const body = renderToStaticMarkup(
    <QuotaPopoverBody
      account={mainAccount} accounts={[mainAccount, researchAccount]} pinned={false} busyId={null} pinError={null} refreshing={false}
    t={t} now={Date.now()} decodeTokensPerSecond={report30.totals.medianDecodeTokensPerSecond} onPin={() => {}} onRefresh={() => {}} onOpenDashboard={() => {}}
    />,
  )
  const pct = mainAccount.quotaSummary?.primary.usedPercent ?? 0
  return `<div class="shot-popover"><div class="nw-root" data-nw-scheme="dark" data-nw-theme="neuralwatt"${config.barberShopBars ? ' data-nw-bars="hatched"' : ''}>
    <div class="nw-pop">${body}</div>
    <div class="shot-popover__pillrow">
      <button type="button" class="nw-pill" data-tone="normal" aria-label="Neuralwatt usage 32%. Open quota details.">
        <span class="nw-pill__mark">${renderToStaticMarkup(<NeuralwattMark size={14} />)}</span>
        <span class="nw-pill__label">${mainAccount.name}</span>
        <span class="nw-pill__track" aria-hidden="true"><span class="nw-pill__fill" style="width:${pct}%"></span></span>
        <span class="nw-pill__pct">${Math.round(pct)}%</span>
      </button>
    </div>
  </div></div>`
}

export interface ScreenshotSpec { name: string; html: string }

export async function renderScreenshots(htmlDir: string): Promise<ScreenshotSpec[]> {
  const shots: Array<{ name: string; body: string }> = [
    {
      name: 'sidebar-quota',
      body: `<div class="shot-sidebar">${renderToStaticMarkup(<SidebarCard client={client} t={t} wide initialTab="quota" />)}</div>`,
    },
    {
      name: 'sidebar-trend',
      body: `<div class="shot-sidebar">${renderToStaticMarkup(<SidebarCard client={client} t={t} wide initialTab="trend" initialTrend={report30} />)}</div>`,
    },
    {
      name: 'sidebar-compact',
      body: `<div class="shot-sidebar">${renderToStaticMarkup(<SidebarCard client={client} t={t} wide view="compact" />)}</div>`,
    },
    {
      name: 'sidebar-minimal',
      body: `<div class="shot-sidebar">${renderToStaticMarkup(<SidebarCard client={client} t={t} wide view="minimal" />)}</div>`,
    },
    {
      name: 'sidebar-views',
      body: `<div class="shot-views">
        <div class="shot-views__col"><span class="shot-views__label">Expanded</span><div class="shot-sidebar">${renderToStaticMarkup(<SidebarCard client={client} t={t} wide view="expanded" />)}</div></div>
        <div class="shot-views__col"><span class="shot-views__label">Compact</span><div class="shot-sidebar">${renderToStaticMarkup(<SidebarCard client={client} t={t} wide view="compact" />)}</div></div>
        <div class="shot-views__col"><span class="shot-views__label">Minimal</span><div class="shot-sidebar">${renderToStaticMarkup(<SidebarCard client={client} t={t} wide view="minimal" />)}</div></div>
      </div>`,
    },
    { name: 'quota-popover', body: popoverHtml() },
    { name: 'settings-overview', body: `<div class="shot-frame">${renderToStaticMarkup(<SettingsSection client={client} t={t} initialTab="overview" />)}</div>` },
    { name: 'settings-models', body: `<div class="shot-frame">${renderToStaticMarkup(<SettingsSection client={client} t={t} initialTab="models" />)}</div>` },
    { name: 'settings-appearance', body: `<div class="shot-frame">${renderToStaticMarkup(<SettingsSection client={client} t={t} initialTab="appearance" />)}</div>` },
    { name: 'settings-advanced', body: `<div class="shot-frame">${renderToStaticMarkup(<SettingsSection client={client} t={t} initialTab="advanced" />)}</div>` },
    {
      name: 'usage-dashboard',
      body: `<div class="shot-dashboard">${renderToStaticMarkup(<PluginPage client={client} t={t} initialRange="30d" initialMetric="tokens" initialReport={report30} />)}</div>`,
    },
    {
      name: 'usage-dashboard-speed',
      body: `<div class="shot-dashboard">${renderToStaticMarkup(<PluginPage client={client} t={t} initialRange="30d" initialMetric="speed" initialReport={report30} />)}</div>`,
    },
  ]
  const manifest: ScreenshotSpec[] = []
  for (const shot of shots) {
    const html = page(shot.body)
    await writeFile(join(htmlDir, shot.name + '.html'), html, 'utf8')
    manifest.push({ name: shot.name, html })
  }
  return manifest
}
