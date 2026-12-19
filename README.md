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
| Conversation input bar | A pill-shaped level-fill usage bar beside the composer, showing the routed account and primary quota usage. Clicking it opens live quota bars, reset times and account switching for that chat. Visibility: **Auto** (only when a Neuralwatt model is selected), **Always** or **Off**. |
| Sidebar | A usage card above Settings with **Quota** (period allowance, daily free energy, credits, key allowance) and **Trend** (7/30-day token, request and spend totals with a daily bar chart). Toggle in Appearance. |
| Plugin page | A full **Usage dashboard** in the main area (sidebar panel entry). Filters by account and range (today, 7, 30, 90 days); KPI cards; switchable daily chart for tokens, cost, energy or requests; usage-by-model table; live account quotas; recent requests. |
| Settings | **Settings → Neuralwatt** with four tabs: **Overview**, **Models**, **Appearance**, **Advanced**. |

### Settings tabs

**Overview** — enable/disable the provider; manage the account pool. Each
account card shows its credit balance, period allowance, daily free energy and
key allowance as fill bars, with a per-account on/off switch, remove action,
quota refresh and an add-account form (name + API key, verified before saving).

**Models** — automatically enable new models (on by default); refresh the
catalogue; search all models; toggle models on the left; inspect the selected
model on the right (context window, max output, input/output modalities,
reasoning efforts and default, pricing per 1M tokens, capabilities, tier).

**Appearance** — conversation input bar usage display (Auto / Always / Off)
with a live pill preview; sidebar usage card toggle.

**Advanced** — everything can be overridden:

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

2. In DSH Desktop or DSH Web open **Plugins → Add plugin → Local path** and
   enter the absolute path to this checkout, or add the directory through the
   CLI:

   ```sh
   dsh plugin --profile web add /absolute/path/to/dsh-neuralwatt-provider
   ```

   Enable the bundle when prompted and reload if the plugin is not live yet.
3. Open **Settings → Neuralwatt → Overview → Add account**, enter a name and
   your API key.
4. Pick a **Neuralwatt** model in the chat composer.

### Coming from a `llm-pi-ai` Neuralwatt route?

Remove the `neuralwatt:` entry from your `llm-pi-ai` `providers` block in
`cordis.patch.yml` first. Two plugins cannot register the same `neuralwatt`
route; if the route is taken, the Overview tab shows **Provider route not
registered** and the Host log explains why. Then set your default model (if
needed):

```yaml
- id: agent-default-model
  config:
    provider: neuralwatt
    model: deepseek-v4.1-flash
```

## How it works

```
┌──────────────────────── DSH Host ────────────────────────┐
│ src/index.ts                                             │
│  ├─ NeuralwattAdapter (streaming SSE chat completions)   │
│  ├─ AccountService (keys, /v1/quota, routing, pins)      │
│  ├─ ModelCatalog (GET /v1/models, disk cache, visibility)│
│  ├─ UsageLedger (per-request usage, analytics)           │
│  └─ /api/neuralwatt/* same-origin JSON API               │
└───────────────▲──────────────────────────────────────────┘
                │ fetch (session cookie)
┌───────────────┴──────── DSH Client ──────────────────────┐
│ ComposerUsage pill · SidebarCard · PluginPage             │
│ SettingsSection (Overview/Models/Appearance/Advanced)     │
└───────────────────────────────────────────────────────────┘
```

### Request flow

1. `prepareCall`/`stream` resolve the model, convert DSH messages to OpenAI
   Chat Completions (`tools`, `reasoning_effort`, inline images for vision
   models, placeholders for text-only models) and pick up to N accounts in
   order: session pin → session affinity → ranked by remaining headroom.
2. Each attempt streams from `POST {gateway}/chat/completions` with
   `stream_options.include_usage`. An idle-read timer enforces
   `streamIdleTimeoutMs`; the whole call is bounded by `requestTimeoutMs`.
3. Before any content is emitted, auth/quota/rate-limit/transport failures on
   an account move to the next account. After content has started the error is
   surfaced instead of replaying the request.
