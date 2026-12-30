// dsh-neuralwatt 0.9.0 — Host bundle

// src/index.ts
import { createRequire } from "node:module";
import { credentialRef as credentialRef2, resolveCredentialRef } from "@deepseek-ai/dsh-credentials";
import { LlmError as LlmError2 } from "@deepseek-ai/dsh-llm";

// src/host/config.ts
import z from "@deepseek-ai/schemastery";

// src/shared/types.ts
var PLUGIN_PACKAGE = "dsh-neuralwatt";
var PROVIDER_ID = "neuralwatt";
var DISPLAY_NAME = "Neuralwatt";
var SETTINGS_NAMESPACE = "llm-neuralwatt";
var PAGE_PANEL_ID = "neuralwatt";
var API_PREFIX = "/api/neuralwatt";
var DEFAULT_BASE_URL = "https://api.neuralwatt.com/v1";
var ACCOUNT_REF_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
var MAX_ACCOUNTS = 20;
var TRANSPORTS = ["websocket", "http"];
var USAGE_DISPLAY_MODES = ["auto", "always", "off"];
var RETRY_MODES = ["normal", "always"];
var THEME_MODES = ["neuralwatt", "harness"];
var SIDEBAR_VIEWS = ["expanded", "compact", "minimal"];
var ANALYTICS_RANGES = ["today", "7d", "30d", "90d"];
var NUMERIC_LIMITS = {
  refreshMinutes: { min: 1, max: 1440, step: 1, defaultValue: 60, label: "Catalog cache", unit: "min" },
  streamIdleTimeoutMs: { min: 1e3, max: 72e5, step: 1e3, defaultValue: 3e5, label: "Stream idle timeout", unit: "ms" },
  requestPreparationTimeoutMs: { min: 1e3, max: 6e5, step: 1e3, defaultValue: 6e4, label: "Request preparation timeout", unit: "ms" },
  requestTimeoutMs: { min: 1e3, max: 72e5, step: 1e3, defaultValue: 18e5, label: "Request timeout", unit: "ms" },
  maxRetries: { min: 0, max: 20, step: 1, defaultValue: 5, label: "Max retries", unit: "" },
  maxRetryDelayMs: { min: 100, max: 6e5, step: 100, defaultValue: 3e4, label: "Max retry delay", unit: "ms" }
};
var DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  accounts: [],
  autoEnableNewModels: true,
  knownModelIds: [],
  modelVisibility: {},
  usageDisplay: "auto",
  showSidebar: true,
  sidebarView: "expanded",
  theme: "neuralwatt",
  barberShopBars: true,
  baseURL: DEFAULT_BASE_URL,
  transport: "http",
  proxyURL: "",
  refreshMinutes: NUMERIC_LIMITS.refreshMinutes.defaultValue,
  streamIdleTimeoutMs: NUMERIC_LIMITS.streamIdleTimeoutMs.defaultValue,
  requestPreparationTimeoutMs: NUMERIC_LIMITS.requestPreparationTimeoutMs.defaultValue,
  requestTimeoutMs: NUMERIC_LIMITS.requestTimeoutMs.defaultValue,
  retryMode: "normal",
  maxRetries: NUMERIC_LIMITS.maxRetries.defaultValue,
  maxRetryDelayMs: NUMERIC_LIMITS.maxRetryDelayMs.defaultValue
});
var EDITABLE_SETTINGS = [
  "enabled",
  "autoEnableNewModels",
  "usageDisplay",
  "showSidebar",
  "sidebarView",
  "theme",
  "barberShopBars",
  "baseURL",
  "transport",
  "proxyURL",
  "refreshMinutes",
  "streamIdleTimeoutMs",
  "requestPreparationTimeoutMs",
  "requestTimeoutMs",
  "retryMode",
  "maxRetries",
  "maxRetryDelayMs"
];
function isModelEnabled(config, id) {
  return config.modelVisibility[id] !== false;
}
function isChatModel(model) {
  const out = model.outputModalities;
  const isText = out.length === 0 || out.some((m) => m === "text");
  return isText && model.capabilities.task === void 0;
}

