# dsh-neuralwatt

Neuralwatt model provider, quota-aware account pool and energy-aware usage
tracking for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).

Use Neuralwatt models in DSH, check your quota and switch accounts while
chatting, and review token, energy and estimated spending by model.

## Features

| Area | What it does |
| --- | --- |
| Model provider | Registers the `neuralwatt` route. Discovers chat models from `GET /v1/models` with pricing, context window, max output, modalities, capabilities and reasoning efforts. |
| Account pool | Up to 20 API keys, each stored in the DSH credential store. New chats use the enabled account with the most remaining capacity; requests fail over before any output on auth, quota, rate-limit and transport errors. Session affinity and per-chat pinning let you choose manually from the composer pill. |
| Conversation input bar | A pill-shaped level-fill usage bar beside the composer, showing the routed account and primary quota usage. Clicking it opens live quota bars, reset times, the last-updated time in the footer and, when more than one account is saved, account switching for that chat. With a single saved account the switcher section is hidden. Visibility: **Auto** (only when a Neuralwatt model is selected), **Always** or **Off**. |
| Sidebar | A usage card above Settings with a centered **Quota | Trend** selector. **Quota** shows period allowance, daily free energy, credits and key allowance as fill bars; the **Credits bar is clickable and opens the usage dashboard**. **Trend** shows 7/30-day token, request and spend totals with a daily bar chart. A slim footer carries the last **Updated** time (and the "N of M accounts enabled" summary only when more than one account is saved). Toggle in Appearance. |
| Plugin page | A full **Usage dashboard** in the main area (sidebar panel entry). Filters by account and range (today, 7, 30, 90 days); KPI cards; switchable daily chart for tokens, cost, energy or requests; usage-by-model table; live account quotas; recent requests. |
| Settings | **Settings > Neuralwatt** with four tabs: **Overview**, **Models**, **Appearance**, **Advanced**. |

> **About the screenshots:** every image in this README is rendered from the
> plugin's own components with **fictional sample data** — invented account
> names (`Main Account`, `Research Pool`, `Team Shared`), demo key hints
> (`sk-…7Kq2`), sample quota figures and a generated usage history. No real
> account, key, balance or usage data is shown.

<p align="center">
  <img src="assets/readme/usage-dashboard.png" width="860" alt="Neuralwatt usage dashboard with sample data: KPI cards, daily token chart, usage by model, live account quotas and recent requests" />
</p>
<p align="center"><em>Usage dashboard — detailed stats with sample data</em></p>

### Sidebar and composer

| Sidebar · Quota | Sidebar · Trend |
| --- | --- |
| <img src="assets/readme/sidebar-quota.png" width="300" alt="Sidebar Quota tab with period allowance, daily free energy and Credits bars; Credits row opens the dashboard" /> | <img src="assets/readme/sidebar-trend.png" width="300" alt="Sidebar Trend tab with 7 days and 30 days options, token, request and spend totals and a daily bar chart" /> |

<img src="assets/readme/quota-popover.png" width="350" alt="Composer usage pill and open quota popover with sample accounts, quota bars, per-chat account switcher and updated time" />

### Settings tabs

**Overview** manages the provider toggle and the account pool. Each account
card shows its credit balance, period allowance, daily free energy and key
allowance as fill bars, with a per-account on/off switch, remove action, quota
refresh and an add-account form (name + API key, verified before saving).

**Models** has an automatically-enable-new-models switch (on by default), a
refresh button, **Select all** and **Deselect all** buttons for the whole
catalogue, and a searchable list of all models. Toggle models on the left and
inspect the selected model on the right: context window, max output,
input/output modalities, reasoning efforts and default, pricing per 1M tokens,
capabilities and tier.

**Appearance** lets you pick the interface theme from two option cards with
live previews: **Neuralwatt** (default warm paper, deep ink green and terracotta
palette) or **DeepSeek Harness native** (uses the host's own theme colours and
surfaces instead of Neuralwatt green). Below the theme selector you can set
the conversation input bar usage display (Auto / Always / Off) with a live
pill preview and toggle the sidebar usage card.

**Advanced** allows every setting to be overridden:

| Group | Setting | Default |
| --- | --- | --- |
| Connection | Neuralwatt gateway URL | `https://api.neuralwatt.com/v1` |
| Connection | Transport | `WebSocket` (probe, falls back to `HTTP (SSE)`) |
| Connection | Proxy address (HTTP, HTTPS or SOCKS5) | empty (direct) |
| Cache and timeouts | Catalogue cache (minutes) | `60` |
| Cache and timeouts | Stream idle timeout (ms) | `300000` |
| Cache and timeouts | Request preparation timeout (ms) | `60000` |
| Cache and timeouts | Request timeout (ms) | `1800000` |
| Requests retry | Retry mode | `Normal` (retries transient errors such as HTTP 429) |
| Requests retry | Max retries | `5` |
| Requests retry | Max retry delay (ms) | `30000` |