4. Usage (`input`/`output`/`cached`/`reasoning` tokens), energy and an
   estimated list-price cost are recorded in the local ledger. Cached input is
   billed separately from uncached input, matching DSH's disjoint usage model.
5. The account is bound to the session; a quota refresh is scheduled.

### Quota interpretation

Neuralwatt bills energy (kWh) against included allowances, credits or a key
cap. The plugin shows **used percentages** of:

- **Period allowance** — `subscription.kwh_used / kwh_included`
- **Daily free energy** — `daily_free_energy.kwh_used / kwh_included`
- **Credits** — `balance.credits_used_usd / total_credits_usd`
- **Key allowance** — `key.allowance.spent_usd / limit_usd`

Tone thresholds: `< 60%` normal, `60–79%` elevated, `80–99%` near limit,
`100%` reached. The pill displays the primary resource in the order period →
daily → credits → key. Quota is cached for at most 30 seconds per account;
after a request the account's quota is refreshed on the next poll.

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
  index.ts              Host entry: services, route sync, API
  host/
    adapter.ts          Neuralwatt LLM adapter, streaming, failover
    chat.ts             Message conversion, SSE parser, stream decoder
    catalog.ts          /v1/models cache and visibility reconciliation
    accounts.ts         Credential-backed account pool, quota, routing pins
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
green `#081a17` surfaces, terracotta `#d55934` accent, Satoshi-style compact
headings with tabular numbers, and the portal's green/amber/red quota tones.
Both light and dark host themes are supported; all styling is scoped under
`.nw-` classes and injected by the client bundle, and no DSH client module is
imported at runtime apart from React.

## Development

```sh
npm install
npm run build      # bundles lib/index.js and lib/client.js with esbuild
npm run typecheck  # tsc --noEmit
npm test           # vitest: 41 tests
npm run check      # manifest, exports, locale metadata, icon and bundle hygiene
npm run verify     # build + typecheck + tests + check
```

`lib/` is generated and intentionally not committed; run `npm run build`
before installing from a checkout. Tests cover quota and catalogue
normalization, visibility reconciliation, cost estimation, analytics buckets,
settings validation, chat payload conversion, SSE decoding, adapter streaming,
account failover, transport fallback, retry policy, the account pool and a
server-render smoke pass of every UI surface.

## Verification status (v0.1.0)

Verified on DSH `0.3.0-rc.4` (Windows, Desktop runtime via the bundled `dsh`
CLI in an isolated scratch profile):

- Bundle installs from the local directory and is composed by the loader.
- Host plugin registers the `neuralwatt` route, fetches the live catalogue
  (24 chat models at the time of testing), normalizes pricing/limits/reasoning
  and writes reconciled model visibility back to the profile through the
  config editor.
- Authenticated JSON API: state, analytics, settings save (including
  validation rejection), model enable/disable and account key verification
  against the live Neuralwatt `/v1/quota` endpoint were exercised.
- The client bundle is served by the Host and appears in the web boot graph
  with all inject modules present.

Not verified in this environment:

- Visual rendering and interaction of the settings tabs, pill, sidebar card
  and dashboard in a browser (no browser-control access was available here;
  a scratch web server was running but not driven through a UI). The client
  compiles and bundles cleanly; component behaviour should be reviewed once in
  the running app.
- A live chat completion through a real API key and real quota snapshots:
  the shell environment had no `NEURALWATT_API_KEY`, so adapter streaming,
  failover and quota parsing were verified against deterministic fixtures
  modelled on the documented API responses instead.
- Live WebSocket support: Neuralwatt Cloud currently documents HTTP SSE only;
  the fallback path is covered by tests.

## Changelog and license

See [CHANGELOG.md](CHANGELOG.md). MIT licensed — see [LICENSE](LICENSE).

The plugin layout and feature set are inspired by
[Duskriver/dsh-opencode-go](https://github.com/Duskriver/dsh-opencode-go);
this implementation targets Neuralwatt's energy-based API and palette. The
Neuralwatt provider identifier, palette and API shape belong to Neuralwatt.