// src/shared/settings.ts
var SettingsError = class extends Error {
  code = "INVALID_SETTINGS";
};
function fail(message) {
  throw new SettingsError(message);
}
function assertBaseURL(raw) {
  if (typeof raw !== "string") fail("Gateway URL must be a string");
  const text = raw.trim();
  if (text.length === 0) fail("Gateway URL is required");
  let url;
  try {
    url = new URL(text);
  } catch {
    fail("Gateway URL must be a valid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") fail("Gateway URL must use http or https");
  if (url.username || url.password) fail("Gateway URL must not embed credentials");
  if (url.search || url.hash) fail("Gateway URL must not include a query or fragment");
  return url.toString().replace(/\/+$/, "");
}
function assertProxyURL(raw) {
  if (raw === void 0 || raw === null) return "";
  if (typeof raw !== "string") fail("Proxy address must be a string");
  const text = raw.trim();
  if (text.length === 0) return "";
  let url;
  try {
    url = new URL(text);
  } catch {
    fail("Proxy address must be a valid URL");
  }
  if (!["http:", "https:", "socks5:", "socks5h:"].includes(url.protocol)) {
    fail("Proxy address must use http://, https:// or socks5://");
  }
  if (!url.hostname || url.pathname !== "" && url.pathname !== "/" || url.search || url.hash) {
    fail("Proxy address must contain a host and optional port, without a path, query or fragment");
  }
  return url.href;
}
function validateAccountConfig(value) {
  if (typeof value !== "object" || value === null) fail("Account must be an object");
  const raw = value;
  if (typeof raw.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(raw.id)) fail("Account id is invalid");
  if (typeof raw.name !== "string" || raw.name.trim().length === 0 || raw.name.length > 60) fail("Account name must be 1\u201360 characters");
  if (typeof raw.apiKeyEnv !== "string" || !ACCOUNT_REF_PATTERN.test(raw.apiKeyEnv)) fail("Account credential reference is invalid");
  if (typeof raw.enabled !== "boolean") fail("Account enabled flag must be a boolean");
  return { id: raw.id, name: raw.name.trim(), apiKeyEnv: raw.apiKeyEnv, enabled: raw.enabled };
}
function validateAccounts(value) {
  if (!Array.isArray(value)) fail("Accounts must be a list");
  if (value.length > MAX_ACCOUNTS) fail(`At most ${MAX_ACCOUNTS} accounts are supported`);
  const ids = /* @__PURE__ */ new Set();
  const refs = /* @__PURE__ */ new Set();
  return value.map((item) => {
    const account = validateAccountConfig(item);
    if (ids.has(account.id)) fail("Account ids must be unique");
    if (refs.has(account.apiKeyEnv)) fail("Account credential references must be unique");
    ids.add(account.id);
    refs.add(account.apiKeyEnv);
    return account;
  });
}
function validateNumber(key, raw) {
  const limit = NUMERIC_LIMITS[key];
  if (typeof raw !== "number" || !Number.isFinite(raw)) fail(`${limit.label} must be a number`);
  if (raw < limit.min || raw > limit.max) fail(`${limit.label} must be between ${limit.min} and ${limit.max}`);
  if (limit.step >= 1 && !Number.isInteger(raw)) fail(`${limit.label} must be an integer`);
  return raw;
}
function validateSettingsPatch(input) {
  if (typeof input !== "object" || input === null || Array.isArray(input)) fail("Settings patch must be an object");
  const raw = input;
  const patch = {};
  for (const key of Object.keys(raw)) {
    if (!EDITABLE_SETTINGS.includes(key)) fail(`Unknown or read-only setting: ${key}`);
  }
  if ("enabled" in raw) {
    if (typeof raw.enabled !== "boolean") fail("Enabled must be a boolean");
    patch.enabled = raw.enabled;
  }
  if ("autoEnableNewModels" in raw) {
    if (typeof raw.autoEnableNewModels !== "boolean") fail("Automatically enable new models must be a boolean");
    patch.autoEnableNewModels = raw.autoEnableNewModels;
  }
  if ("showSidebar" in raw) {
    if (typeof raw.showSidebar !== "boolean") fail("Sidebar must be a boolean");
    patch.showSidebar = raw.showSidebar;
  }
  if ("sidebarView" in raw) {
    if (!SIDEBAR_VIEWS.includes(raw.sidebarView)) fail("Sidebar view must be expanded, compact or minimal");
    patch.sidebarView = raw.sidebarView;
  }
  if ("theme" in raw) {
    if (!THEME_MODES.includes(raw.theme)) fail("Interface theme must be neuralwatt or harness");
    patch.theme = raw.theme;
  }
  if ("barberShopBars" in raw) {
    if (typeof raw.barberShopBars !== "boolean") fail("Barber-shop usage bars must be a boolean");
    patch.barberShopBars = raw.barberShopBars;
  }
  if ("usageDisplay" in raw) {
    if (!USAGE_DISPLAY_MODES.includes(raw.usageDisplay)) fail("Input bar usage display must be auto, always or off");
    patch.usageDisplay = raw.usageDisplay;
  }
  if ("baseURL" in raw) patch.baseURL = assertBaseURL(raw.baseURL);
  if ("transport" in raw) {
    if (!TRANSPORTS.includes(raw.transport)) fail("Transport must be websocket or http");
    patch.transport = raw.transport;
  }
  if ("proxyURL" in raw) patch.proxyURL = assertProxyURL(raw.proxyURL);
  if ("retryMode" in raw) {
    if (!RETRY_MODES.includes(raw.retryMode)) fail("Retry mode must be normal or always");
    patch.retryMode = raw.retryMode;
  }
  for (const key of Object.keys(NUMERIC_LIMITS)) {
    if (key in raw) patch[key] = validateNumber(key, raw[key]);
  }
  return patch;
}
function resolveConfig(raw) {
  const source = typeof raw === "object" && raw !== null ? raw : {};
  const config = {
    ...DEFAULT_CONFIG,
    accounts: DEFAULT_CONFIG.accounts.map((a) => ({ ...a })),
    knownModelIds: [...DEFAULT_CONFIG.knownModelIds],
    modelVisibility: { ...DEFAULT_CONFIG.modelVisibility }
  };
  if (typeof source.enabled === "boolean") config.enabled = source.enabled;
  if (typeof source.autoEnableNewModels === "boolean") config.autoEnableNewModels = source.autoEnableNewModels;
  if (typeof source.showSidebar === "boolean") config.showSidebar = source.showSidebar;
  if (SIDEBAR_VIEWS.includes(source.sidebarView)) config.sidebarView = source.sidebarView;
  if (THEME_MODES.includes(source.theme)) config.theme = source.theme;
  if (typeof source.barberShopBars === "boolean") config.barberShopBars = source.barberShopBars;
  if (USAGE_DISPLAY_MODES.includes(source.usageDisplay)) config.usageDisplay = source.usageDisplay;
  if (typeof source.baseURL === "string") config.baseURL = assertBaseURL(source.baseURL);
  config.transport = "http";
  if (typeof source.proxyURL === "string") config.proxyURL = assertProxyURL(source.proxyURL);
  if (RETRY_MODES.includes(source.retryMode)) config.retryMode = source.retryMode;
  for (const key of Object.keys(NUMERIC_LIMITS)) {
    if (typeof source[key] === "number" && Number.isFinite(source[key])) {
      config[key] = validateNumber(key, source[key]);
    }
  }
  if (source.accounts !== void 0) config.accounts = validateAccounts(source.accounts);
  if (Array.isArray(source.knownModelIds)) config.knownModelIds = source.knownModelIds.filter((id) => typeof id === "string");
  if (typeof source.modelVisibility === "object" && source.modelVisibility !== null && !Array.isArray(source.modelVisibility)) {
    const visibility = {};
    for (const [id, value] of Object.entries(source.modelVisibility)) {
      if (typeof value === "boolean") visibility[id] = value;
    }
    config.modelVisibility = visibility;
  }
  return config;
}
function applyModelVisibility(config, ids, enabled) {
  const known = new Set(config.knownModelIds);
  const visibility = { ...config.modelVisibility };
  for (const id of ids) {
    if (typeof id !== "string" || id.length === 0) continue;
    known.add(id);
    visibility[id] = enabled;
  }
  return { knownModelIds: [...known], modelVisibility: visibility };
}
function pickerSettingsKey(config) {
  return JSON.stringify([config.modelVisibility, config.knownModelIds, config.baseURL, config.proxyURL]);
}

// src/host/config.ts
var DEFAULT_NEURALWATT_CONFIG = resolveConfig({});
function numericSetting(key) {
  const limit = NUMERIC_LIMITS[key];
  return z.number().min(limit.min).max(limit.max).step(limit.step).default(limit.defaultValue);
}
var fields = {
  enabled: z.boolean().default(true),
  accounts: z.array(z.object({
    id: z.string().required(),
    name: z.string().required(),
    apiKeyEnv: z.string().role("credential-ref").pattern(ACCOUNT_REF_PATTERN).required(),
    enabled: z.boolean().default(true)
  })).max(MAX_ACCOUNTS).default([]),
  autoEnableNewModels: z.boolean().default(true),
  knownModelIds: z.array(z.string()).default([]),
  modelVisibility: z.dict(z.boolean()).default({}),
  usageDisplay: z.union(USAGE_DISPLAY_MODES.map((mode) => z.const(mode))).default("auto"),
  showSidebar: z.boolean().default(true),
  sidebarView: z.union(SIDEBAR_VIEWS.map((view) => z.const(view))).default("expanded"),
  theme: z.union(THEME_MODES.map((mode) => z.const(mode))).default("neuralwatt"),
  barberShopBars: z.boolean().default(true),
  baseURL: z.string().default(DEFAULT_BASE_URL),
  transport: z.union(TRANSPORTS.map((mode) => z.const(mode))).default("http"),
  proxyURL: z.string().default(""),
  refreshMinutes: numericSetting("refreshMinutes"),
  streamIdleTimeoutMs: numericSetting("streamIdleTimeoutMs"),
  requestPreparationTimeoutMs: numericSetting("requestPreparationTimeoutMs"),
  requestTimeoutMs: numericSetting("requestTimeoutMs"),
  retryMode: z.union(RETRY_MODES.map((mode) => z.const(mode))).default("normal"),
  maxRetries: numericSetting("maxRetries"),
  maxRetryDelayMs: numericSetting("maxRetryDelayMs")
};
var PlainConfig = z.object(fields);
var Config = z.object(Object.fromEntries(
  Object.entries(fields).map(([key, schema]) => [key, schema.hidden().volatile()])
));
function isLiveConfig(value) {
  return typeof value === "object" && value !== null && Object.keys(fields).every((key) => {
    const field = value[key];
    return typeof field === "object" && field !== null && typeof field.get === "function";
  });
}
function readConfig(config) {
  return resolveConfig(Object.fromEntries(
    Object.keys(fields).map((key) => [key, config[key].get()])
  ));
}

// src/host/http.ts
import { ProxyAgent } from "undici";
var HttpTransport = class {
  agents = /* @__PURE__ */ new Map();
  dispatcherFor(proxyURL) {
    const key = proxyURL.trim();
    if (!key) return void 0;
    let agent = this.agents.get(key);
    if (!agent) {
      agent = new ProxyAgent(key);
      this.agents.set(key, agent);
    }
    return agent;
  }
  async fetch(url, init, proxyURL) {
    const dispatcher = this.dispatcherFor(proxyURL);
    const options = { ...init };
    if (dispatcher) options.dispatcher = dispatcher;
    return fetch(url, options);
  }
  async dispose() {
    const agents = [...this.agents.values()];
    this.agents.clear();
    await Promise.allSettled(agents.map((agent) => agent.close()));
  }
};
function errorMessage(error) {
  if (error instanceof Error) {
    const cause = error.cause;
    const base = error.name === "TimeoutError" || error.name === "AbortError" ? "request timed out" : error.message;
    if (cause instanceof Error && cause.message && !base.includes(cause.message)) return `${base} (${cause.message})`;
    return base || error.name;
  }
  return String(error);
}

// src/host/migrate.ts
import { createHash } from "node:crypto";
function migratedAccountId(ref) {
  return "migrated-" + createHash("sha256").update(ref).digest("hex").slice(0, 8);
}
function planLegacyMigration(legacy, config) {
  if (typeof legacy !== "object" || legacy === null) return {};
  const raw = legacy;
  const plan = {};
  const ref = typeof raw.apiKeyEnv === "string" ? raw.apiKeyEnv.trim() : "";
  if (config.accounts.length === 0 && ACCOUNT_REF_PATTERN.test(ref)) {
    plan.account = { id: migratedAccountId(ref), name: "Main Account", apiKeyEnv: ref, enabled: true };
  }
  if (typeof raw.baseURL === "string" && raw.baseURL.trim().length > 0 && config.baseURL === DEFAULT_BASE_URL) {
    try {
      const normalized = assertBaseURL(raw.baseURL);
      if (normalized !== config.baseURL) plan.baseURL = normalized;
    } catch {
    }
  }
  return plan;
}

// src/host/accounts.ts
import { randomBytes } from "node:crypto";
import { credentialRef, normalizeApiKey } from "@deepseek-ai/dsh-credentials";

// src/shared/quota.ts
function obj(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value : null;
}
function num(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function str(value) {
  return typeof value === "string" && value.length > 0 ? value : null;
}
function bool(value) {
  return typeof value === "boolean" ? value : null;
}
function strList(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];
}
function normalizeTotals(value) {
  const raw = obj(value);
  if (!raw) return void 0;
  return {
    costUsd: num(raw.cost_usd) ?? 0,
    requests: num(raw.requests) ?? 0,
    tokens: num(raw.tokens) ?? 0,
    energyKwh: num(raw.energy_kwh) ?? 0
  };
}
function normalizeSubscription(value) {
  const raw = obj(value);
  if (!raw) return null;
  return {
    plan: str(raw.plan) ?? "unknown",
    status: str(raw.status) ?? "unknown",
    billingInterval: str(raw.billing_interval),
    currentPeriodStart: str(raw.current_period_start),
    currentPeriodEnd: str(raw.current_period_end),
    autoRenew: bool(raw.auto_renew),
    kwhIncluded: num(raw.kwh_included),
    kwhUsed: num(raw.kwh_used),
    kwhRemaining: num(raw.kwh_remaining),
    inOverage: bool(raw.in_overage)
  };
}
function normalizeDailyFree(value) {
  const raw = obj(value);
  if (!raw) return null;
  const kwhIncluded = num(raw.kwh_included);
  const kwhUsed = num(raw.kwh_used);
  if (kwhIncluded === null && kwhUsed === null) return null;
  return {
    kwhIncluded: kwhIncluded ?? 0,
    kwhUsed: kwhUsed ?? 0,
    kwhRemaining: num(raw.kwh_remaining) ?? Math.max(0, (kwhIncluded ?? 0) - (kwhUsed ?? 0)),
    resetAt: str(raw.reset_at),
    modelLabels: strList(raw.model_labels)
  };
}
function normalizeAllowance(value) {
  const raw = obj(value);
  if (!raw) return null;
  const limitUsd = num(raw.limit_usd);
  if (limitUsd === null) return null;
  return {
    limitUsd,
    period: str(raw.period) ?? "monthly",
    spentUsd: num(raw.spent_usd) ?? 0,
    remainingUsd: num(raw.remaining_usd) ?? 0,
    blocked: bool(raw.blocked) === true
  };
}
function normalizeQuota(raw, fetchedAt = Date.now()) {
  const root = obj(raw) ?? {};
  const balance = obj(root.balance);
  const usage = obj(root.usage);
  const limits = obj(root.limits);
  const key = obj(root.key);
  return {
    fetchedAt,
    snapshotAt: str(root.snapshot_at) ?? void 0,
    balance: balance ? {
      creditsRemainingUsd: num(balance.credits_remaining_usd) ?? 0,
      totalCreditsUsd: num(balance.total_credits_usd) ?? 0,
      creditsUsedUsd: num(balance.credits_used_usd) ?? 0,
      accountingMethod: str(balance.accounting_method) ?? void 0
    } : null,
    usage: usage ? {
      ...normalizeTotals(usage.lifetime) ? { lifetime: normalizeTotals(usage.lifetime) } : {},
      ...normalizeTotals(usage.current_month) ? { currentMonth: normalizeTotals(usage.current_month) } : {}
    } : null,
    subscription: normalizeSubscription(root.subscription),
    dailyFreeEnergy: normalizeDailyFree(root.daily_free_energy),
    key: key ? { name: str(key.name), allowance: normalizeAllowance(key.allowance) } : null,
    rateLimitTier: limits ? str(limits.rate_limit_tier) : null
  };
}
function normalizeCachedTotals(value) {
  const raw = obj(value);
  if (!raw) return void 0;
  return {
    costUsd: num(raw.costUsd) ?? 0,
    requests: num(raw.requests) ?? 0,
    tokens: num(raw.tokens) ?? 0,
    energyKwh: num(raw.energyKwh) ?? 0
  };
}
function normalizeCachedAllowance(value) {
  const raw = obj(value);
  if (!raw) return null;
  const limitUsd = num(raw.limitUsd);
  if (limitUsd === null) return null;
  return {
    limitUsd,
    period: str(raw.period) ?? "monthly",
    spentUsd: num(raw.spentUsd) ?? 0,
    remainingUsd: num(raw.remainingUsd) ?? 0,
    blocked: bool(raw.blocked) === true
  };
}
function normalizeCachedQuota(value) {
  const root = obj(value);
  if (!root) return null;
  const fetchedAt = num(root.fetchedAt);
  if (fetchedAt === null || fetchedAt <= 0) return null;
  const balanceRaw = obj(root.balance);
  const balance = balanceRaw ? {
    creditsRemainingUsd: num(balanceRaw.creditsRemainingUsd) ?? 0,
    totalCreditsUsd: num(balanceRaw.totalCreditsUsd) ?? 0,
    creditsUsedUsd: num(balanceRaw.creditsUsedUsd) ?? 0,
    accountingMethod: str(balanceRaw.accountingMethod) ?? void 0
  } : null;
  const usageRaw = obj(root.usage);
  let usage = null;
  if (usageRaw) {
    const lifetime = normalizeCachedTotals(usageRaw.lifetime);
    const currentMonth = normalizeCachedTotals(usageRaw.currentMonth);
    usage = {
      ...lifetime ? { lifetime } : {},
      ...currentMonth ? { currentMonth } : {}
    };
  }
  const subscriptionRaw = obj(root.subscription);
  const subscription = subscriptionRaw ? {
    plan: str(subscriptionRaw.plan) ?? "unknown",
    status: str(subscriptionRaw.status) ?? "unknown",
    billingInterval: str(subscriptionRaw.billingInterval),
    currentPeriodStart: str(subscriptionRaw.currentPeriodStart),
    currentPeriodEnd: str(subscriptionRaw.currentPeriodEnd),
    autoRenew: bool(subscriptionRaw.autoRenew),
    kwhIncluded: num(subscriptionRaw.kwhIncluded),
    kwhUsed: num(subscriptionRaw.kwhUsed),
    kwhRemaining: num(subscriptionRaw.kwhRemaining),
    inOverage: bool(subscriptionRaw.inOverage)
  } : null;
  const freeRaw = obj(root.dailyFreeEnergy);
  let dailyFreeEnergy = null;
  if (freeRaw) {
    const kwhIncluded = num(freeRaw.kwhIncluded);
    const kwhUsed = num(freeRaw.kwhUsed);
    if (kwhIncluded !== null || kwhUsed !== null) {
      dailyFreeEnergy = {
        kwhIncluded: kwhIncluded ?? 0,
        kwhUsed: kwhUsed ?? 0,
        kwhRemaining: num(freeRaw.kwhRemaining) ?? Math.max(0, (kwhIncluded ?? 0) - (kwhUsed ?? 0)),
        resetAt: str(freeRaw.resetAt),
        modelLabels: strList(freeRaw.modelLabels)
      };
    }
  }
  const keyRaw = obj(root.key);
  const key = keyRaw ? { name: str(keyRaw.name), allowance: normalizeCachedAllowance(keyRaw.allowance) } : null;
  const snapshot = {
    fetchedAt,
    snapshotAt: str(root.snapshotAt) ?? void 0,
    balance,
    usage,
    subscription,
    dailyFreeEnergy,
    key,
    rateLimitTier: str(root.rateLimitTier)
  };
  return quotaMetrics(snapshot).length > 0 ? snapshot : null;
}
function usageTone(usedPercent) {
  if (usedPercent === null) return "unknown";
  if (usedPercent >= 100) return "exhausted";
  if (usedPercent >= 80) return "high";
  if (usedPercent >= 60) return "elevated";
  return "normal";
}
function percent(used, included) {
  if (!Number.isFinite(used) || !Number.isFinite(included) || included <= 0) return null;
  return Math.max(0, used / included * 100);
}
function fmtKwh(value, digits = 2) {
  if (value >= 100) return value.toFixed(0);
  if (value >= 1) return value.toFixed(digits);
  return value.toFixed(Math.min(4, digits + 1));
}
function fmtUsd(value) {
  const abs = Math.abs(value);
  if (abs >= 1e3) return value.toFixed(0);
  if (abs >= 1) return value.toFixed(2);
  return value.toFixed(4);
}
function quotaMetrics(quota) {
  if (!quota) return [];
  const metrics = [];
  const sub = quota.subscription;
  if (sub && (sub.kwhIncluded ?? 0) > 0) {
    const used = sub.kwhUsed ?? 0;
    const included = sub.kwhIncluded ?? 0;
    const usedPercent = percent(used, included);
    metrics.push({
      key: "period",
      label: "Period allowance",
      usedPercent,
      tone: usageTone(usedPercent),
      detail: `${fmtKwh(used)} of ${fmtKwh(included)} kWh used \xB7 ${fmtKwh(Math.max(0, sub.kwhRemaining ?? included - used))} kWh left`,
      resetsAt: sub.currentPeriodEnd
    });
  }
  const free = quota.dailyFreeEnergy;
  if (free && free.kwhIncluded > 0) {
    const usedPercent = percent(free.kwhUsed, free.kwhIncluded);
    metrics.push({
      key: "daily",
      label: "Daily free energy",
      usedPercent,
      tone: usageTone(usedPercent),
      detail: `${fmtKwh(free.kwhUsed, 3)} of ${fmtKwh(free.kwhIncluded, 3)} kWh used${free.modelLabels.length ? " \xB7 " + free.modelLabels.join(", ") : ""}`,
      resetsAt: free.resetAt
    });
  }
  const balance = quota.balance;
  if (balance && balance.totalCreditsUsd > 0) {
    const usedPercent = percent(balance.creditsUsedUsd, balance.totalCreditsUsd);
    metrics.push({
      key: "credits",
      label: "Credits",
      usedPercent,
      tone: usageTone(usedPercent),
      detail: `$${fmtUsd(Math.max(0, balance.creditsRemainingUsd))} remaining of $${fmtUsd(balance.totalCreditsUsd)}`
    });
  }
  const allowance = quota.key?.allowance;
  if (allowance) {
    const usedPercent = allowance.blocked ? 100 : percent(allowance.spentUsd, allowance.limitUsd);
    metrics.push({
      key: "key",
      label: "Key allowance",
      usedPercent,
      tone: allowance.blocked ? "exhausted" : usageTone(usedPercent),
      detail: `$${fmtUsd(Math.max(0, allowance.remainingUsd))} of $${fmtUsd(allowance.limitUsd)} left this ${allowance.period}`
    });
  }
  return metrics;
}
var TONE_ORDER = { unknown: 0, normal: 1, elevated: 2, high: 3, exhausted: 4 };
function worstTone(tones) {
  let worst = "unknown";
  for (const tone of tones) if (TONE_ORDER[tone] > TONE_ORDER[worst]) worst = tone;
  return worst;
}
function summarizeQuota(quota) {
  const metrics = quotaMetrics(quota);
  const primary = metrics.find((m) => m.key === "period") ?? metrics.find((m) => m.key === "daily") ?? metrics.find((m) => m.key === "credits") ?? metrics.find((m) => m.key === "key") ?? { key: "credits", label: "Quota", usedPercent: null, tone: "unknown", detail: "No quota data yet" };
  const health = worstTone(metrics.map((m) => m.tone));
  let headroom = 0;
  let known = false;
  for (const metric of metrics) {
    if (metric.usedPercent === null) continue;
    known = true;
    headroom = Math.max(headroom, Math.max(0, 1 - metric.usedPercent / 100));
  }
  if (!known) headroom = 0.5;
  const blocked = quota?.key?.allowance?.blocked === true || quota?.subscription !== null && quota?.subscription !== void 0 && quota.subscription.status !== "active" && quota.subscription.status !== "trialing" && quota.subscription.status !== "past_due" && quota.subscription.status !== "canceling";
  const exhausted = blocked || metrics.length > 0 && metrics.every((m) => m.usedPercent !== null && m.usedPercent >= 100 && (m.key === "credits" || m.key === "key" || m.key === "period" || m.key === "daily"));
  const available = !blocked && !(health === "exhausted" && headroom <= 0);
  return { metrics, primary, health, available, headroom: available ? Math.min(1, headroom) : 0 };
}
function normalizePricing(value) {
  const raw = obj(value);
  if (!raw) return void 0;
  return {
    inputPerMillion: num(raw.input_per_million),
    outputPerMillion: num(raw.output_per_million),
    cachedInputPerMillion: num(raw.cached_input_per_million),
    currency: str(raw.currency) ?? "USD",
    pricingTbd: raw.pricing_tbd === true,
    serviceTier: str(raw.service_tier),
    flexDiscountMultiplier: num(raw.flex_discount_multiplier)
  };
}
function normalizeReasoning(value) {
  const raw = obj(value);
  if (!raw) return void 0;
  const supported = strList(raw.supported_efforts);
  const accepted = strList(raw.accepted_efforts);
  if (supported.length === 0 && accepted.length === 0) return void 0;
  return {
    mandatory: raw.mandatory === true,
    defaultEnabled: raw.default_enabled !== false,
    defaultEffort: str(raw.default_effort) ?? void 0,
    supportedEfforts: supported.length > 0 ? supported : accepted,
    acceptedEfforts: accepted
  };
}
function normalizeModel(value) {
  const raw = obj(value);
  if (!raw) return null;
  const id = str(raw.id);
  if (!id) return null;
  const meta = obj(raw.metadata) ?? {};
  const arch = obj(raw.architecture) ?? {};
  const limits = obj(meta.limits) ?? {};
  const capsRaw = obj(meta.capabilities) ?? {};
  const capabilities = {};
  for (const [key, val] of Object.entries(capsRaw)) if (typeof val === "boolean") capabilities[key] = val;
  const maxOut = num(limits.max_output_tokens);
  const context = num(limits.max_context_length) ?? num(raw.max_model_len) ?? 0;
  const input = strList(arch.input_modalities);
  const output = strList(arch.output_modalities);
  return {
    id,
    name: str(meta.display_name) ?? id,
    description: str(meta.description) ?? void 0,
    providerName: str(meta.provider) ?? void 0,
    contextWindow: Math.max(0, context),
    ...maxOut !== null && maxOut > 0 ? { maxOutputTokens: maxOut } : {},
    inputModalities: input.length > 0 ? input : ["text"],
    outputModalities: output.length > 0 ? output : ["text"],
    pricing: normalizePricing(meta.pricing),
    capabilities,
    reasoning: normalizeReasoning(meta.reasoning),
    priorityTier: str(meta.priority_tier) ?? void 0,
    deprecated: meta.deprecated === true,
    deprecatedMessage: str(meta.deprecated_message) ?? void 0
  };
}
function parseModelCatalog(raw) {
  const root = obj(raw);
  const data = Array.isArray(root?.data) ? root.data : Array.isArray(raw) ? raw : [];
  const seen = /* @__PURE__ */ new Set();
  const models = [];
  for (const item of data) {
    const model = normalizeModel(item);
    if (!model || seen.has(model.id) || !isChatModel(model)) continue;
    seen.add(model.id);
    models.push(model);
  }
  return { models, scope: str(root?.scope) ?? void 0 };
}
function reconcileModelVisibility(catalogIds, previous) {
  const current = new Set(catalogIds);
  const known = new Set(previous.knownModelIds ?? []);
  const visibility = { ...previous.modelVisibility ?? {} };
  let changed = false;
  for (const id of Object.keys(visibility)) {
    if (!current.has(id)) {
      delete visibility[id];
      changed = true;
    }
  }
  const auto = previous.autoEnableNewModels !== false;
  for (const id of catalogIds) {
    if (known.has(id)) continue;
    known.add(id);
    changed = true;
    if (!auto) {
      visibility[id] = false;
      changed = true;
    }
  }
  for (const id of [...known]) {
    if (!current.has(id)) {
      known.delete(id);
      changed = true;
    }
  }
  const models = {};
  for (const id of catalogIds) models[id] = visibility[id] !== false;
  return { knownModelIds: [...known], modelVisibility: visibility, changed, models };
}
function estimateCostUsd(pricing, tokens) {
  if (!pricing || pricing.pricingTbd) return null;
  if (pricing.inputPerMillion === null || pricing.outputPerMillion === null) return null;
  const cachedPrice = pricing.cachedInputPerMillion ?? pricing.inputPerMillion;
  const cost = (Math.max(0, tokens.inputTokens) * pricing.inputPerMillion + Math.max(0, tokens.cachedTokens) * cachedPrice + Math.max(0, tokens.outputTokens) * pricing.outputPerMillion) / 1e6;
  return Number.isFinite(cost) ? cost : null;
}

// src/host/storage.ts
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
var MAX_FILE_BYTES = 16 * 1024 * 1024;
function dataDir() {
  return resolve(process.env.DSH_HOME?.trim() || join(homedir(), ".dsh"), "cache", "dsh-neuralwatt");
}
function dataPath(name2) {
  return join(dataDir(), name2);
}
async function readJsonFile(path) {
  try {
    const raw = await readFile(path, "utf8");
    if (raw.length > MAX_FILE_BYTES) return void 0;
    return JSON.parse(raw);
  } catch {
    return void 0;
  }
}
async function writeJsonFile(path, value) {
  const temporary = `${path}.tmp-${randomUUID()}`;
  try {
    const content = JSON.stringify(value);
    if (Buffer.byteLength(content) > MAX_FILE_BYTES) return false;
    await mkdir(dirname(path), { recursive: true, mode: 448 });
    await writeFile(temporary, content, { flag: "wx", mode: 384 });
    await rename(temporary, path);
    return true;
  } catch {
    await rm(temporary, { force: true }).catch(() => {
    });
    return false;
  }
}

// src/host/accounts.ts
var QUOTA_TTL_MS = 6e4;
var QUOTA_RETRY_BASE_MS = 15e3;
var QUOTA_RETRY_MAX_MS = 12e4;
var QUOTA_MIN_REQUEST_GAP_MS = 1100;
var QUOTA_ERROR_THRESHOLD = 5;
var QUOTA_CACHE_VERSION = 1;
var AccountError = class extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
  status;
  code;
};
var QuotaRequestError = class extends Error {
  constructor(message, retryAfterMs3 = 0) {
    super(message);
    this.retryAfterMs = retryAfterMs3;
  }
  retryAfterMs;
};
function parseRetryAfterMs(value, now) {
  if (!value) return 0;
  const text = value.trim();
  if (/^\d+(?:\.\d+)?$/.test(text)) return Math.max(0, Number(text) * 1e3);
  const at = Date.parse(text);
  return Number.isFinite(at) ? Math.max(0, at - now) : 0;
}
var AccountService = class {
  constructor(options) {
    this.options = options;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve2) => setTimeout(resolve2, ms)));
    this.savePath = options.savePath ?? dataPath("quota.json");
  }
  options;
  quotas = /* @__PURE__ */ new Map();
  masked = /* @__PURE__ */ new Map();
  lastUsedAt = /* @__PURE__ */ new Map();
  affinity = /* @__PURE__ */ new Map();
  pins = /* @__PURE__ */ new Map();
  inflight = /* @__PURE__ */ new Map();
  now;
  sleep;
  savePath;
  quotaQueue = Promise.resolve();
  quotaSave = Promise.resolve();
  lastQuotaRequestAt = Number.NEGATIVE_INFINITY;
  loaded = false;
  loadPromise;
  disposed = false;
  config() {
    return this.options.config();
  }
  // -- Account CRUD --------------------------------------------------------
  async addAccount(input) {
    await this.load();
    const name2 = typeof input.name === "string" ? input.name.trim() : "";
    if (name2.length === 0 || name2.length > 60) throw new AccountError("Account name must be 1\u201360 characters", 400, "INVALID_NAME");
    const key = this.normalizeKey(input.apiKey);
    const config = this.config();
    if (config.accounts.length >= MAX_ACCOUNTS) throw new AccountError(`At most ${MAX_ACCOUNTS} accounts are supported`, 400, "TOO_MANY_ACCOUNTS");
    const credentials = this.options.ctx.get("credentials");
    if (!credentials) throw new AccountError("The DSH credential store is unavailable in this profile", 503, "NO_CREDENTIAL_STORE");
    const verified = await this.verifyKey(key);
    const id = this.newId(config.accounts);
    const ref = `DSH_NEURALWATT_ACCOUNT_${id.toUpperCase()}`;
    await credentials.set(credentialRef(ref), key);
    this.masked.set(ref, maskKey(key));
    const account = { id, name: name2, apiKeyEnv: ref, enabled: input.enabled !== false };
    try {
      await this.options.writeConfig({ accounts: [...config.accounts, account] });
    } catch (error) {
      await credentials.unset(credentialRef(ref)).catch(() => {
      });
      throw error;
    }
    const verifiedAt = this.now();
    this.quotas.set(id, {
      quota: verified,
      error: null,
      failures: 0,
      fetchedAt: verified.fetchedAt || verifiedAt,
      requestedAt: verifiedAt,
      retryAt: 0,
      cached: false
    });
    await this.persistQuotas();
    return account;
  }
  async updateAccount(id, input) {
    await this.load();
    const config = this.config();
    const account = config.accounts.find((a) => a.id === id);
    if (!account) throw new AccountError("Account not found", 404, "NOT_FOUND");
    const next = { ...account };
    if (input.name !== void 0) {
      const name2 = typeof input.name === "string" ? input.name.trim() : "";
      if (name2.length === 0 || name2.length > 60) throw new AccountError("Account name must be 1\u201360 characters", 400, "INVALID_NAME");
      next.name = name2;
    }
    if (input.enabled !== void 0) {
      if (typeof input.enabled !== "boolean") throw new AccountError("Enabled must be a boolean", 400, "INVALID_ENABLED");
      next.enabled = input.enabled;
    }
    let quotaChanged = false;
    if (input.apiKey !== void 0 && input.apiKey !== null && String(input.apiKey).length > 0) {
      const key = this.normalizeKey(input.apiKey);
      const credentials = this.options.ctx.get("credentials");
      if (!credentials) throw new AccountError("The DSH credential store is unavailable in this profile", 503, "NO_CREDENTIAL_STORE");
      const verified = await this.verifyKey(key);
      await credentials.set(credentialRef(account.apiKeyEnv), key);
      this.masked.set(account.apiKeyEnv, maskKey(key));
      const verifiedAt = this.now();
      this.quotas.set(id, {
        quota: verified,
        error: null,
        failures: 0,
        fetchedAt: verified.fetchedAt || verifiedAt,
        requestedAt: verifiedAt,
        retryAt: 0,
        cached: false
      });
      quotaChanged = true;
    }
    await this.options.writeConfig({ accounts: config.accounts.map((a) => a.id === id ? next : a) });
    if (quotaChanged) await this.persistQuotas();
    if (input.enabled === false) this.dropRoutesTo(id);
    this.options.onChanged?.();
    return next;
  }
  async removeAccount(id) {
    await this.load();
    const config = this.config();
    const account = config.accounts.find((a) => a.id === id);
    if (!account) throw new AccountError("Account not found", 404, "NOT_FOUND");
    await this.options.writeConfig({ accounts: config.accounts.filter((a) => a.id !== id) });
    const credentials = this.options.ctx.get("credentials");
    if (credentials) await credentials.unset(credentialRef(account.apiKeyEnv)).catch(() => {
    });
    this.quotas.delete(id);
    this.masked.delete(account.apiKeyEnv);
    this.lastUsedAt.delete(id);
    this.dropRoutesTo(id);
    await this.persistQuotas();
    this.options.onChanged?.();
  }
  /** Forget every pin and affinity that points at one account (disabled or removed). */
  dropRoutesTo(accountId) {
    for (const [session, ref] of [...this.pins]) {
      if (ref === accountId) {
        this.pins.delete(session);
        this.affinity.delete(session);
      }
    }
    for (const [session, ref] of [...this.affinity]) {
      if (ref === accountId) this.affinity.delete(session);
    }
  }
  normalizeKey(raw) {
    if (typeof raw !== "string") throw new AccountError("API key is required", 400, "INVALID_KEY");
    const result = normalizeApiKey(raw);
    if (!result.ok) throw new AccountError(result.reason === "empty" ? "API key is blank" : "API key contains characters that cannot be sent in a header", 400, "INVALID_KEY");
    return result.value;
  }
  newId(existing) {
    for (let i = 0; i < 8; i++) {
      const id = randomBytes(4).toString("hex");
      if (!existing.some((a) => a.id === id)) return id;
    }
    throw new AccountError("Could not allocate an account id", 500, "ID_ALLOCATION_FAILED");
  }
  /** Check the key against `/v1/quota` before storing it. */
  async verifyKey(key) {
    const config = this.config();
    let response;
    try {
      response = await this.dispatchQuotaFetch(this.url("/quota"), key, config);
    } catch (error) {
      throw new AccountError(`Could not reach Neuralwatt to verify the API key: ${errorMessage(error)}`, 502, "NETWORK");
    }
    if (response.status === 401 || response.status === 403) {
      throw new AccountError(`Neuralwatt rejected this API key (HTTP ${response.status})`, 400, "INVALID_KEY");
    }
    if (!response.ok) {
      throw new AccountError(`Neuralwatt key check failed with HTTP ${response.status}`, 502, "KEY_CHECK_FAILED");
    }
    return normalizeQuota(await response.json().catch(() => ({})), this.now());
  }
  // -- Quota ---------------------------------------------------------------
  url(path) {
    return `${this.config().baseURL.replace(/\/+$/, "")}${path}`;
  }
  /**
   * Start every `/quota` request through one paced queue so concurrent
   * accounts, manual refreshes and key checks never exceed the gateway's
   * one-request-per-second limit.
   */
  async dispatchQuotaFetch(url, key, config) {
    const previous = this.quotaQueue;
    let release;
    this.quotaQueue = new Promise((resolve2) => {
      release = resolve2;
    });
    await previous;
    try {
      const wait = this.lastQuotaRequestAt + QUOTA_MIN_REQUEST_GAP_MS - this.now();
      if (wait > 0) await this.sleep(wait);
      if (this.disposed) throw new Error("Account service disposed");
      this.lastQuotaRequestAt = this.now();
    } finally {
      release();
    }
    return this.options.http.fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json", "User-Agent": "dsh-neuralwatt" },
      signal: AbortSignal.timeout(Math.min(config.requestPreparationTimeoutMs, 2e4))
    }, config.proxyURL);
  }
  quotaRetryDelayMs(failures, retryAfterMs3 = 0) {
    const backoff = QUOTA_RETRY_BASE_MS * 2 ** Math.min(Math.max(failures - 1, 0), 8);
    return Math.max(Math.min(backoff, QUOTA_RETRY_MAX_MS), retryAfterMs3);
  }
  recordQuotaFailure(accountId, previous, requestedAt, error, retryAfterMs3 = 0) {
    const failures = (previous?.failures ?? 0) + 1;
    this.quotas.set(accountId, {
      quota: previous?.quota ?? null,
      error,
      failures,
      fetchedAt: previous?.fetchedAt ?? 0,
      requestedAt,
      retryAt: this.now() + this.quotaRetryDelayMs(failures, retryAfterMs3),
      cached: previous?.cached ?? false
    });
  }
  // -- Quota persistence ---------------------------------------------------
  /** Restore last-known quota snapshots from disk once per service instance. */
  async load() {
    if (this.loaded) return;
    if (!this.loadPromise) {
      this.loadPromise = this.loadCache().finally(() => {
        this.loadPromise = void 0;
      });
    }
    return this.loadPromise;
  }
  async loadCache() {
    const raw = await readJsonFile(this.savePath);
    if (this.loaded) return;
    this.loaded = true;
    const root = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw : null;
    if (!root || root.version !== QUOTA_CACHE_VERSION) return;
    const snapshots = root.snapshots;
    if (typeof snapshots !== "object" || snapshots === null || Array.isArray(snapshots)) return;
    const accountIds = new Set(this.config().accounts.map((a) => a.id));
    for (const [id, value] of Object.entries(snapshots)) {
      if (!accountIds.has(id) || this.quotas.has(id)) continue;
      const quota = normalizeCachedQuota(value);
      if (!quota) continue;
      this.quotas.set(id, {
        quota,
        error: null,
        failures: 0,
        fetchedAt: quota.fetchedAt,
        requestedAt: 0,
        retryAt: 0,
        cached: true
      });
    }
  }
  /** Serialize cache writes; each write snapshots the latest in-memory map. */
  persistQuotas() {
    const run = this.quotaSave.then(async () => {
      const accountIds = new Set(this.config().accounts.map((a) => a.id));
      const snapshots = {};
      for (const [id, entry] of this.quotas) {
        if (entry.quota && accountIds.has(id)) snapshots[id] = entry.quota;
      }
      await writeJsonFile(this.savePath, { version: QUOTA_CACHE_VERSION, snapshots });
    }).catch(() => {
    });
    this.quotaSave = run;
    return run;
  }
  async refreshQuota(id, force = false) {
    await this.load();
    const account = this.config().accounts.find((a) => a.id === id);
    if (!account) return;
    const current = this.quotas.get(id);
    const now = this.now();
    if (!force && current) {
      if (current.error) {
        if (now < current.retryAt) return;
      } else if (now - current.requestedAt < QUOTA_TTL_MS) return;
    }
    const existing = this.inflight.get(id);
    if (existing) return existing;
    const run = this.doRefreshQuota(account, force).finally(() => {
      if (this.inflight.get(id) === run) this.inflight.delete(id);
    });
    this.inflight.set(id, run);
    return run;
  }
  async doRefreshQuota(account, force) {
    if (this.disposed) return;
    const config = this.config();
    const previous = this.quotas.get(account.id);
    const requestedAt = this.now();
    let key;
    try {
      key = await this.options.resolveKey(account.apiKeyEnv);
    } catch {
      key = void 0;
    }
    if (!key) {
      this.recordQuotaFailure(account.id, previous, requestedAt, "No API key is configured for this account");
      this.options.onChanged?.();
      return;
    }
    try {
      const response = await this.dispatchQuotaFetch(this.url("/quota"), key, config);
      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new QuotaRequestError(
          `HTTP ${response.status}${text ? " \u2014 " + text.slice(0, 120).replace(/\s+/g, " ") : ""}`,
          parseRetryAfterMs(response.headers.get("retry-after"), this.now())
        );
      }
      const quota = normalizeQuota(await response.json(), this.now());
      const credentials = this.options.ctx.get("credentials");
      if (credentials) {
        const info = await credentials.describe(credentialRef(account.apiKeyEnv)).catch(() => void 0);
        if (info?.masked) this.masked.set(account.apiKeyEnv, info.masked);
      }
      this.quotas.set(account.id, {
        quota,
        error: null,
        failures: 0,
        fetchedAt: this.now(),
        requestedAt,
        retryAt: 0,
        cached: false
      });
      await this.persistQuotas();
    } catch (error) {
      if (this.disposed) return;
      this.recordQuotaFailure(
        account.id,
        previous,
        requestedAt,
        errorMessage(error),
        error instanceof QuotaRequestError ? error.retryAfterMs : 0
      );
    }
    if (!force && this.disposed) return;
    this.options.onChanged?.();
  }
  async refreshAll(force = false) {
    await this.load();
    await Promise.allSettled(this.config().accounts.filter((a) => a.enabled).map((a) => this.refreshQuota(a.id, force)));
  }
  /** Called periodically by the Host plugin. */
  async backgroundRefresh() {
    await this.load();
    const accounts = this.config().accounts.filter((a) => a.enabled);
    await Promise.allSettled(accounts.map((a) => this.refreshQuota(a.id, false)));
  }
  async describeCredentials() {
    const credentials = this.options.ctx.get("credentials");
    const result = {};
    for (const account of this.config().accounts) {
      let configured = false;
      let masked = this.masked.get(account.apiKeyEnv);
      if (credentials) {
        const info = await credentials.describe(credentialRef(account.apiKeyEnv)).catch(() => void 0);
        configured = info?.configured === true;
        if (info?.masked) masked = info.masked;
      } else {
        configured = await this.options.resolveKey(account.apiKeyEnv).catch(() => void 0) !== void 0;
      }
      result[account.apiKeyEnv] = { configured, masked: masked ?? null };
    }
    return result;
  }
  async accountsView() {
    await this.load();
    const described = await this.describeCredentials();
    return this.config().accounts.map((account) => {
      const entry = this.quotas.get(account.id);
      const quota = entry?.quota ?? null;
      return {
        id: account.id,
        name: account.name,
        ref: account.apiKeyEnv,
        enabled: account.enabled,
        configured: described[account.apiKeyEnv]?.configured === true,
        masked: described[account.apiKeyEnv]?.masked ?? null,
        quota,
        quotaSummary: quota ? summarizeQuota(quota) : null,
        // Suppress transient failures (rate limits, blips): only surface the
        // error once the same account has failed QUOTA_ERROR_THRESHOLD times in a row.
        quotaError: entry && entry.failures >= QUOTA_ERROR_THRESHOLD ? entry.error : null,
        quotaFailureCount: entry?.failures ?? 0,
        quotaFetchedAt: entry?.fetchedAt || void 0,
        quotaStale: entry?.cached === true,
        lastUsedAt: this.lastUsedAt.get(account.id)
      };
    });
  }
  // -- Pool routing --------------------------------------------------------
  /** Enabled + configured accounts ranked by remaining headroom (most first). */
  rankedAccounts(candidates) {
    const rank = (a) => {
      const entry = this.quotas.get(a.id);
      const summary = entry?.quota ? summarizeQuota(entry.quota) : null;
      return [summary?.available === false ? 0 : 1, summary?.headroom ?? 0.5, -(this.lastUsedAt.get(a.id) ?? 0)];
    };
    return [...candidates].sort((a, b) => {
      const ra = rank(a), rb = rank(b);
      return rb[0] - ra[0] || rb[1] - ra[1] || ra[2] - rb[2];
    });
  }
  /** Ordered account ids to try for one session: pin, affinity, then ranked pool. */
  candidateOrder(sessionId) {
    const enabled = this.config().accounts.filter((a) => a.enabled);
    const enabledIds = new Set(enabled.map((a) => a.id));
    const ranked = this.rankedAccounts(enabled).map((a) => a.id);
    const ordered = [];
    const push = (id) => {
      if (id && enabledIds.has(id) && !ordered.includes(id)) ordered.push(id);
    };
    if (sessionId) push(this.pins.get(sessionId));
    if (sessionId) push(this.affinity.get(sessionId));
    for (const id of ranked) push(id);
    return ordered;
  }
  bindSession(sessionId, accountId) {
    if (!sessionId || this.pins.has(sessionId)) return;
    if (this.affinity.get(sessionId) !== accountId) {
      this.affinity.set(sessionId, accountId);
      this.options.onChanged?.();
    }
  }
  setSessionPin(sessionId, accountId) {
    const account = accountId === null ? null : this.config().accounts.find((a) => a.id === accountId && a.enabled);
    if (accountId !== null && !account) throw new AccountError("Account is not available in the pool", 400, "NOT_AVAILABLE");
    if (account) {
      this.pins.set(sessionId, account.id);
      this.affinity.set(sessionId, account.id);
      this.lastUsedAt.set(account.id, this.now());
    } else {
      this.pins.delete(sessionId);
      this.affinity.delete(sessionId);
    }
    this.options.onChanged?.();
  }
  sessionRoutes() {
    const routes = {};
    for (const [session, accountId] of this.affinity) routes[session] = { accountId, pinned: this.pins.has(session) };
    for (const [session, accountId] of this.pins) routes[session] = { accountId, pinned: true };
    return routes;
  }
  markUsed(accountId) {
    this.lastUsedAt.set(accountId, this.now());
    const entry = this.quotas.get(accountId);
    if (entry && entry.error === null) entry.requestedAt = 0;
  }
  getLastUsedAt(accountId) {
    return this.lastUsedAt.get(accountId);
  }
  dispose() {
    this.disposed = true;
    this.inflight.clear();
  }
};
function maskKey(key) {
  const trimmed = key.trim();
  if (trimmed.length <= 8) return "\u2022\u2022\u2022\u2022";
  return `${trimmed.slice(0, 3)}\u2026${trimmed.slice(-4)}`;
}