Saving validates the values and writes them to your profile through the DSH
config editor; volatile fields apply without restarting the app.

| Overview | Models |
| --- | --- |
| <img src="assets/readme/settings-overview.png" width="440" alt="Neuralwatt settings Overview with provider toggle and sample account pool cards" /> | <img src="assets/readme/settings-models.png" width="440" alt="Neuralwatt settings Models tab with sample catalogue list, bulk select controls and model details" /> |
| **Appearance** | **Advanced** |
| <img src="assets/readme/settings-appearance.png" width="440" alt="Neuralwatt settings Appearance tab with theme preview cards, usage pill options and sidebar toggle" /> | <img src="assets/readme/settings-advanced.png" width="440" alt="Neuralwatt settings Advanced tab with connection, cache and timeout, and retry settings" /> |

## Requirements

- DeepSeek Harness `0.3.0-rc.1` or newer in the `0.3.x` line (declared
  `engines.dsh: >=0.3.0-rc.1 <0.4.0-0`). Developed and Host-verified on
  **DSH 0.3.0-rc.4**.
- A Neuralwatt API key from the [Neuralwatt portal](https://portal.neuralwatt.com/).

## Installation

1. Build the bundle (the built `lib/` folder is produced by this step):

   ```sh
   npm install
   npm run build
   ```

2. In DSH Desktop or DSH Web open **Plugins > Add plugin > Local path** and
   enter the absolute path to this checkout, or add the directory through the
   CLI:

   ```sh
   dsh plugin --profile web add /absolute/path/to/dsh-neuralwatt-provider
   ```

   Enable the bundle when prompted and reload if the plugin is not live yet.
3. Open **Settings > Neuralwatt > Overview > Add account**, enter a name (for
   example `Main Account`) and your API key.
4. Pick a **Neuralwatt** model in the chat composer.

### Already have a `neuralwatt` provider in your profile?

If your profile already declares a Neuralwatt provider through
`@deepseek-ai/dsh-llm-pi-ai` (for example from an earlier manual setup), the
plugin **absorbs it automatically on startup**:

- the `neuralwatt` entry is removed from the `llm-pi-ai` `providers` block, so
  the two plugins never compete for the `neuralwatt` route id;
- its `apiKeyEnv` credential reference is carried over as a pool account named
  `Main Account` (id `migrated-...`) when your account pool is still empty.
  The key itself stays in the DSH credential store; nothing is copied into
  config;
- a custom `baseURL` from the legacy entry is kept when your gateway URL is
  still the default;
- the Overview tab shows a note that the migration happened.

Saved model selections such as `provider: neuralwatt` keep working, because
the plugin registers the same `neuralwatt` route and the live catalog contains
the same model ids. The legacy per-model overrides are not copied; models come
from the live catalog and can be toggled under **Models**.

If you installed the plugin before this behaviour existed, restart DSH once so
the Host half reloads. If another plugin (not `llm-pi-ai`) owns the
`neuralwatt` route, the Overview tab still shows **Provider route not
registered** with the route error; remove that conflicting provider manually.

A default model can be set as usual:

```yaml
- id: agent-default-model
  config:
    provider: neuralwatt
    model: deepseek-v4.1-flash
```

## How it works

```
+----------------------------- DSH Host -----------------------------+
| src/index.ts                                                       |
|  |- NeuralwattAdapter (streaming SSE chat completions)             |
|  |- AccountService (keys, /v1/quota, routing, pins)                |
|  |- ModelCatalog (GET /v1/models, disk cache, visibility)         |
|  |- UsageLedger (per-request usage, analytics)                    |
|  |- legacy llm-pi-ai neuralwatt migration                          |
|  `- /api/neuralwatt/* same-origin JSON API                         |
+------------------------------^-------------------------------------+
                               | fetch (session cookie)
+------------------------------v-------------------------------------+
| DSH Client                                                         |
|  ComposerUsage pill | SidebarCard | PluginPage                     |
|  SettingsSection (Overview / Models / Appearance / Advanced)       |
+--------------------------------------------------------------------+
```

### Request flow

1. `prepareCall`/`stream` resolve the model, convert DSH messages to OpenAI
   Chat Completions (`tools`, `reasoning_effort`, inline images for vision
   models, placeholders for text-only models) and pick accounts in order:
   session pin, then session affinity, then ranked by remaining headroom.
2. Each attempt streams from `POST {gateway}/chat/completions` with
   `stream_options.include_usage`. An idle-read timer enforces
   `streamIdleTimeoutMs`; the whole call is bounded by `requestTimeoutMs`.
3. Before any content is emitted, auth/quota/rate-limit/transport failures on
   an account move to the next account. After content has started the error is
   surfaced instead of replaying the request.
4. Usage (input/output/cached/reasoning tokens), energy and an estimated
   list-price cost are recorded in the local ledger. Cached input is billed
   separately from uncached input, matching DSH's disjoint usage model.
5. The account is bound to the session; a quota refresh is scheduled.

### Quota interpretation

Neuralwatt bills energy (kWh) against included allowances, credits or a key
cap. The plugin shows **used percentages** of:

- **Period allowance** - `subscription.kwh_used / kwh_included`
- **Daily free energy** - `daily_free_energy.kwh_used / kwh_included`
- **Credits** - `balance.credits_used_usd / total_credits_usd`
- **Key allowance** - `key.allowance.spent_usd / limit_usd`

Tone thresholds: below 60% normal, 60-79% elevated, 80-99% near limit, 100%
reached. The pill displays the primary resource in the order period, daily,
credits, key. Quota is cached for at most 30 seconds per account; after a
request the account's quota is refreshed on the next poll.

### Interface themes

`theme` in plugin config selects the palette for every surface this plugin
renders:

- **`neuralwatt`** (default) - warm paper `#fdfcf7`, deep ink green `#081a17`
  and terracotta `#d55934`, following the host's light/dark scheme.
- **`harness`** - maps every semantic variable to the current host theme
  tokens (`--dsw-alias-bg-base`, `--dsw-alias-bg-layer-*`,
  `--dsw-alias-label-*`, `--dsw-alias-border-*`, `--dsw-alias-brand-primary`,
  `--dsw-alias-state-*`), so buttons, bars, pills, cards, the portaled quota
  popover and the dashboard use the host's own colours and surfaces.

Both options are shown as radio cards in **Settings > Neuralwatt > Appearance**
with a miniature preview of the palette. Changes save immediately.

### Retry and transport

- **Normal** retry mode reports a retry policy to DSH for transient failures
  (`EMPTY_RESPONSE`, `INVALID_TOOL_ARGUMENTS`, `RATE_LIMIT`, `SERVER`, `TIMEOUT`,
  `TRANSPORT`, `MALFORMED_RESPONSE`) with the configured retry count and
  backoff ceiling. **Always** retries every failure. Actual retry execution is
  performed by DSH's retry service when mounted in the profile.
- **HTTP (SSE)** is the documented Neuralwatt transport and works everywhere.
- **WebSocket** keeps the requested default. It attempts a WebSocket upgrade
  of the chat-completions endpoint; Neuralwatt Cloud currently answers over
  HTTP SSE, so the adapter falls back automatically and remembers the probe
  result for five minutes per endpoint/proxy. Streaming still works; the
  transport indicator simply reflects the configured preference.

### Data and privacy

- API keys are stored via `ctx.credentials` under
  `DSH_NEURALWATT_ACCOUNT_<account id>` and never leave the Host again. The UI
  receives only a masked hint.
- The plugin persists `catalog.json` and `usage.json` under
  `$DSH_HOME/cache/dsh-neuralwatt/`. The usage ledger keeps the last 20,000
  requests (model, tokens, energy, estimated cost, timings) and contains no
  prompt or completion text.
- The client API is mounted on the DSH web server under `/api/neuralwatt/*`
  with the host's normal session authentication. There is no cross-origin
  access.

## Project layout

```
src/
  index.ts              Host entry: services, route sync, legacy migration, API
  host/
    adapter.ts          Neuralwatt LLM adapter, streaming, failover
    chat.ts             Message conversion, SSE parser, stream decoder
    catalog.ts          /v1/models cache and visibility reconciliation
    accounts.ts         Credential-backed account pool, quota, routing pins
    migrate.ts          Legacy llm-pi-ai neuralwatt migration plan
    usage.ts            Local usage ledger
    server.ts           JSON API route helpers
    config.ts           Schemastery Config and live reads
    http.ts, storage.ts Outbound fetch with proxy, atomic JSON files
  shared/
    types.ts            Contracts, defaults, limits
    settings.ts         Validation and config resolution
    quota.ts            Quota and catalogue normalization, visibility logic
    analytics.ts        Daily buckets, totals, model/account breakdowns
    format.ts           Shared formatters
  client/
    index.tsx           Client entry: styles, locale, slot registrations
    client.ts           Shared store and JSON API client
    ComposerUsage.tsx   Composer pill + quota popover + account pin
    SidebarCard.tsx     Sidebar Quota / Trend card
    PluginPage.tsx      Usage dashboard page
    SettingsSection.tsx Settings shell with four tabs
    settings/           Overview, Models, Appearance, Advanced tabs
    ui.tsx, icons.tsx   Local controls and icons (no DSH client primitives)
    styles.ts, i18n.ts  Scoped Neuralwatt palette and English/Chinese copy
```

The UI follows Neuralwatt's visual language: warm paper `#fdfcf7` and deep ink
green `#081a17` surfaces, terracotta `#d55934` accent, compact headings with
tabular numbers, and the portal's green/amber/red quota tones. Both light and
dark host themes are supported; all styling is scoped under `.nw-` classes and
injected by the client bundle, and no DSH client module is imported at runtime
apart from React.

## Troubleshooting

### "Unknown or read-only setting: theme" (or another new setting)

The browser half of a linked plugin hot-reloads when its files change, but the
Host half only reloads when DSH restarts. If the updated interface saves a
setting that the still-running older Host does not know, the Host refuses it
with this message. **Quit DSH Desktop completely (including the tray icon) and
open it again**; closing the window alone may keep the Host process alive.
Settings > Neuralwatt now shows a warning banner with both versions whenever
the UI and Host differ.

## Development

```sh
npm install
npm run build      # bundles lib/index.js and lib/client.js with esbuild
npm run typecheck  # tsc --noEmit
npm test           # vitest: 51 tests
npm run check      # manifest, exports, locale metadata, icon and bundle hygiene
npm run verify     # build + typecheck + tests + check
npm run screenshots # regenerate assets/readme/*.png with sample data (needs local Chrome or Edge)
```

The README screenshots are not hand-made mock-ups: `scripts/screenshots/render.tsx`
server-renders the real React components with a fictional `AppState`, and
`scripts/screenshots/capture.mjs` captures them with headless Chromium through
`playwright-core`. Set `SCREENSHOT_BROWSER` to an explicit executable path if
Chrome/Edge is installed in a non-standard location.

`lib/` is generated and intentionally not committed; run `npm run build`
before installing from a checkout. Tests cover quota and catalogue
normalization, visibility reconciliation, cost estimation, analytics buckets,
settings validation, chat payload conversion, SSE decoding, adapter streaming,
account failover, transport fallback, retry policy, the account pool, legacy
`llm-pi-ai` migration planning and a server-render smoke pass of every UI
surface.

## Verification status (v0.2.8)

Verified on DSH `0.3.0-rc.4` (Windows, Desktop runtime via the bundled `dsh`
CLI in isolated scratch profiles):

- Bundle installs from the local directory and is composed by the loader.
- Host plugin registers the `neuralwatt` route, fetches the live catalogue
  (24 chat models at the time of testing), normalizes pricing/limits/reasoning
  and writes reconciled model visibility back to the profile through the
  config editor.
- Authenticated JSON API: state, analytics, settings save (including
  validation rejection), model enable/disable and account key verification
  against the live Neuralwatt `/v1/quota` endpoint were exercised.
- The client bundle is served by the Host and appears in the web boot graph
  with all inject modules present. Live slot inspection confirmed the settings
  section and sidebar card registrations are active after the theme-inject fix;
  the composer pill was verified through component smoke tests.
- Migration was exercised in a scratch profile that declared a legacy
  `llm-pi-ai` Neuralwatt provider: the patch was rewritten to `providers: {}`,
  a `migrated-...` account referencing the old `apiKeyEnv` was added, the
  migration note appeared in state, and `routeError` stayed empty.
- Bulk model visibility (`set-enabled-many` over all 24 models) and the
  `theme` setting were exercised end-to-end through the authenticated API on a
  scratch web profile: Deselect all left 0 enabled models, Select all restored
  24, and `theme: "harness"` saved and read back from state.

Not verified in this environment:

- Full visual review of every tab and dashboard state in a browser (no
  browser-control access was granted here). The client compiles, bundles, is
  served and registers its surfaces; component smoke coverage is server-render
  based.
- A live chat completion through a real API key and real quota snapshots:
  the shell environment had no `NEURALWATT_API_KEY`, so adapter streaming,
  failover and quota parsing were verified against deterministic fixtures
  modelled on the documented API responses instead.
- Live WebSocket support: Neuralwatt Cloud currently documents HTTP SSE only;
  the fallback path is covered by tests.

## Changelog and license

See [CHANGELOG.md](CHANGELOG.md). MIT licensed; see [LICENSE](LICENSE).

The plugin layout and feature set are inspired by
[Duskriver/dsh-opencode-go](https://github.com/Duskriver/dsh-opencode-go);
this implementation targets Neuralwatt's energy-based API and palette. The
Neuralwatt provider identifier, palette and API shape belong to Neuralwatt.