// src/host/catalog.ts
var DISPLAY_PUBLIC_SCOPE = "public";
var ModelCatalog = class {
  constructor(deps) {
    this.deps = deps;
    this.now = deps.now ?? Date.now;
    this.path = deps.savePath ?? dataPath("catalog.json");
  }
  deps;
  snapshot = { models: [], fetchedAt: 0, stale: true };
  loaded = false;
  loading;
  inflight;
  failedAt = 0;
  checkedRef;
  now;
  path;
  async load() {
    if (this.loaded) return;
    if (this.loading) return this.loading;
    this.loading = (async () => {
      const file = await readJsonFile(this.path);
      if (file?.snapshot && Array.isArray(file.snapshot.models)) {
        const models = file.snapshot.models.filter((m) => typeof m === "object" && m !== null && typeof m.id === "string" && typeof m.name === "string");
        this.snapshot = {
          models,
          fetchedAt: typeof file.snapshot.fetchedAt === "number" ? file.snapshot.fetchedAt : 0,
          scope: typeof file.snapshot.scope === "string" ? file.snapshot.scope : void 0,
          stale: true
        };
        this.checkedRef = file.checkedRef;
      }
      this.loaded = true;
    })().finally(() => {
      this.loading = void 0;
    });
    return this.loading;
  }
  getSnapshot() {
    return this.snapshot;
  }
  enabledModels() {
    const config = this.deps.config();
    return this.snapshot.models.filter((model) => isModelEnabled(config, model.id));
  }
  invalidate() {
    this.snapshot = { ...this.snapshot, fetchedAt: 0 };
    this.failedAt = 0;
    this.checkedRef = void 0;
  }
  fresh(ttlMinutes) {
    return this.snapshot.fetchedAt > 0 && this.now() - this.snapshot.fetchedAt < Math.max(1, ttlMinutes) * 6e4;
  }
  /** Refresh when the cache is older than `refreshMinutes` (or empty). */
  async ensureFresh(force = false) {
    await this.load();
    const config = this.deps.config();
    if (!force && this.fresh(config.refreshMinutes)) return;
    if (!force && this.failedAt > 0 && this.now() - this.failedAt < 15e3) return;
    return this.refresh();
  }
  async refresh() {
    if (this.inflight) return this.inflight;
    const request = this.doRefresh().finally(() => {
      if (this.inflight === request) this.inflight = void 0;
    });
    this.inflight = request;
    return request;
  }
  async doRefresh() {
    await this.load();
    const config = this.deps.config();
    const url = `${config.baseURL.replace(/\/+$/, "")}/models`;
    const accounts = config.accounts.filter((a) => a.enabled);
    const candidates = [];
    for (const account of accounts) {
      try {
        const key = await this.deps.resolveKey(account.apiKeyEnv);
        if (key) candidates.push({ ref: account.apiKeyEnv, key });
      } catch {
      }
    }
    candidates.push({});
    let lastError;
    for (const candidate of candidates) {
      try {
        const headers = { Accept: "application/json", "User-Agent": "dsh-neuralwatt" };
        if (candidate.key) headers.Authorization = `Bearer ${candidate.key}`;
        const response = await this.deps.http.fetch(url, {
          method: "GET",
          headers,
          signal: AbortSignal.timeout(15e3)
        }, config.proxyURL);
        if (!response.ok) {
          const text = await response.text().catch(() => "");
          throw new Error(`HTTP ${response.status}${text ? ": " + text.slice(0, 160) : ""}`);
        }
        const raw = await response.json();
        const parsed = parseModelCatalog(raw);
        if (parsed.models.length === 0) throw new Error("gateway returned no chat models");
        const now = this.now();
        this.snapshot = {
          models: parsed.models,
          fetchedAt: now,
          scope: parsed.scope ?? (candidate.ref ? "customer" : DISPLAY_PUBLIC_SCOPE),
          stale: false
        };
        this.failedAt = 0;
        this.checkedRef = candidate.ref;
        await this.reconcile();
        await writeJsonFile(this.path, { version: 1, snapshot: this.snapshot, checkedRef: candidate.ref });
        this.deps.onSnapshot?.();
        return;
      } catch (error) {
        lastError = error;
      }
    }
    this.failedAt = this.now();
    this.snapshot = {
      ...this.snapshot,
      stale: true,
      error: `Could not refresh the Neuralwatt catalog: ${errorMessage(lastError)}`
    };
    this.deps.onSnapshot?.();
  }
  async reconcile() {
    const config = this.deps.config();
    const next = reconcileModelVisibility(this.snapshot.models.map((m) => m.id), config);
    if (!next.changed) return;
    await this.deps.applyVisibility({ knownModelIds: next.knownModelIds, modelVisibility: next.modelVisibility });
  }
};

// src/shared/format.ts
function localDayKey(timestamp) {
  const d = typeof timestamp === "number" ? new Date(timestamp) : timestamp;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function shortDayLabel(timestamp, locale = "en") {
  try {
    return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : locale, { month: "short", day: "numeric" }).format(timestamp);
  } catch {
    const d = new Date(timestamp);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }
}

// src/shared/analytics.ts
var RANGE_DAYS = { today: 1, "7d": 7, "30d": 30, "90d": 90 };
var MIN_DECODE_WINDOW_MS = 250;
function rangeStart(range, now = Date.now()) {
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  start.setDate(start.getDate() - (RANGE_DAYS[range] - 1));
  return start.getTime();
}
function emptyBucket(date, label) {
  return {
    date,
    label,
    requests: 0,
    inputTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
    totalTokens: 0,
    costUsd: 0,
    energyKwh: 0,
    medianTokensPerSecond: null,
    peakTokensPerSecond: null,
    lowTokensPerSecond: null,
    medianDecodeTokensPerSecond: null,
    peakDecodeTokensPerSecond: null,
    lowDecodeTokensPerSecond: null,
    medianTtftMs: null,
    peakTtftMs: null,
    lowTtftMs: null,
    cacheHitRate: null
  };
}
function tokensPerSecond(r) {
  const durationMs = r.durationMs;
  if (typeof durationMs !== "number" || !Number.isFinite(durationMs) || durationMs <= 0) return null;
  const outputTokens = typeof r.outputTokens === "number" && Number.isFinite(r.outputTokens) ? Math.max(0, r.outputTokens) : 0;
  if (outputTokens <= 0) return null;
  const rate = outputTokens / (durationMs / 1e3);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}
function decodeTokensPerSecond(r) {
  const decodeMs = r.decodeMs;
  if (typeof decodeMs !== "number" || !Number.isFinite(decodeMs) || decodeMs < MIN_DECODE_WINDOW_MS) return null;
  const outputTokens = typeof r.outputTokens === "number" && Number.isFinite(r.outputTokens) ? Math.max(0, r.outputTokens) : 0;
  if (outputTokens <= 0) return null;
  const rate = outputTokens / (decodeMs / 1e3);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}
function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
function recordModelKey(record) {
  return record.requestedModel || record.model || "unknown";
}
function buildAnalytics(records, options) {
  const now = options.now ?? Date.now();
  const range = options.range;
  const from = rangeStart(range, now);
  const to = now;
  const locale = options.locale ?? "en";
  const days = RANGE_DAYS[range];
  const buckets = [];
  const index = /* @__PURE__ */ new Map();
  const startDate = new Date(from);
  for (let i = 0; i < days; i++) {
    const day = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
    const key = localDayKey(day);
    const bucket = emptyBucket(key, shortDayLabel(day.getTime(), locale));
    buckets.push(bucket);
    index.set(key, bucket);
  }
  const modelMap = /* @__PURE__ */ new Map();
  const accountMap = /* @__PURE__ */ new Map();
  const dailyAccountMap = /* @__PURE__ */ new Map();
  const speedByDay = /* @__PURE__ */ new Map();
  const decodeByDay = /* @__PURE__ */ new Map();
  const ttftByDay = /* @__PURE__ */ new Map();
  const allSpeeds = [];
  const decodeSpeeds = [];
  const allTtfts = [];
  const recent = [];
  const selectedModels = options.models && options.models.length > 0 ? new Set(options.models) : null;
  const modelOptionMap = /* @__PURE__ */ new Map();
  let oldestRecordAt = null;
  let newestRecordAt = null;
  let requests = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;
  let costUsd = 0;
  let energyKwh = 0;
  for (const r of records) {
    if (options.accountId && r.accountId !== options.accountId) continue;
    const modelKey = recordModelKey(r);
    const inRange = !(r.at < from || r.at > to);
    if (inRange && !modelOptionMap.has(modelKey)) {
      modelOptionMap.set(modelKey, options.modelNames?.[modelKey] ?? modelKey);
    }
    if (selectedModels && !selectedModels.has(modelKey)) continue;
    if (Number.isFinite(r.at)) {
      if (oldestRecordAt === null || r.at < oldestRecordAt) oldestRecordAt = r.at;
      if (newestRecordAt === null || r.at > newestRecordAt) newestRecordAt = r.at;
    }
    if (!inRange) continue;
    recent.push(r);
    const uncached = Math.max(0, r.inputTokens);
    const output = Math.max(0, r.outputTokens);
    const cached = Math.max(0, r.cachedTokens);
    const total = uncached + output + cached;
    const cost = Math.max(0, r.costUsd ?? 0);
    const energy = Math.max(0, r.energyKwh ?? 0);
    requests += 1;
    inputTokens += uncached;
    outputTokens += output;
    cachedTokens += cached;
    costUsd += cost;
    energyKwh += energy;
    const dayKey = localDayKey(r.at);
    const speed = tokensPerSecond(r);
    if (speed !== null && speed > 0) {
      let rates = speedByDay.get(dayKey);
      if (!rates) {
        rates = [];
        speedByDay.set(dayKey, rates);
      }
      rates.push(speed);
      allSpeeds.push(speed);
    }
    const decodeSpeed = decodeTokensPerSecond(r);
    if (decodeSpeed !== null && decodeSpeed > 0) {
      decodeSpeeds.push(decodeSpeed);
      let rates = decodeByDay.get(dayKey);
      if (!rates) {
        rates = [];
        decodeByDay.set(dayKey, rates);
      }
      rates.push(decodeSpeed);
    }
    const ttft = typeof r.ttftMs === "number" && Number.isFinite(r.ttftMs) && r.ttftMs > 0 ? r.ttftMs : null;
    if (ttft !== null) {
      allTtfts.push(ttft);
      let waits = ttftByDay.get(dayKey);
      if (!waits) {
        waits = [];
        ttftByDay.set(dayKey, waits);
      }
      waits.push(ttft);
    }
    const bucket = index.get(dayKey);
    if (bucket) {
      bucket.requests += 1;
      bucket.inputTokens += uncached;
      bucket.outputTokens += output;
      bucket.cachedTokens += cached;
      bucket.totalTokens += total;
      bucket.costUsd += cost;
      bucket.energyKwh += energy;
    }
    let m = modelMap.get(modelKey);
    if (!m) {
      m = {
        model: modelKey,
        name: options.modelNames?.[modelKey] ?? modelKey,
        requests: 0,
        inputTokens: 0,
        outputTokens: 0,
        cachedTokens: 0,
        totalTokens: 0,
        costUsd: 0,
        energyKwh: 0,
        costShare: 0,
        tokenShare: 0
      };
      modelMap.set(modelKey, m);
    }
    m.requests += 1;
    m.inputTokens += uncached;
    m.outputTokens += output;
    m.cachedTokens += cached;
    m.totalTokens += total;
    m.costUsd += cost;
    m.energyKwh += energy;
    let a = accountMap.get(r.accountId);
    if (!a) {
      a = { accountId: r.accountId, name: r.accountName || r.accountId, requests: 0, totalTokens: 0, costUsd: 0, energyKwh: 0 };
      accountMap.set(r.accountId, a);
    }
    a.requests += 1;
    a.totalTokens += total;
    a.costUsd += cost;
    a.energyKwh += energy;
    const dailyKey = `${r.accountId}\0${dayKey}`;
    let daily = dailyAccountMap.get(dailyKey);
    if (!daily) {
      daily = { accountId: r.accountId, date: dayKey, requests: 0, costUsd: 0, energyKwh: 0 };
      dailyAccountMap.set(dailyKey, daily);
    }
    daily.requests += 1;
    daily.costUsd += cost;
    daily.energyKwh += energy;
  }
  for (const bucket of buckets) {
    if (bucket.inputTokens + bucket.cachedTokens > 0) {
      bucket.cacheHitRate = bucket.cachedTokens / (bucket.inputTokens + bucket.cachedTokens) * 100;
    }
    const rates = speedByDay.get(bucket.date);
    if (rates && rates.length > 0) {
      bucket.medianTokensPerSecond = median(rates);
      bucket.peakTokensPerSecond = Math.max(...rates);
      bucket.lowTokensPerSecond = Math.min(...rates);
    }
    const decodeRates = decodeByDay.get(bucket.date);
    if (decodeRates && decodeRates.length > 0) {
      bucket.medianDecodeTokensPerSecond = median(decodeRates);
      bucket.peakDecodeTokensPerSecond = Math.max(...decodeRates);
      bucket.lowDecodeTokensPerSecond = Math.min(...decodeRates);
    }
    const waits = ttftByDay.get(bucket.date);
    if (waits && waits.length > 0) {
      bucket.medianTtftMs = median(waits);
      bucket.peakTtftMs = Math.max(...waits);
      bucket.lowTtftMs = Math.min(...waits);
    }
  }
  const totalTokens = inputTokens + outputTokens + cachedTokens;
  const totals = {
    requests,
    inputTokens,
    outputTokens,
    cachedTokens,
    totalTokens,
    costUsd,
    energyKwh,
    cacheHitRate: inputTokens + cachedTokens > 0 ? cachedTokens / (inputTokens + cachedTokens) * 100 : 0,
    avgCostPerRequest: requests > 0 ? costUsd / requests : 0,
    avgTokensPerRequest: requests > 0 ? totalTokens / requests : 0,
    medianTokensPerSecond: median(allSpeeds),
    peakTokensPerSecond: allSpeeds.length > 0 ? Math.max(...allSpeeds) : null,
    lowTokensPerSecond: allSpeeds.length > 0 ? Math.min(...allSpeeds) : null,
    medianDecodeTokensPerSecond: median(decodeSpeeds),
    peakDecodeTokensPerSecond: decodeSpeeds.length > 0 ? Math.max(...decodeSpeeds) : null,
    lowDecodeTokensPerSecond: decodeSpeeds.length > 0 ? Math.min(...decodeSpeeds) : null,
    medianTtftMs: median(allTtfts),
    peakTtftMs: allTtfts.length > 0 ? Math.max(...allTtfts) : null,
    lowTtftMs: allTtfts.length > 0 ? Math.min(...allTtfts) : null
  };
  const byModel = [...modelMap.values()].map((row) => ({
    ...row,
    costShare: costUsd > 0 ? row.costUsd / costUsd * 100 : 0,
    tokenShare: totalTokens > 0 ? row.totalTokens / totalTokens * 100 : 0
  })).sort((a, b) => b.costUsd - a.costUsd || b.totalTokens - a.totalTokens);
  const byAccount = [...accountMap.values()].sort((a, b) => b.costUsd - a.costUsd || b.totalTokens - a.totalTokens);
  const modelOptions = [...modelOptionMap.entries()].map(([model, name2]) => ({ model, name: name2 })).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" }) || a.model.localeCompare(b.model));
  const dailyByAccount = [...dailyAccountMap.values()].sort((a, b) => a.accountId.localeCompare(b.accountId) || a.date.localeCompare(b.date));
  recent.sort((a, b) => b.at - a.at);
  return {
    range,
    locale,
    from,
    to,
    oldestRecordAt,
    newestRecordAt,
    totals,
    buckets,
    byModel,
    modelOptions,
    byAccount,
    dailyByAccount,
    recent: recent.slice(0, 10),
    generatedAt: now
  };
}

// src/host/usage.ts
var MAX_RECORDS = 2e4;
var SAVE_DEBOUNCE_MS = 700;
function isRecord(value) {
  if (typeof value !== "object" || value === null) return false;
  const r = value;
  return typeof r.at === "number" && typeof r.accountId === "string" && typeof r.model === "string" && typeof r.inputTokens === "number" && typeof r.outputTokens === "number" && typeof r.cachedTokens === "number";
}
var UsageLedger = class {
  items = [];
  loaded = false;
  loading;
  timer;
  saving;
  dirty = false;
  path;
  constructor(path = dataPath("usage.json")) {
    this.path = path;
  }
  load() {
    if (this.loaded) return Promise.resolve();
    if (this.loading) return this.loading;
    this.loading = (async () => {
      const file = await readJsonFile(this.path);
      if (file && Array.isArray(file.records)) {
        this.items = file.records.filter(isRecord).slice(-MAX_RECORDS);
      }
      this.loaded = true;
    })().finally(() => {
      this.loading = void 0;
    });
    return this.loading;
  }
  get size() {
    return this.items.length;
  }
  records() {
    return this.items;
  }
  record(record) {
    this.items.push(record);
    if (this.items.length > MAX_RECORDS) this.items.splice(0, this.items.length - MAX_RECORDS);
    this.changed();
  }
  /** Attach measured energy recovered after the chat response had already finished. */
  addEnergy(record, energy) {
    if (!this.items.includes(record)) return false;
    record.energyKwh = energy.energyKwh;
    record.energyJoules = energy.energyJoules;
    this.changed();
    return true;
  }
  changed() {
    this.dirty = true;
    if (this.timer !== void 0) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = void 0;
      void this.flush();
    }, SAVE_DEBOUNCE_MS);
    this.timer.unref?.();
  }
  report(range, options = {}) {
    return buildAnalytics(this.items, { range, ...options });
  }
  async flush() {
    if (this.timer !== void 0) {
      clearTimeout(this.timer);
      this.timer = void 0;
    }
    if (!this.dirty) return this.saving;
    if (this.saving) {
      await this.saving;
      if (!this.dirty) return;
    }
    this.dirty = false;
    const snapshot = { version: 1, records: this.items.slice() };
    const save = writeJsonFile(this.path, snapshot).then((ok) => {
      if (!ok) this.dirty = true;
    }).finally(() => {
      this.saving = void 0;
    });
    this.saving = save;
    return save;
  }
  async dispose() {
    await this.flush();
  }
};

// src/host/adapter.ts
import { LlmAdapter, LlmError, resolveRetryPolicy } from "@deepseek-ai/dsh-llm";
import { WebSocket } from "undici";

// src/host/chat.ts
import { randomUUID as randomUUID2 } from "node:crypto";
var MAX_INLINE_IMAGE_BYTES = 20 * 1024 * 1024;
var IMAGE_TARGET_BYTES = 5 * 1024 * 1024;
function textOf(content, separator = "") {
  const parts = [];
  for (const block of content) {
    if (block && block.type === "text" && typeof block.text === "string") parts.push(block.text);
  }
  return parts.join(separator);
}
async function imageDataUrl(ref, vision) {
  const store = vision.attachments?.();
  if (!store || !vision.supportsVision) return null;
  try {
    const image = await store.readImageRequest(ref, {
      width: ref.width,
      height: ref.height,
      maxImageBytes: MAX_INLINE_IMAGE_BYTES,
      imageTargetBytes: IMAGE_TARGET_BYTES
    }, vision.signal);
    if (image.data.byteLength > MAX_INLINE_IMAGE_BYTES) return null;
    return `data:${image.mediaType};base64,${Buffer.from(image.data).toString("base64")}`;
  } catch {
    return null;
  }
}
function imagePlaceholder(block) {
  const name2 = block.attachment?.name ? ` (${block.attachment.name})` : "";
  return `[Image attachment omitted${name2}]`;
}
function toolCallIdOf(message) {
  const direct = message.toolCallId ?? message.source?.callId;
  return String(direct ?? "tool-call");
}
async function buildChatPayload(options, vision) {
  const messages = [];
  const convertUserOrAssistantContent = async (content, role) => {
    const hasImages = vision.supportsVision && content.some((b) => b && b.type === "image" && !b.offloaded);
    if (!hasImages) {
      const text = role === "system" || role === "developer" ? textOf(content, "\n") : (() => {
        let out = "";
        for (const block of content) {
          if (!block) continue;
          if (block.type === "text" && typeof block.text === "string") out += block.text;
          else if (block.type === "image" && role !== "assistant") out += imagePlaceholder(block);
        }
        return out;
      })();
      return text;
    }
    const parts = [];
    for (const block of content) {
      if (!block) continue;
      if (block.type === "text" && typeof block.text === "string" && block.text.length > 0) {
        parts.push({ type: "text", text: block.text });
      } else if (block.type === "image" && block.attachment) {
        const url = block.offloaded ? null : await imageDataUrl(block.attachment, vision);
        if (url) parts.push({ type: "image_url", image_url: { url, detail: "auto" } });
        else parts.push({ type: "text", text: imagePlaceholder(block) });
      }
    }
    if (parts.length === 0) return "";
    return parts;
  };
  if (typeof options.system === "string" && options.system.length > 0) {
    messages.push({ role: "system", content: options.system });
  }
  for (const raw of options.messages) {
    const message = raw;
    const role = String(message.role);
    const content = Array.isArray(message.content) ? message.content : [];
    if (role === "system" || role === "developer") {
      const text = textOf(content, "\n");
      if (text.length > 0) messages.push({ role: "system", content: text });
      continue;
    }
    if (role === "user") {
      const converted = await convertUserOrAssistantContent(content, "user");
      messages.push({ role: "user", content: converted });
      continue;
    }
    if (role === "assistant") {
      const text = textOf(content, "");
      const reasoning = content.filter((b) => b && b.type === "reasoning" && typeof b.text === "string").map((b) => b.text).join("");
      const calls = content.filter((b) => b && b.type === "tool-call");
      const entry = { role: "assistant", content: text.length > 0 || calls.length === 0 ? text : null };
      if (reasoning.length > 0) entry.reasoning_content = reasoning;
      if (calls.length > 0) {
        entry.tool_calls = calls.map((call) => ({
          id: String(call.id ?? "call_" + randomUUID2()),
          type: "function",
          function: { name: String(call.name ?? ""), arguments: typeof call.arguments === "string" ? call.arguments : JSON.stringify(call.arguments ?? {}) }
        }));
      }
      messages.push(entry);
      continue;
    }
    if (role === "tool") {
      let text = "";
      for (const block of content) {
        if (!block) continue;
        if (block.type === "text" && typeof block.text === "string") text += block.text;
        else if (block.type === "image") text += imagePlaceholder(block);
      }
      messages.push({ role: "tool", tool_call_id: toolCallIdOf(message), content: text });
    }
  }
  const payload = {
    model: options.model,
    messages,
    stream: true,
    stream_options: { include_usage: true }
  };
  if (options.temperature !== void 0) payload.temperature = options.temperature;
  if (options.maxTokens !== void 0 && Number.isFinite(options.maxTokens)) payload.max_tokens = Math.max(1, Math.floor(options.maxTokens));
  if (options.stop && options.stop.length > 0) payload.stop = options.stop;
  if (options.reasoningEffort !== void 0) payload.reasoning_effort = String(options.reasoningEffort);
  if (options.tools && options.tools.length > 0) {
    payload.tools = options.tools.map((tool) => ({
      type: "function",
      function: { name: tool.name, description: tool.description, parameters: tool.parameters ?? { type: "object", properties: {} } }
    }));
  }
  return payload;
}
var SseParser = class {
  constructor(onComment) {
    this.onComment = onComment;
  }
  onComment;
  buffer = "";
  dataLines = [];
  eventName;
  push(text) {
    const out = [];
    this.buffer += text;
    let newline;
    while ((newline = this.buffer.indexOf("\n")) >= 0) {
      let line = this.buffer.slice(0, newline);
      this.buffer = this.buffer.slice(newline + 1);
      if (line.endsWith("\r")) line = line.slice(0, -1);
      this.line(line, out);
    }
    return out;
  }
  flush() {
    const out = [];
    if (this.buffer.length > 0) {
      this.line(this.buffer, out);
      this.buffer = "";
    }
    this.line("", out);
    return out;
  }
  line(line, out) {
    if (line.length === 0) {
      if (this.dataLines.length > 0) out.push(this.dataLines.join("\n"));
      this.dataLines = [];
      this.eventName = void 0;
      return;
    }
    if (line.startsWith(":")) {
      this.onComment?.(line.slice(1).trimStart());
      return;
    }
    const colon = line.indexOf(":");
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "data") this.dataLines.push(value);
    else if (field === "event") this.eventName = value;
  }
};
function normalizeUsage(raw) {
  if (typeof raw !== "object" || raw === null) return null;
  const usage = raw;
  const prompt = typeof usage.prompt_tokens === "number" ? Math.max(0, usage.prompt_tokens) : 0;
  const completion = typeof usage.completion_tokens === "number" ? Math.max(0, usage.completion_tokens) : 0;
  if (prompt === 0 && completion === 0 && typeof usage.total_tokens !== "number") return null;
  const promptDetails = usage.prompt_tokens_details ?? {};
  const completionDetails = usage.completion_tokens_details ?? {};
  const cached = typeof promptDetails.cached_tokens === "number" ? Math.max(0, Math.min(prompt, promptDetails.cached_tokens)) : 0;
  const reasoning = typeof completionDetails.reasoning_tokens === "number" ? Math.max(0, completionDetails.reasoning_tokens) : void 0;
  const totalRaw = typeof usage.total_tokens === "number" ? usage.total_tokens : void 0;
  const accounting = {
    inputTokens: prompt - cached,
    outputTokens: completion,
    cachedTokens: cached,
    ...reasoning !== void 0 ? { reasoningTokens: reasoning } : {},
    ...totalRaw !== void 0 && totalRaw >= prompt + completion ? { totalTokens: totalRaw } : {}
  };
  return accounting;
}
function normalizeEnergy(raw) {
  if (typeof raw !== "object" || raw === null) return null;
  const energy = raw;
  const joules = typeof energy.energy_joules === "number" ? energy.energy_joules : void 0;
  const kwh = typeof energy.energy_kwh === "number" ? energy.energy_kwh : void 0;
  if (joules === void 0 && kwh === void 0 && typeof energy.measurement_available !== "boolean") return null;
  return {
    ...joules !== void 0 ? { energyJoules: joules } : {},
    ...kwh !== void 0 ? { energyKwh: kwh } : {},
    ...energy.measurement_available !== void 0 ? { measurementAvailable: energy.measurement_available === true } : {}
  };
}
function mapFinishReason(reason) {
  switch (String(reason ?? "")) {
    case "tool_calls":
    case "function_call":
      return "tool-calls";
    case "length":
      return "max-tokens";
    default:
      return "stop";
  }
}
var ChatStreamDecoder = class {
  nextIndex = 0;
  reasoning = null;
  text = null;
  tools = /* @__PURE__ */ new Map();
  usage = null;
  energy = null;
  finishReason = null;
  finished = false;
  malformed = false;
  sawOutput = false;
  push(completion) {
    const chunks = [];
    if (typeof completion !== "object" || completion === null) return chunks;
    const data = completion;
    if (data.energy !== void 0) this.energy = normalizeEnergy(data.energy) ?? this.energy;
    if (data.usage !== void 0) this.usage = normalizeUsage(data.usage) ?? this.usage;
    const choices = Array.isArray(data.choices) ? data.choices : [];
    const choice = choices.find((c) => c && (c.index === 0 || c.index === void 0));
    if (!choice) return chunks;
    if (typeof choice.finish_reason === "string" && choice.finish_reason.length > 0) this.finishReason = choice.finish_reason;
    const delta = choice.delta ?? {};
    const reasoningDelta = typeof delta.reasoning_content === "string" ? delta.reasoning_content : typeof delta.reasoning === "string" ? delta.reasoning : "";
    const contentDelta = typeof delta.content === "string" ? delta.content : "";
    if (reasoningDelta.length > 0) {
      this.sawOutput = true;
      if (!this.reasoning) {
        this.closeText(chunks);
        this.reasoning = { index: this.nextIndex++, text: "" };
        chunks.push({ type: "block-start", index: this.reasoning.index, blockType: "reasoning" });
      }
      this.reasoning.text += reasoningDelta;
      chunks.push({ type: "reasoning-delta", index: this.reasoning.index, text: reasoningDelta });
    }
    if (contentDelta.length > 0) {
      this.sawOutput = true;
      if (!this.text) {
        this.closeReasoning(chunks);
        this.text = { index: this.nextIndex++, text: "" };
        chunks.push({ type: "block-start", index: this.text.index, blockType: "text" });
      }
      this.text.text += contentDelta;
      chunks.push({ type: "text-delta", index: this.text.index, text: contentDelta });
    }
    const toolDeltas = Array.isArray(delta.tool_calls) ? delta.tool_calls : [];
    for (const raw of toolDeltas) {
      if (!raw) continue;
      this.sawOutput = true;
      const toolIndex = typeof raw.index === "number" ? raw.index : 0;
      let tool = this.tools.get(toolIndex);
      if (!tool) {
        tool = { id: typeof raw.id === "string" && raw.id.length > 0 ? raw.id : "call_" + randomUUID2(), name: "", arguments: "" };
        this.tools.set(toolIndex, tool);
      } else if (typeof raw.id === "string" && raw.id.length > 0 && tool.id.startsWith("call_") === false) {
        tool.id = raw.id;
      }
      const fn = raw.function ?? {};
      if (typeof fn.name === "string") tool.name += fn.name;
      if (typeof fn.arguments === "string") tool.arguments += fn.arguments;
      this.closeReasoning(chunks);
      this.closeText(chunks);
    }
    return chunks;
  }
  closeReasoning(chunks) {
    if (!this.reasoning) return;
    chunks.push({ type: "block-end", index: this.reasoning.index, block: { type: "reasoning", text: this.reasoning.text } });
    this.reasoning = null;
  }
  closeText(chunks) {
    if (!this.text) return;
    chunks.push({ type: "block-end", index: this.text.index, block: { type: "text", text: this.text.text } });
    this.text = null;
  }
  hasOutput() {
    return this.sawOutput;
  }
  /** Emit final blocks, usage and the terminal finish chunk. Idempotent. */
  finish() {
    if (this.finished) return [];
    this.finished = true;
    const chunks = [];
    this.closeReasoning(chunks);
    this.closeText(chunks);
    const tools = [...this.tools.entries()].sort(([a], [b]) => a - b);
    for (const [, tool] of tools) {
      const index = this.nextIndex++;
      const id = tool.id;
      const block = { type: "tool-call", id, name: tool.name, arguments: tool.arguments };
      chunks.push({ type: "block-start", index, blockType: "tool-call" });
      chunks.push({ type: "tool-call-delta", index, id, name: tool.name, argumentsDelta: tool.arguments });
      chunks.push({ type: "block-end", index, block });
    }
    if (!this.hasOutput() && !this.malformed) {
      throw Object.assign(new Error("Neuralwatt returned an empty response"), { code: "EMPTY_RESPONSE" });
    }
    if (this.usage) {
      chunks.push({
        type: "usage",
        usage: {
          inputTokens: this.usage.inputTokens,
          outputTokens: this.usage.outputTokens,
          cacheReadTokens: this.usage.cachedTokens,
          ...this.usage.totalTokens !== void 0 ? { totalTokens: this.usage.totalTokens } : {},
          ...this.usage.reasoningTokens !== void 0 ? { reasoningTokens: this.usage.reasoningTokens } : {}
        }
      });
    }
    chunks.push({ type: "finish", reason: { kind: mapFinishReason(this.finishReason) } });
    return chunks;
  }
  getUsage() {
    return this.usage;
  }
  getEnergy() {
    return this.energy;
  }
  getFinishReason() {
    return this.finishReason;
  }
  getToolCalls() {
    return [...this.tools.values()];
  }
};
function decodeCompleteResponse(completion) {
  const decoder = new ChatStreamDecoder();
  const data = completion ?? {};
  const choices = Array.isArray(data.choices) ? data.choices : [];
  const choice = choices[0] ?? {};
  const message = choice.message ?? {};
  const delta = {
    role: "assistant",
    content: typeof message.content === "string" ? message.content : "",
    reasoning_content: typeof message.reasoning_content === "string" ? message.reasoning_content : typeof message.reasoning === "string" ? message.reasoning : "",
    tool_calls: Array.isArray(message.tool_calls) ? message.tool_calls.map((call, index) => ({
      index,
      id: call.id,
      function: call.function
    })) : void 0
  };
  const chunks = decoder.push({ ...data, choices: [{ index: 0, delta, finish_reason: choice.finish_reason ?? "stop" }] });
  chunks.push(...decoder.finish());
  return { chunks, decoder };
}

// src/host/energy-reconcile.ts
var INITIAL_DELAY_MS = 2500;
var MIN_REQUEST_INTERVAL_MS = 4e3;
var RETRY_BASE_MS = 4e3;
var RETRY_MAX_MS = 3e4;
var MAX_WAIT_MS = 5 * 6e4;
var REQUEST_TIMEOUT_MS = 15e3;
var PAGE_LIMIT = 200;
var EnergyReconciler = class {
  constructor(options) {
    this.options = options;
    this.now = options.now ?? Date.now;
  }
  options;
  pending = [];
  groups = /* @__PURE__ */ new Map();
  now;
  abort = new AbortController();
  timer;
  scheduledAt = 0;
  lastRequestAt = Number.NEGATIVE_INFINITY;
  running = false;
  disposed = false;
  /** Queue a completed local record whose stream carried no measured energy. */
  track(input) {
    if (this.disposed || !input.requestId) return;
    const group = `${input.baseURL}
${input.accountId}
${input.proxyURL ?? ""}`;
    if (this.groups.get(group)?.unsupported) return;
    if (this.pending.some((item) => item.record === input.record)) return;
    this.pending.push({
      requestId: input.requestId,
      key: input.key,
      group,
      baseURL: input.baseURL.replace(/\/+$/, ""),
      proxyURL: input.proxyURL ?? "",
      record: input.record,
      enqueuedAt: this.now()
    });
    if (!this.running) {
      this.scheduleAt(Math.max(this.now() + INITIAL_DELAY_MS, this.lastRequestAt + MIN_REQUEST_INTERVAL_MS));
    }
  }
  dispose() {
    this.disposed = true;
    if (this.timer !== void 0) clearTimeout(this.timer);
    this.timer = void 0;
    this.pending.length = 0;
    this.abort.abort();
  }
  scheduleAt(at) {
    if (this.disposed || this.pending.length === 0) return;
    if (this.timer !== void 0 && this.scheduledAt <= at) return;
    if (this.timer !== void 0) clearTimeout(this.timer);
    this.scheduledAt = at;
    this.timer = setTimeout(() => {
      this.timer = void 0;
      this.scheduledAt = 0;
      void this.run().catch(() => {
      });
    }, Math.max(0, at - this.now()));
    this.timer.unref?.();
  }
  state(group) {
    let state = this.groups.get(group);
    if (!state) {
      state = { attempts: 0, blockedUntil: 0, unsupported: false };
      this.groups.set(group, state);
    }
    return state;
  }
  async run() {
    if (this.disposed || this.running) return;
    this.running = true;
    try {
      const cutoff = this.now() - MAX_WAIT_MS;
      for (let i = this.pending.length - 1; i >= 0; i--) {
        if (this.pending[i].enqueuedAt < cutoff) this.pending.splice(i, 1);
      }
      const queued = /* @__PURE__ */ new Map();
      for (const item of this.pending) {
        const list = queued.get(item.group);
        if (list) list.push(item);
        else queued.set(item.group, [item]);
      }
      const now = this.now();
      for (const [group, items] of queued) {
        if (this.disposed) break;
        const state = this.state(group);
        if (state.unsupported || now < state.blockedUntil) continue;
        try {
          await this.lookup(group, items, state);
        } catch {
          if (this.disposed) break;
          this.fail(state);
        }
      }
    } finally {
      this.running = false;
      this.scheduleNext();
    }
  }
  scheduleNext() {
    if (this.disposed || this.pending.length === 0) return;
    let next = Number.POSITIVE_INFINITY;
    for (const item of this.pending) {
      const state = this.state(item.group);
      if (state.unsupported) continue;
      next = Math.min(next, Math.max(this.now(), state.blockedUntil));
    }
    if (Number.isFinite(next)) this.scheduleAt(Math.max(next, this.lastRequestAt + MIN_REQUEST_INTERVAL_MS));
  }
  fail(state, minDelay = 0) {
    state.attempts += 1;
    const backoff = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.min(state.attempts - 1, 4));
    state.blockedUntil = this.now() + Math.max(backoff, minDelay);
  }
  async lookup(group, items, state) {
    const first = items[0];
    const earliest = Math.min(...items.map((item) => item.record.at));
    const start = new Date(earliest - 2 * 6e4).toISOString();
    const url = `${first.baseURL}/usage/requests?start_date=${encodeURIComponent(start)}&limit=${PAGE_LIMIT}`;
    this.lastRequestAt = this.now();
    const response = await this.options.http.fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${first.key}`,
        Accept: "application/json",
        "User-Agent": "dsh-neuralwatt"
      },
      signal: AbortSignal.any([this.abort.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
    }, first.proxyURL);
    if (this.disposed) return;
    if (!response.ok) {
      await response.body?.cancel().catch(() => {
      });
      if (response.status === 404 || response.status === 401 || response.status === 403) {
        state.unsupported = true;
        this.removeGroup(group);
        return;
      }
      if (response.status === 429) {
        const retryAfter = retryAfterMs(response.headers.get("retry-after")) ?? 6e4;
        this.fail(state, retryAfter);
        return;
      }
      this.fail(state);
      return;
    }
    let payload;
    try {
      payload = await response.json();
    } catch {
      this.fail(state);
      return;
    }
    const rows = payload && typeof payload === "object" ? payload.requests : void 0;
    if (!Array.isArray(rows)) {
      this.fail(state);
      return;
    }
    const byRequestId = /* @__PURE__ */ new Map();
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const data = row;
      if (typeof data.request_id === "string") byRequestId.set(data.request_id, data);
    }
    let recovered = 0;
    for (const item of items) {
      const row = byRequestId.get(item.requestId);
      if (!row) continue;
      const energy = energyFromUsageRow(row);
      this.remove(item);
      if (energy && this.options.usage.addEnergy(item.record, energy)) recovered += 1;
    }
    if (recovered > 0) this.options.onEnergy?.();
    if (this.pending.some((item) => item.group === group && !state.unsupported)) this.fail(state);
    else state.attempts = 0;
  }
  remove(item) {
    const index = this.pending.indexOf(item);
    if (index >= 0) this.pending.splice(index, 1);
  }
  removeGroup(group) {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      if (this.pending[i].group === group) this.pending.splice(i, 1);
    }
  }
};
function energyFromUsageRow(row) {
  const kwh = nonNegative(row.energy_kwh);
  const joules = nonNegative(row.energy_joules);
  if (kwh === void 0 && joules === void 0) return null;
  return {
    energyKwh: kwh ?? joules / 36e5,
    energyJoules: joules ?? kwh * 36e5
  };
}
function nonNegative(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : void 0;
}
function retryAfterMs(value) {
  if (!value) return void 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.max(1, seconds * 1e3);
  const date = Date.parse(value);
  if (Number.isFinite(date)) return Math.max(1, date - Date.now());
  return void 0;
}

// src/host/adapter.ts
var RETRYABLE_CODES = ["EMPTY_RESPONSE", "INVALID_TOOL_ARGUMENTS", "RATE_LIMIT", "SERVER", "TIMEOUT", "TRANSPORT", "MALFORMED_RESPONSE"];
var WS_PROBE_BACKOFF_MS = 5 * 6e4;
var MAX_TIMER_DELAY_MS = 2147483647;
function buildRetryPolicy(config) {
  const jitterRatio = 0.1;
  if (config.retryMode === "always") {
    return {
      mode: "always",
      backoff: {
        initialDelayMs: Math.min(500, config.maxRetryDelayMs),
        maxDelayMs: config.maxRetryDelayMs,
        jitterRatio
      }
    };
  }
  const growth = 2 ** Math.max(0, config.maxRetries - 1) * (1 + jitterRatio);
  return {
    mode: "normal",
    maxRetries: config.maxRetries,
    retryableCodes: [...RETRYABLE_CODES],
    backoff: {
      initialDelayMs: Math.min(500, config.maxRetryDelayMs, config.maxRetryDelayMs / growth),
      maxDelayMs: MAX_TIMER_DELAY_MS,
      jitterRatio
    }
  };
}
var WsUnsupportedError = class extends Error {
};
var NeuralwattAdapter = class extends LlmAdapter {
  constructor(options) {
    super();
    this.options = options;
    this.now = options.now ?? Date.now;
    this.energyReconciler = new EnergyReconciler({
      http: options.http,
      usage: options.usage,
      onEnergy: options.onUsage,
      now: this.now
    });
  }
  options;
  now;
  wsUnsupportedUntil = /* @__PURE__ */ new Map();
  providerRetryNotBefore = /* @__PURE__ */ new Map();
  energyReconciler;
  /** Stop background energy reconciliation. */
  dispose() {
    this.energyReconciler.dispose();
  }
  providerInfo(provider) {
    return { id: provider, name: DISPLAY_NAME };
  }
  providerRetryPolicy(_provider) {
    try {
      return resolveRetryPolicy(buildRetryPolicy(this.options.config()), "dsh-neuralwatt.retryPolicy");
    } catch {
      return void 0;
    }
  }
  imageRequestTarget(_provider, _model, image) {
    return { width: image.width, height: image.height, maxImageBytes: 20 * 1024 * 1024, imageTargetBytes: 5 * 1024 * 1024 };
  }
  async listModels(_provider) {
    const snapshot = this.options.catalog.getSnapshot();
    if (snapshot.fetchedAt === 0) void this.options.catalog.ensureFresh().catch(() => {
    });
    return this.options.catalog.enabledModels().map((model) => this.listEntry(model));
  }
  listEntry(model) {
    const inputModalities = model.inputModalities.filter((m) => m === "text" || m === "image");
    return {
      provider: PROVIDER_ID,
      id: model.id,
      name: model.name,
      inputModalities: inputModalities.length > 0 ? inputModalities : ["text"]
    };
  }
  async resolveModel(provider, model, signal) {
    if (provider !== PROVIDER_ID) throw new LlmError("This provider cannot use the Neuralwatt route", "NO_ADAPTER");
    if (!this.options.config().enabled) throw new LlmError("Neuralwatt is disabled", "NO_ADAPTER");
    let info = this.options.catalog.getSnapshot().models.find((m) => m.id === model);
    if (!info) {
      await this.options.catalog.ensureFresh().catch(() => {
      });
      signal?.throwIfAborted();
      info = this.options.catalog.getSnapshot().models.find((m) => m.id === model);
    }
    return this.resolvedInfo(model, info);
  }
  resolvedInfo(id, info) {
    if (!info) return { provider: PROVIDER_ID, id, name: id };
    const inputModalities = info.inputModalities.filter((m) => m === "text" || m === "image");
    const efforts = info.reasoning?.supportedEfforts ?? [];
    return {
      provider: PROVIDER_ID,
      id: info.id,
      name: info.name,
      ...info.description ? { description: info.description } : {},
      inputModalities: inputModalities.length > 0 ? inputModalities : ["text"],
      ...info.contextWindow > 0 ? { context: { contextWindow: info.contextWindow } } : {},
      ...efforts.length > 0 ? {
        reasoning: {
          efforts: efforts.map((effort) => ({ id: effort, name: effortName(effort) })),
          ...info.reasoning?.defaultEffort ? { defaultEffort: info.reasoning.defaultEffort } : {}
        }
      } : {}
    };
  }
  async prepareCall(provider, model, signal) {
    const config = structuredClone(this.options.config());
    const info = this.options.catalog.getSnapshot().models.find((m) => m.id === model);
    if (!config.enabled) throw new LlmError("Neuralwatt is disabled", "NO_ADAPTER");
    return {
      model: this.resolvedInfo(model, info),
      stream: (options) => this.streamWith(options, config)
    };
  }
  stream(options) {
    return this.streamWith(options, structuredClone(this.options.config()));
  }
  async *streamWith(options, config) {
    if (options.provider !== PROVIDER_ID) throw new LlmError("This provider cannot use the Neuralwatt route", "NO_ADAPTER");
    if (!config.enabled) throw new LlmError("Neuralwatt is disabled", "NO_ADAPTER");
    const now = this.now();
    const callerSignal = options.signal;
    if (callerSignal?.aborted) throw new LlmError("Neuralwatt request aborted", "ABORTED");
    if (config.accounts.filter((a) => a.enabled).length === 0) {
      throw new LlmError("Neuralwatt has no enabled account. Add an API key in Settings \u2192 Neuralwatt.", "MISSING_CREDENTIAL");
    }
    await this.waitForProviderRetry(config.baseURL, callerSignal);
    const timeoutController = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      timeoutController.abort(new Error("Neuralwatt request timeout"));
    }, config.requestTimeoutMs);
    timer.unref?.();
    const signals = [timeoutController.signal];
    if (callerSignal) signals.push(callerSignal);
    const signal = AbortSignal.any(signals);
    const started = this.now();
    try {
      const model = this.options.catalog.getSnapshot().models.find((m) => m.id === options.model);
      const supportsVision = model ? model.inputModalities.includes("image") : true;
      let payload;
      try {
        payload = await withTimeout(buildChatPayload(options, {
          supportsVision,
          attachments: this.options.attachments,
          signal
        }), config.requestPreparationTimeoutMs, "request preparation");
      } catch (error) {
        if (error instanceof LlmError) throw error;
        if (signal.aborted) throw this.abortError(callerSignal, timedOut);
        throw new LlmError(`Neuralwatt could not prepare the request: ${errorMessage(error)}`, "INVALID_REQUEST", { cause: error });
      }
      const sessionId = options.sessionId === void 0 ? void 0 : String(options.sessionId);
      const order = this.options.accounts.candidateOrder(sessionId);
      if (order.length === 0) throw new LlmError("Neuralwatt has no enabled account. Add an API key in Settings \u2192 Neuralwatt.", "MISSING_CREDENTIAL");
      let lastError;
      for (let i = 0; i < order.length; i++) {
        const accountId = order[i];
        const account = config.accounts.find((a) => a.id === accountId);
        if (!account || !account.enabled) continue;
        let key;
        try {
          key = await withTimeout(this.options.resolveKey(account.apiKeyEnv), config.requestPreparationTimeoutMs, "credential lookup");
        } catch (error) {
          lastError = error;
          continue;
        }
        if (!key) {
          lastError = new LlmError(`Neuralwatt account "${account.name}" has no API key configured`, "MISSING_CREDENTIAL");
          continue;
        }
        const ctx = { key, accountId, accountName: account.name, payload, model, config, signal };
        let emitted = false;
        try {
          for await (const chunk of this.attempt(ctx)) {
            if (chunk.type !== "usage" && chunk.type !== "finish") emitted = true;
            if (chunk.type === "usage") continue;
            if (chunk.type === "finish") continue;
            yield chunk;
          }
          const telemetry = ctx.telemetry ?? {};
          const usage = telemetry.usage;
          this.recordUsage(ctx, telemetry, started);
          if (sessionId) this.options.accounts.bindSession(sessionId, accountId);
          this.options.accounts.markUsed(accountId);
          this.options.onUsage?.();
          if (usage) {
            yield {
              type: "usage",
              usage: {
                inputTokens: usage.inputTokens,
                outputTokens: usage.outputTokens,
                cacheReadTokens: usage.cachedTokens,
                ...usage.totalTokens !== void 0 ? { totalTokens: usage.totalTokens } : {},
                ...usage.reasoningTokens !== void 0 ? { reasoningTokens: usage.reasoningTokens } : {}
              }
            };
          }
          yield { type: "finish", reason: { kind: mapReason(telemetry.telemetry?.finishReason) } };
          return;
        } catch (error) {
          if (signal.aborted) throw this.abortError(callerSignal, timedOut);
          lastError = error;
          if (emitted) throw this.deferLongRetryAfter(error, config);
          if (i < order.length - 1 && isFailoverError(error)) continue;
          throw this.deferLongRetryAfter(error, config);
        }
      }
      throw this.deferLongRetryAfter(lastError instanceof LlmError ? lastError : new LlmError(`Neuralwatt request failed: ${errorMessage(lastError)}`, "TRANSPORT", { cause: lastError }), config);
    } finally {
      clearTimeout(timer);
    }
  }
  /**
   * DSH's retry service does not issue a retry when the provider asks for a
   * longer wait than the policy's `maxDelayMs` (normal mode skips the retry
   * outright). This covers the remaining cases beyond the policy ceiling
   * (Always mode, or delays beyond the timer maximum): report the ceiling so
   * the retry still happens, remember the provider's full deadline, and let
   * the next request to that gateway wait out the remainder before it is sent.
   */
  deferLongRetryAfter(error, config) {
    if (!(error instanceof LlmError)) return error;
    const retryAfter = error.failure.providerRetryAfterMs;
    const policyMax = config.retryMode === "always" ? config.maxRetryDelayMs : MAX_TIMER_DELAY_MS;
    if (retryAfter === void 0 || retryAfter <= policyMax) return error;
    const retryable = config.retryMode === "always" || config.maxRetries > 0 && RETRYABLE_CODES.includes(error.failure.code);
    if (!retryable) return error;
    const key = retryKey(config.baseURL);
    const notBefore = Date.now() + retryAfter;
    const current = this.providerRetryNotBefore.get(key);
    if (current === void 0 || notBefore > current) this.providerRetryNotBefore.set(key, notBefore);
    return LlmError.fromFailure({ ...error.failure, providerRetryAfterMs: policyMax }, { cause: error });
  }
  async waitForProviderRetry(baseURL, signal) {
    const key = retryKey(baseURL);
    while (true) {
      const notBefore = this.providerRetryNotBefore.get(key);
      if (notBefore === void 0) return;
      const remaining = notBefore - Date.now();
      if (remaining <= 0) {
        if (this.providerRetryNotBefore.get(key) === notBefore) this.providerRetryNotBefore.delete(key);
        return;
      }
      await sleep(Math.min(remaining, MAX_TIMER_DELAY_MS), signal);
    }
  }
  abortError(callerSignal, timedOut) {
    if (timedOut || !callerSignal?.aborted) return new LlmError("Neuralwatt request timed out", "TIMEOUT");
    return new LlmError("Neuralwatt request aborted", "ABORTED");
  }
  recordUsage(ctx, telemetry, startedAt) {
    const now = this.now();
    const usage = telemetry.usage;
    const energy = telemetry.energy;
    const timing = telemetry.timing;
    const inputTokens = usage?.inputTokens ?? 0;
    const outputTokens = usage?.outputTokens ?? 0;
    const cachedTokens = usage?.cachedTokens ?? 0;
    const cost = ctx.model ? estimateCostUsd(ctx.model.pricing, { inputTokens, cachedTokens, outputTokens }) : null;
    const sentAt = timing?.sentAt;
    const ttftMs = sentAt !== void 0 && timing?.firstTokenAt !== void 0 ? Math.max(0, timing.firstTokenAt - sentAt) : void 0;
    const decodeMs = timing?.firstTokenAt !== void 0 && timing?.lastTokenAt !== void 0 ? Math.max(0, timing.lastTokenAt - timing.firstTokenAt) : void 0;
    const finishedAt = timing?.lastTokenAt ?? timing?.completedAt;
    const durationMs = sentAt !== void 0 && finishedAt !== void 0 ? Math.max(0, finishedAt - sentAt) : Math.max(0, now - startedAt);
    const record = {
      at: now,
      accountId: ctx.accountId,
      accountName: ctx.accountName,
      model: ctx.model?.id ?? String(ctx.payload.model),
      requestedModel: String(ctx.payload.model),
      inputTokens,
      outputTokens,
      cachedTokens,
      ...usage?.reasoningTokens !== void 0 ? { reasoningTokens: usage.reasoningTokens } : {},
      ...energy?.energyKwh !== void 0 ? { energyKwh: energy.energyKwh } : {},
      ...energy?.energyJoules !== void 0 ? { energyJoules: energy.energyJoules } : {},
      ...cost !== null ? { costUsd: cost } : {},
      durationMs,
      ...ttftMs !== void 0 ? { ttftMs } : {},
      ...decodeMs !== void 0 && decodeMs >= MIN_DECODE_WINDOW_MS ? { decodeMs } : {},
      ...telemetry.telemetry?.finishReason ? { finishReason: telemetry.telemetry.finishReason } : {}
    };
    this.options.usage.record(record);
    if (energy?.energyKwh === void 0 && energy?.energyJoules === void 0 && telemetry.requestId && typeof this.options.usage.addEnergy === "function") {
      this.energyReconciler.track({
        requestId: telemetry.requestId,
        key: ctx.key,
        accountId: ctx.accountId,
        baseURL: ctx.config.baseURL,
        proxyURL: ctx.config.proxyURL,
        record
      });
    }
  }
  /** One account attempt. Yields content/usage/finish chunks; throws typed LlmErrors. */
  async *attempt(ctx) {
    const { config } = ctx;
    const base = config.baseURL.replace(/\/+$/, "");
    const url = `${base}/chat/completions`;
    const started = this.now();
    const wsKey = `${config.baseURL}|${config.proxyURL}`;
    const probeBlocked = (this.wsUnsupportedUntil.get(wsKey) ?? 0) > started;
    let result;
    if (config.transport === "websocket" && !probeBlocked) {
      const ws = this.streamWebSocket(ctx, url);
      let yielded = false;
      try {
        const first = await ws.next();
        if (first.done) throw new WsUnsupportedError("websocket closed before any response");
        yielded = true;
        yield first.value;
        for (; ; ) {
          const next = await ws.next();
          if (next.done) break;
          yield next.value;
        }
        result = ws;
      } catch (error) {
        if (yielded) {
          throw error instanceof LlmError ? error : this.transportError(error, ctx.signal);
        }
        if (!(error instanceof WsUnsupportedError)) {
          if (error instanceof LlmError && ["ABORTED", "TIMEOUT"].includes(error.code) && ctx.signal.aborted) throw error;
        }
        this.wsUnsupportedUntil.set(wsKey, this.now() + WS_PROBE_BACKOFF_MS);
      }
      if (result) return;
    }
    yield* this.streamHttp(ctx, url, started);
  }
  transportError(error, signal) {
    if (error instanceof LlmError) return error;
    return new LlmError(`Neuralwatt transport error: ${errorMessage(error)}`, "TRANSPORT", { cause: error });
  }
  async *streamHttp(ctx, url, started) {
    const telemetry = {};
    const timing = {};
    telemetry.timing = timing;
    ctx.telemetry = telemetry;
    let response;
    try {
      timing.sentAt = this.now();
      response = await this.options.http.fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ctx.key}`,
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          "User-Agent": "dsh-neuralwatt"
        },
        body: JSON.stringify(ctx.payload),
        signal: ctx.signal
      }, ctx.config.proxyURL);
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      throw new LlmError(`Neuralwatt request failed: ${errorMessage(error)}`, "TRANSPORT", { cause: error });
    }
    if (!response.ok) throw await httpError(response);
    const requestId = response.headers.get("x-request-id")?.trim();
    if (requestId) telemetry.requestId = requestId;
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const json = await response.json().catch(() => {
        throw new LlmError("Neuralwatt returned invalid JSON", "MALFORMED_RESPONSE");
      });
      if (json && typeof json === "object" && "error" in json && !("choices" in json)) {
        throw gatewayError(json.error);
      }
      const { chunks, decoder: decoder2 } = decodeCompleteResponse(json);
      timing.completedAt = this.now();
      telemetry.usage = decoder2.getUsage() ?? void 0;
      telemetry.energy = decoder2.getEnergy() ?? void 0;
      telemetry.telemetry = { finishReason: decoder2.getFinishReason() ?? "stop" };
      for (const chunk of chunks) yield chunk;
      return;
    }
    const body = response.body;
    if (!body) throw new LlmError("Neuralwatt returned an empty response body", "EMPTY_RESPONSE");
    const reader = body.getReader();
    const textDecoder = new TextDecoder();
    let commentEnergy;
    const parser = new SseParser((comment) => {
      if (!comment.startsWith("energy ")) return;
      try {
        const energy = normalizeEnergy(JSON.parse(comment.slice("energy ".length)));
        if (energy) commentEnergy = energy;
      } catch {
      }
    });
    const decoder = new ChatStreamDecoder();
    let finished = false;
    const clock = this.now;
    const handlePayload = function* (payload) {
      const trimmed = payload.trim();
      if (trimmed.length === 0) return;
      if (trimmed === "[DONE]") {
        finished = true;
        return;
      }
      let json;
      try {
        json = JSON.parse(trimmed);
      } catch {
        throw new LlmError("Neuralwatt sent malformed stream data", "MALFORMED_RESPONSE");
      }
      if (json && typeof json === "object" && "error" in json && json.error) {
        throw gatewayError(json.error);
      }
      const chunks = decoder.push(json);
      if (carriesGeneratedToken(json)) markGeneratedToken(timing, clock());
      yield* chunks;
    };
    try {
      while (!finished) {
        const read = await readWithIdle(reader, ctx.config.streamIdleTimeoutMs);
        if (read.done) break;
        const text = textDecoder.decode(read.value, { stream: true });
        for (const payload of parser.push(text)) yield* handlePayload(payload);
      }
      if (!finished) {
        for (const payload of parser.push(textDecoder.decode())) yield* handlePayload(payload);
        for (const payload of parser.flush()) yield* handlePayload(payload);
      }
      timing.completedAt = this.now();
      telemetry.usage = decoder.getUsage() ?? void 0;
      telemetry.energy = commentEnergy ?? decoder.getEnergy() ?? void 0;
      telemetry.telemetry = { finishReason: decoder.getFinishReason() ?? "stop" };
      for (const chunk of decoder.finish()) yield chunk;
    } finally {
      try {
        await reader.cancel();
      } catch {
      }
    }
  }
  /**
   * Best-effort WebSocket transport. Neuralwatt's public gateway documents
   * HTTP SSE only; when a gateway speaks the same JSON stream objects over a
   * WebSocket upgrade of the chat-completions endpoint this consumes them as
   * text frames. Any handshake/protocol failure falls back to SSE.
   */
  async *streamWebSocket(ctx, httpUrl) {
    const wsUrl = httpUrl.replace(/^http/i, "ws");
    const telemetry = {};
    const timing = {};
    telemetry.timing = timing;
    ctx.telemetry = telemetry;
    const ws = new WebSocket(wsUrl, {
      headers: { Authorization: `Bearer ${ctx.key}`, "User-Agent": "dsh-neuralwatt" },
      ...ctx.config.proxyURL ? { dispatcher: this.options.http.dispatcherFor(ctx.config.proxyURL) } : {}
    });
    const openTimeout = Math.min(15e3, ctx.config.requestPreparationTimeoutMs);
    let opened = false;
    let closed = false;
    let failed;
    const decoder = new ChatStreamDecoder();
    const queue = [];
    let wake;
    const notify = () => {
      const w = wake;
      wake = void 0;
      w?.();
    };
    ws.addEventListener("open", () => {
      opened = true;
      try {
        timing.sentAt = this.now();
        ws.send(JSON.stringify(ctx.payload));
      } catch (error) {
        failed = error;
        ws.close();
      }
      notify();
    });
    ws.addEventListener("message", (event) => {
      try {
        const data = event.data;
        const text = typeof data === "string" ? data : data instanceof ArrayBuffer ? new TextDecoder().decode(data) : ArrayBuffer.isView(data) ? new TextDecoder().decode(data) : String(data);
        for (const line of text.split(/\r?\n/)) {
          let trimmed = line.trim();
          if (!trimmed) continue;
          if (trimmed.startsWith("data:")) trimmed = trimmed.slice(5).trim();
          if (!trimmed || trimmed === "[DONE]") continue;
          const json = JSON.parse(trimmed);
          if (json && typeof json === "object" && "error" in json && json.error) {
            failed = gatewayError(json.error);
            ws.close();
            break;
          }
          if (carriesGeneratedToken(json)) markGeneratedToken(timing, this.now());
          queue.push(...decoder.push(json));
        }
      } catch (error) {
        failed = error;
        try {
          ws.close();
        } catch {
        }
      }
      notify();
    });
    ws.addEventListener("close", () => {
      closed = true;
      notify();
    });
    ws.addEventListener("error", () => {
      failed ??= new WsUnsupportedError("websocket connection failed");
      notify();
    });
    const deadline = Date.now() + openTimeout;
    while (!opened && !closed && !failed) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        try {
          ws.close();
        } catch {
        }
        ;
        throw new WsUnsupportedError("websocket handshake timed out");
      }
      await new Promise((resolve2) => {
        wake = resolve2;
        const timer = setTimeout(resolve2, Math.min(remaining, 250));
        setTimeout(() => clearTimeout(timer), 500).unref?.();
      });
    }
    if (!opened) throw new WsUnsupportedError(failed instanceof Error ? failed.message : "websocket unavailable");
    let idleDeadline = Date.now() + ctx.config.streamIdleTimeoutMs;
    let gotAny = false;
    for (; ; ) {
      while (queue.length > 0) {
        gotAny = true;
        idleDeadline = Date.now() + ctx.config.streamIdleTimeoutMs;
        yield queue.shift();
      }
      if (failed) {
        try {
          ws.close();
        } catch {
        }
        if (!gotAny) throw failed instanceof LlmError ? failed : new WsUnsupportedError(errorMessage(failed));
        throw failed instanceof LlmError ? failed : new LlmError(`Neuralwatt websocket error: ${errorMessage(failed)}`, "TRANSPORT", { cause: failed });
      }
      if (closed) break;
      if (Date.now() > idleDeadline) {
        try {
          ws.close();
        } catch {
        }
        ;
        throw new LlmError("Neuralwatt stream idle timeout", "TIMEOUT");
      }
      await new Promise((resolve2) => {
        wake = resolve2;
        const timer = setTimeout(resolve2, 200);
        timer.unref?.();
      });
    }
    if (!gotAny) throw new WsUnsupportedError("websocket closed without a response");
    timing.completedAt = this.now();
    telemetry.usage = decoder.getUsage() ?? void 0;
    telemetry.energy = decoder.getEnergy() ?? void 0;
    telemetry.telemetry = { finishReason: decoder.getFinishReason() ?? "stop" };
    for (const chunk of decoder.finish()) yield chunk;
  }
};
function markGeneratedToken(timing, at) {
  if (timing.firstTokenAt === void 0) timing.firstTokenAt = at;
  timing.lastTokenAt = at;
}
function carriesGeneratedToken(json) {
  if (!json || typeof json !== "object") return false;
  const choices = json.choices;
  if (!Array.isArray(choices)) return false;
  for (const choice of choices) {
    if (!choice || typeof choice !== "object") continue;
    const delta = choice.delta;
    if (!delta || typeof delta !== "object") continue;
    const d = delta;
    if (typeof d.content === "string" && d.content.length > 0) return true;
    if (typeof d.reasoning_content === "string" && d.reasoning_content.length > 0) return true;
    if (typeof d.reasoning === "string" && d.reasoning.length > 0) return true;
    if (Array.isArray(d.tool_calls) && d.tool_calls.length > 0) return true;
    if (d.function_call !== void 0 && d.function_call !== null) return true;
  }
  return false;
}
function effortName(effort) {
  return effort.length === 0 ? effort : effort[0].toUpperCase() + effort.slice(1);
}
function mapReason(reason) {
  if (reason === "tool_calls" || reason === "function_call") return "tool-calls";
  if (reason === "length") return "max-tokens";
  return "stop";
}
function isFailoverError(error) {
  if (!(error instanceof LlmError)) return true;
  return ["AUTH", "RATE_LIMIT", "QUOTA", "MISSING_CREDENTIAL", "INVALID_CREDENTIAL", "HTTP_402", "HTTP_403", "HTTP_429", "TRANSPORT"].includes(error.code);
}
async function readWithIdle(reader, idleMs) {
  let timer;
  try {
    return await Promise.race([
      reader.read(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new LlmError(`Neuralwatt stream idle for ${Math.round(idleMs / 1e3)}s`, "TIMEOUT")), idleMs);
        timer.unref?.();
      })
    ]);
  } finally {
    if (timer !== void 0) clearTimeout(timer);
  }
}
async function withTimeout(promise, ms, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new LlmError(`Neuralwatt ${label} timed out after ${ms} ms`, "TIMEOUT")), ms);
        timer.unref?.();
      })
    ]);
  } finally {
    if (timer !== void 0) clearTimeout(timer);
  }
}
function retryKey(baseURL) {
  return baseURL.replace(/\/+$/, "");
}
function sleep(ms, signal) {
  return new Promise((resolve2, reject) => {
    let timer;
    const onAbort = () => {
      clearTimeout(timer);
      reject(new LlmError("Neuralwatt request aborted", "ABORTED"));
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve2();
    }, ms);
    timer.unref?.();
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
function retryAfterMs2(value) {
  if (!value) return void 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.max(1, seconds * 1e3);
  const date = Date.parse(value);
  if (Number.isFinite(date)) return Math.max(1, date - Date.now());
  return void 0;
}
function gatewayError(raw) {
  const error = typeof raw === "object" && raw !== null ? raw : { message: String(raw) };
  const message = typeof error.message === "string" && error.message.length > 0 ? error.message : "Neuralwatt gateway error";
  const status = typeof error.status === "number" ? error.status : typeof error.code === "number" ? error.code : void 0;
  const codeText = String(error.code ?? error.type ?? "");
  if (status === 429 || /rate.?limit/i.test(codeText)) return new LlmError(`Neuralwatt: ${message}`, "RATE_LIMIT", { status: 429 });
  if (/context|too many tokens|maximum.*(length|token)/i.test(message)) return new LlmError(`Neuralwatt: ${message}`, "CONTEXT_WINDOW_EXCEEDED");
  return new LlmError(`Neuralwatt: ${message}`, status === 401 || status === 403 ? "AUTH" : "INVALID_REQUEST", status ? { status } : void 0);
}
async function httpError(response) {
  const status = response.status;
  const text = await response.text().catch(() => "");
  let message = text;
  try {
    const parsed = JSON.parse(text);
    const error = parsed.error ?? parsed;
    if (typeof error.message === "string") message = error.message;
    else if (typeof parsed.detail === "string") message = parsed.detail;
  } catch {
  }
  message = message.replace(/\s+/g, " ").trim().slice(0, 400);
  const detail = message.length > 0 ? `: ${message}` : "";
  const summary = `Neuralwatt request failed (HTTP ${status})${detail}`;
  const options = { status };
  const retryAfter = retryAfterMs2(response.headers.get("retry-after"));
  if (retryAfter !== void 0) options.providerRetryAfterMs = retryAfter;
  if (status === 401) return new LlmError(summary, "AUTH", options);
  if (status === 402) return new LlmError(summary, "QUOTA", options);
  if (status === 403) return /quota|credit|budget|limit|insufficient/i.test(message) ? new LlmError(summary, "QUOTA", options) : new LlmError(summary, "AUTH", options);
  if (status === 404) return new LlmError(summary, /model/i.test(message) ? "UNKNOWN_MODEL" : "HTTP_404", options);
  if (status === 408) return new LlmError(summary, "TIMEOUT", options);
  if (status === 429) return new LlmError(summary, "RATE_LIMIT", options);
  if (status >= 500) return new LlmError(summary, "SERVER", options);
  if (/context|too many tokens|maximum.*(length|token)|exceeds.*context/i.test(message)) return new LlmError(summary, "CONTEXT_WINDOW_EXCEEDED", options);
  if (/model.*(not found|not exist|unknown|not supported|does not exist)/i.test(message)) return new LlmError(summary, "UNKNOWN_MODEL", options);
  return new LlmError(summary, "INVALID_REQUEST", options);
}

// src/host/server.ts
var HttpError = class extends Error {
  constructor(message, status = 400, code = "BAD_REQUEST") {
    super(message);
    this.status = status;
    this.code = code;
  }
  status;
  code;
};
function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-length": Buffer.byteLength(body)
  });
  res.end(body);
}
async function readJsonBody(req, maxBytes = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > maxBytes) throw new HttpError("Request body too large", 413, "BODY_TOO_LARGE");
    chunks.push(buffer);
  }
  if (size === 0) return {};
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError("Request body must be valid JSON", 400, "INVALID_JSON");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new HttpError("Request body must be a JSON object", 400, "INVALID_JSON");
  return parsed;
}
function parseRange(value) {
  return value && ANALYTICS_RANGES.includes(value) ? value : "30d";
}
function parseLocale(value) {
  return value && /^[a-zA-Z-]{2,12}$/.test(value) ? value : "en";
}
function queryOf(url) {
  const index = url.indexOf("?");
  return new URLSearchParams(index >= 0 ? url.slice(index + 1) : "");
}
function registerServerRoutes(ctx, handlers) {
  ctx.inject(["webServer"], (scope) => {
    const webServer = scope.webServer;
    scope.effect(() => {
      const disposes = [];
      const handle = (name2, method, invoke) => {
        const path = `${API_PREFIX}/${name2}`;
        try {
          disposes.push(webServer.register({
            kind: "exact",
            path,
            handler: async (req, res) => {
              try {
                if ((req.method ?? "GET").toUpperCase() !== method) {
                  res.setHeader("allow", method);
                  sendJson(res, 405, { ok: false, error: `Use ${method} for ${path}`, code: "METHOD_NOT_ALLOWED" });
                  return;
                }
                const url = req.url ?? path;
                const query = queryOf(url);
                const body = method === "POST" ? await readJsonBody(req) : {};
                const value = await invoke(req, res, query, body);
                sendJson(res, 200, { ok: true, value });
              } catch (error) {
                const status = error instanceof HttpError ? error.status : 500;
                const code = error instanceof HttpError ? error.code : "INTERNAL";
                let message = error instanceof Error ? error.message : String(error);
                if (!(error instanceof HttpError)) message = `Neuralwatt: ${message}`;
                if (status >= 500) ctx.logger?.warn?.(`dsh-neuralwatt: ${path} failed: ${message}`);
                sendJson(res, status, { ok: false, error: message, code });
              }
            }
          }));
        } catch (error) {
          ctx.logger?.warn?.(`dsh-neuralwatt: could not register ${path}: ${String(error)}`);
        }
      };
      handle("state", "GET", (_req, _res, query) => handlers.state(query));
      handle("analytics", "GET", (_req, _res, query) => handlers.analytics(query));
      handle("settings", "POST", (_req, _res, _query, body) => handlers.settings(body));
      handle("accounts", "POST", (_req, _res, _query, body) => handlers.accounts(body));
      handle("models", "POST", (_req, _res, _query, body) => handlers.models(body));
      handle("quota", "POST", (_req, _res, _query, body) => handlers.quota(body));
      return () => {
        for (const dispose of disposes.splice(0)) {
          try {
            dispose();
          } catch {
          }
        }
      };
    });
  });
}

// src/index.ts
var name = "dsh-neuralwatt";
var inject = ["llm"];
function packageVersion() {
  try {
    return String(createRequire(import.meta.url)("../package.json").version ?? "0.0.0");
  } catch {
    return "0.0.0";
  }
}
function apply(ctx, raw) {
  const live = isLiveConfig(raw) ? raw : Config(raw ?? {});
  const current = () => readConfig(live);
  current();
  const version = packageVersion();
  const http = new HttpTransport();
  const ledger = new UsageLedger();
  const editorOf = () => ctx.get("configEditor");
  const entryOf = () => ctx.fiber.entry;
  const writable = () => editorOf() !== void 0 && entryOf() !== void 0;
  const writeConfig = async (patch) => {
    const editor = editorOf();
    const entry = entryOf();
    if (!editor || !entry) throw new Error("Live settings are unavailable in this profile (no configuration editor is mounted)");
    await editor.edit(entry, (currentRaw) => ({ ...currentRaw, ...patch }));
  };
  let registration;
  let routeError;
  const migration = {
    done: false,
    busy: false,
    retries: 0,
    timer: void 0,
    note: void 0
  };
  const refreshPickers = () => {
    try {
      ctx.emit("llm/models-updated", PROVIDER_ID);
    } catch {
    }
  };
  let catalog;
  const accounts = new AccountService({
    ctx,
    config: current,
    writeConfig,
    http,
    resolveKey: async (ref) => {
      const value = await resolveCredentialRef(ctx, credentialRef2(ref));
      return value && value.trim().length > 0 ? value.trim() : void 0;
    }
  });
  catalog = new ModelCatalog({
    config: current,
    http,
    resolveKey: async (ref) => {
      try {
        const value = await resolveCredentialRef(ctx, credentialRef2(ref));
        return value && value.trim().length > 0 ? value.trim() : void 0;
      } catch {
        return void 0;
      }
    },
    applyVisibility: async (next) => {
      const config = current();
      if (sameVisibility(config, next)) return;
      await writeConfig(next);
      refreshPickers();
    },
    onSnapshot: () => {
      refreshPickers();
    }
  });
  const adapter = new NeuralwattAdapter({
    config: current,
    http,
    accounts,
    catalog,
    usage: ledger,
    resolveKey: async (ref) => {
      const value = await resolveCredentialRef(ctx, credentialRef2(ref));
      return value && value.trim().length > 0 ? value.trim() : void 0;
    },
    attachments: () => ctx.get("attachments"),
    onUsage: () => {
      refreshPickers();
    }
  });
  const syncAdapter = () => {
    const config = current();
    if (config.enabled && !registration) {
      try {
        registration = ctx.llm.registerAdapter([PROVIDER_ID], adapter);
        routeError = void 0;
        ctx.logger?.info?.("dsh-neuralwatt: provider route registered");
      } catch (error) {
        routeError = error instanceof Error ? error.message : String(error);
        ctx.logger?.warn?.(`dsh-neuralwatt: could not register provider "${PROVIDER_ID}": ${routeError}`);
        queueMigration();
      }
    } else if (!config.enabled && registration) {
      registration();
      registration = void 0;
      routeError = void 0;
    }
  };
  let policyKey = "";
  let endpointKey = "";
  let pickerKey = "";
  const sync = () => {
    const config = current();
    const nextPolicy = JSON.stringify(buildRetryPolicy(config));
    if (registration && nextPolicy !== policyKey) {
      try {
        registration.replace([PROVIDER_ID]);
      } catch {
      }
    }
    policyKey = nextPolicy;
    syncAdapter();
    const nextEndpoint = JSON.stringify([
      config.baseURL,
      config.proxyURL,
      config.accounts.map((a) => [a.id, a.apiKeyEnv, a.enabled])
    ]);
    if (nextEndpoint !== endpointKey) {
      endpointKey = nextEndpoint;
      catalog.invalidate();
      void catalog.ensureFresh(true).catch(() => {
      });
    }
    const nextPicker = pickerSettingsKey(config);
    if (nextPicker !== pickerKey) {
      pickerKey = nextPicker;
      refreshPickers();
    }
  };
  async function migrateLegacyPiAi() {
    if (migration.done || migration.busy) return "none";
    const editor = editorOf();
    if (!editor || typeof editor.entries !== "function" || !entryOf()) return "not-ready";
    let entries;
    try {
      entries = editor.entries();
    } catch {
      return "not-ready";
    }
    const pi = entries.find((candidate) => candidate.options?.name === "@deepseek-ai/dsh-llm-pi-ai");
    if (!pi) return "not-ready";
    const providers = pi.options?.config?.providers;
    const legacy = providers && typeof providers === "object" ? providers.neuralwatt : void 0;
    if (legacy === void 0) return "none";
    if (!current().enabled) return "none";
    migration.busy = true;
    try {
      const change = (currentRaw) => {
        const existing = currentRaw.providers && typeof currentRaw.providers === "object" ? currentRaw.providers : {};
        const nextProviders = { ...existing };
        delete nextProviders.neuralwatt;
        return { ...currentRaw, providers: nextProviders };
      };
      if (typeof editor.editRow === "function") await editor.editRow(pi, change);
      else await editor.edit(pi, change);
      const plan = planLegacyMigration(legacy, current());
      const patch = {};
      if (plan.account) patch.accounts = [plan.account];
      if (plan.baseURL) patch.baseURL = plan.baseURL;
      if (Object.keys(patch).length > 0) await writeConfig(patch);
      migration.done = true;
      migration.retries = 0;
      migration.note = plan.account ? `Migrated the existing Neuralwatt provider from llm-pi-ai: credential ${plan.account.apiKeyEnv} now feeds the "${plan.account.name}" account.` : "Migrated the existing Neuralwatt provider from llm-pi-ai. Review the account pool and gateway URL.";
      ctx.logger?.info?.("dsh-neuralwatt: " + migration.note);
      sync();
      return "migrated";
    } catch (error) {
      ctx.logger?.warn?.(`dsh-neuralwatt: could not migrate the legacy llm-pi-ai Neuralwatt provider yet: ${errorMessage(error)}`);
      return "not-ready";
    } finally {
      migration.busy = false;
    }
  }
  function queueMigration() {
    if (migration.done || migration.busy || migration.timer !== void 0 || migration.retries >= 8) return;
    if (!current().enabled) return;
    migration.retries += 1;
    migration.timer = setTimeout(() => {
      migration.timer = void 0;
      void migrateLegacyPiAi().then((result) => {
        if (result === "migrated") {
          sync();
          return;
        }
        if (result === "not-ready" && !registration) queueMigration();
      });
    }, 350);
    migration.timer.unref?.();
  }
  ctx.effect(() => {
    sync();
    const startMigration = () => {
      void migrateLegacyPiAi().then((result) => {
        if (result === "migrated") sync();
        else if (result === "not-ready") queueMigration();
      });
    };
    if (current().enabled) startMigration();
    void catalog.load().then(() => catalog.ensureFresh()).catch(() => {
    });
    void ledger.load().catch(() => {
    });
    void accounts.refreshAll(false).catch(() => {
    });
    const onVolatile = () => {
      sync();
    };
    const stop = ctx.on("loader/volatile-update", onVolatile);
    const onAdapters = () => {
      if (!current().enabled || registration) return;
      const timer = setTimeout(() => {
        if (!current().enabled || registration) return;
        syncAdapter();
        if (!registration) queueMigration();
      }, 0);
      timer.unref?.();
    };
    const stopAdapters = ctx.on("llm/adapters-updated", onAdapters);
    return () => {
      if (migration.timer !== void 0) clearTimeout(migration.timer);
      migration.timer = void 0;
      try {
        stop();
      } catch {
      }
      try {
        stopAdapters();
      } catch {
      }
      registration?.();
      registration = void 0;
      adapter.dispose();
      accounts.dispose();
      void http.dispose();
      void ledger.dispose();
    };
  });
  ctx.effect(() => {
    const timer = setInterval(() => {
      if (!current().enabled) return;
      void accounts.backgroundRefresh().catch(() => {
      });
      void catalog.ensureFresh().catch(() => {
      });
    }, 3e4);
    timer.unref?.();
    return () => {
      clearInterval(timer);
    };
  });
  const analyticsOf = (range, locale, accountId, models) => {
    const names = {};
    for (const model of catalog.getSnapshot().models) names[model.id] = model.name;
    return ledger.report(range, {
      locale,
      modelNames: names,
      ...accountId ? { accountId } : {},
      ...models && models.length > 0 ? { models } : {}
    });
  };
  const buildState = async (range, locale) => {
    await catalog.load().catch(() => {
    });
    await ledger.load().catch(() => {
    });
    const config = current();
    const accountViews = await accounts.accountsView();
    return {
      version,
      writable: writable(),
      config,
      accounts: accountViews,
      catalog: catalog.getSnapshot(),
      enabledModelIds: catalog.enabledModels().map((m) => m.id),
      analytics: analyticsOf(range, locale),
      sessionRoutes: accounts.sessionRoutes(),
      updatedAt: Date.now(),
      busy: false,
      ...routeError ? { routeError } : {},
      ...migration.note ? { migrationNote: migration.note } : {}
    };
  };
  const mapError = (error) => {
    if (error instanceof HttpError) throw error;
    if (error instanceof AccountError) throw new HttpError(error.message, error.status, error.code);
    if (error instanceof SettingsError) throw new HttpError(error.message, 400, error.code);
    if (error instanceof LlmError2) throw new HttpError(error.message, 400, error.code);
    throw error;
  };
  registerServerRoutes(ctx, {
    state: async (query) => {
      const range = parseRange(query.get("range"));
      const locale = parseLocale(query.get("locale"));
      return buildState(range, locale);
    },
    analytics: async (query) => {
      const range = parseRange(query.get("range"));
      const locale = parseLocale(query.get("locale"));
      const account = query.get("account");
      const models = query.getAll("model").filter((model) => model.length > 0);
      return analyticsOf(range, locale, account && account !== "all" ? account : void 0, models);
    },
    settings: async (body) => {
      if (!writable()) throw new HttpError("Settings are read-only in this profile", 409, "READ_ONLY");
      try {
        const patch = validateSettingsPatch(body.patch);
        await writeConfig(patch);
        sync();
        return { saved: true, keys: Object.keys(patch) };
      } catch (error) {
        return mapError(error);
      }
    },
    accounts: async (body) => {
      const action = String(body.action ?? "");
      try {
        if (action === "add") {
          const account = await accounts.addAccount({ name: body.name, apiKey: body.apiKey, enabled: body.enabled });
          sync();
          return { account };
        }
        if (action === "update") {
          const account = await accounts.updateAccount(String(body.id ?? ""), { name: body.name, enabled: body.enabled, apiKey: body.apiKey });
          sync();
          return { account };
        }
        if (action === "remove") {
          if (typeof body.id !== "string") throw new AccountError("Account id is required", 400, "INVALID_ID");
          await accounts.removeAccount(body.id);
          sync();
          return { removed: true };
        }
        if (action === "session-pin") {
          if (typeof body.sessionId !== "string" || body.sessionId.length === 0) throw new AccountError("Session id is required", 400, "INVALID_SESSION");
          accounts.setSessionPin(body.sessionId, body.accountId === null || body.accountId === void 0 ? null : String(body.accountId));
          return { pinned: true };
        }
        throw new AccountError(`Unknown account action: ${action}`, 400, "INVALID_ACTION");
      } catch (error) {
        return mapError(error);
      }
    },
    models: async (body) => {
      const action = String(body.action ?? "");
      try {
        if (action === "refresh") {
          if (!current().enabled) throw new HttpError("Neuralwatt is disabled", 409, "DISABLED");
          await catalog.ensureFresh(true);
          const snapshot = catalog.getSnapshot();
          if (snapshot.error && snapshot.models.length === 0) throw new HttpError(snapshot.error, 502, "CATALOG_FAILED");
          refreshPickers();
          return { models: snapshot.models.length, stale: snapshot.stale, error: snapshot.error ?? null };
        }
        if (action === "set-enabled") {
          if (!writable()) throw new HttpError("Settings are read-only in this profile", 409, "READ_ONLY");
          const id = typeof body.id === "string" ? body.id : "";
          if (!id) throw new HttpError("Model id is required", 400, "INVALID_MODEL");
          if (typeof body.enabled !== "boolean") throw new HttpError("Enabled must be a boolean", 400, "INVALID_ENABLED");
          await writeConfig(applyModelVisibility(current(), [id], body.enabled));
          sync();
          refreshPickers();
          return { id, enabled: body.enabled };
        }
        if (action === "set-enabled-many") {
          if (!writable()) throw new HttpError("Settings are read-only in this profile", 409, "READ_ONLY");
          if (typeof body.enabled !== "boolean") throw new HttpError("Enabled must be a boolean", 400, "INVALID_ENABLED");
          if (!Array.isArray(body.ids) || body.ids.length > 2e3 || body.ids.some((id) => typeof id !== "string" || id.length === 0 || id.length > 200)) {
            throw new HttpError("Model ids must be a list of strings", 400, "INVALID_MODELS");
          }
          const ids = body.ids;
          if (ids.length > 0) {
            await writeConfig(applyModelVisibility(current(), ids, body.enabled));
            sync();
            refreshPickers();
          }
          return { count: ids.length, enabled: body.enabled };
        }
        if (action === "set-auto-enable") {
          if (!writable()) throw new HttpError("Settings are read-only in this profile", 409, "READ_ONLY");
          if (typeof body.enabled !== "boolean") throw new HttpError("Enabled must be a boolean", 400, "INVALID_ENABLED");
          await writeConfig({ autoEnableNewModels: body.enabled });
          sync();
          return { autoEnableNewModels: body.enabled };
        }
        throw new HttpError(`Unknown models action: ${action}`, 400, "INVALID_ACTION");
      } catch (error) {
        return mapError(error);
      }
    },
    quota: async () => {
      await accounts.refreshAll(true);
      return { refreshedAt: Date.now() };
    }
  });
}
function sameVisibility(config, next) {
  const a = config.knownModelIds.slice().sort();
  const b = next.knownModelIds.slice().sort();
  if (a.length !== b.length || a.some((id, i) => id !== b[i])) return false;
  const aKeys = Object.keys(config.modelVisibility);
  const bKeys = Object.keys(next.modelVisibility);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) => config.modelVisibility[key] === next.modelVisibility[key]);
}
export {
  Config,
  DEFAULT_BASE_URL,
  DEFAULT_CONFIG,
  DISPLAY_NAME,
  PAGE_PANEL_ID,
  PLUGIN_PACKAGE,
  PROVIDER_ID,
  SETTINGS_NAMESPACE,
  apply,
  inject,
  name
};
