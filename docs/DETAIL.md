# Neuralwatt for DeepSeek Harness

Adds Neuralwatt as a first-class model provider and tracks energy-based quota
while you chat.

## What you get

- **Model provider** — select **Neuralwatt** models in the composer. Models,
  pricing, context window, input/output modalities, reasoning efforts and
  capabilities come from Neuralwatt's `GET /v1/models` catalog.
- **Quota-aware account pool** — add up to 20 API keys. Each new chat starts
  on the enabled account with the most remaining capacity; requests fail over
  to the next account on authentication, quota, rate-limit and transport
  errors before any output is emitted. Existing chats keep their account.
- **Composer usage pill** — a pill-shaped level-fill bar beside the composer.
  Click it for live quota bars, reset times and a footer with the last-updated
  time and the median decode TPS number. Hovering the number shows the
  **TPS (decode)** tooltip. Clicking anywhere on the quota-metrics group, from
  period allowance through **Credits**, opens the usage dashboard.
  When more than one account is saved, the popover also offers a per-chat
  account pin ("Account for this chat"); with a single saved account that
  section is hidden. With **Auto** visibility the pill only appears while the
  selected model is a Neuralwatt model.
- **Sidebar usage card** — a centered **Quota | Trend** selector. **Quota**
  shows period allowance, daily free energy, credits and key allowance as fill
  bars; clicking anywhere on the quota-metrics group opens the usage dashboard. **Trend** shows
  7- or 30-day token, request and estimated-spend totals with a daily bar
  chart. A compact footer shows the last **Updated** time on the left and
  the median decode TPS number on the right (hover for the **TPS (decode)**
  tooltip), plus the enabled account count only when more than one account is
  saved.
- **Usage dashboard page** — open it from the sidebar panel list or the
  quota-metrics group in the sidebar card or composer popover. Filter by account,
  range and one or more models (the model filter narrows every panel; the page
  opens on the 7-day range by default and widens to 30 days when recorded
  history reaches back more than 10 days), switch the daily
  chart between tokens, cost, energy, requests, cache hit rate and two
  throughput views (end-to-end tok/s and decode TPS), follow each account's quota trajectory
  and same-pace forecast against the 100% limit, and review the
  median end-to-end tok/s and median decode TPS overview cards (each with
  peak/low), usage by model, live account quotas and recent requests with
  per-request end-to-end tok/s. Usage by model and Live Accounts each span the
  full page width on their own rows.
- **Settings → Neuralwatt** — four tabs: Overview (provider and account pool),
  Models (auto-enable toggle, refresh, search, per-model toggles, **Select
  all** / **Deselect all** bulk buttons and details), Appearance (interface
  theme preview cards, barber-shop hatch and solid track usage bar cards,
  input-bar visibility, sidebar toggle and view picker) and Advanced (gateway
  URL, proxy, cache, timeouts and retries).
- **Interface themes** — Appearance offers **Neuralwatt** (warm paper, deep ink
  green and terracotta) and **DeepSeek Harness native** (maps every surface to
  the host's own theme colours and surfaces). Both options render a live
   preview thumbnail of the palette; the choice applies immediately to the pill,
   popover, sidebar card, settings page and usage dashboard.

Throughput and latency are reported three ways, each aggregated as the median
across requests (with the day's peak and low alongside it):

- **End-to-end tok/s** (usage dashboard) is output tokens divided by the whole
  request duration, from sending the request to the last generated token. Time
  to first token, network latency and any inter-token pauses count against it.
- **TPS (decode)** (composer popover and sidebar footer as a number with a
  hover tooltip, plus the dashboard overview card and daily-activity view;
  matching the decode throughput shown by benchmark sites such as
  stats.alde.sh) is output tokens divided by the time between the first and
  last streamed content chunk. It excludes time to first token and anything
  after the last token, so it reflects generation speed alone. Reasoning tokens
  and streamed tool-call arguments count as output because they come from the
  provider's stream.
- **TTFT** (dashboard overview card and daily-activity view) is the time from
  sending the request to the first generated token, measured per request and
  shown as a median with peak and low; lower is better.

Tokens, cost, energy, requests and cache hit rate use the plain daily-activity
bar chart; cache hit rate is the day's cached tokens as a share of cached plus
uncached input tokens and always plots against a fixed 0–100% axis, with days
that recorded no input tokens left without a bar. When the bars are wide enough
(7- and 30-day views), each plain bar prints its day's value just above the
bar; narrower views such as 90 days rely on the hover tooltip. The
throughput views (end-to-end tok/s and decode TPS) and TTFT instead stack each
day's low, median and peak request values into one range bar — peak at the top,
median in the middle, low at the base — scaled so the top of the bar is that
day's peak in tok/s or seconds. When the bars are wide enough (7- and 30-day
views), the three values are printed inside each bar, top-aligned to their
bands; narrower views such as 90 days rely on the hover tooltip, which always
shows that day's peak, median and low. Decode samples and end-to-end samples
are bucketed independently, so a
day without streamed requests shows no decode bar; likewise a day without a
measured first-token time shows no TTFT bar.

Requests recorded without a positive end-to-end duration or with no output
tokens are left out of the end-to-end medians, peaks and lows. Decode TPS also
leaves out requests without a usable streaming window: non-streamed,
single-chunk and burst-delivered responses whose first-to-last-chunk window is
shorter than 250 ms (too short to measure generation speed reliably, and the
source of implausibly high peaks). A non-streaming setup shows `—` for TPS
(decode) and its dashboard metrics while end-to-end tok/s still works. TTFT
leaves out requests without a measured first token (non-streamed responses and
zero values); when a range has no TTFT samples the view explains that instead
of plotting empty bars.

## Getting started

1. Open **Settings → Neuralwatt → Overview**.
2. Choose **Add account**, enter a name (for example `Main Account`) and paste a
   Neuralwatt API key. The key is verified against `GET /v1/quota` before it is
   stored in the DSH credential store under `DSH_NEURALWATT_ACCOUNT_<id>`.
3. Optional: in the **Models** tab, turn off **Automatically enable new
   models**, refresh the catalog and enable only the models you want (or use
   **Deselect all** / **Select all** for the whole catalog). In **Appearance**
   you can switch between the Neuralwatt palette and the DeepSeek Harness
   native theme colours.
4. Pick a **Neuralwatt** model in the composer and start chatting.

If your profile already declares a Neuralwatt route through
`@deepseek-ai/dsh-llm-pi-ai`, the plugin absorbs it automatically on startup:
the legacy `neuralwatt` provider is removed from `llm-pi-ai`, its `apiKeyEnv`
credential reference becomes a pool account when the pool is empty, and a
custom legacy `baseURL` is kept when the gateway is still the default. The
Overview tab notes the migration. A route owned by any other plugin is
reported on the Overview tab and in the Host log.

## How quota is interpreted

Neuralwatt bills by energy: consumed energy in kWh is charged against an
included allowance (subscription period and/or daily free energy), credits, or
a per-key allowance. Quota bars therefore show **used percentages** for:

| Resource | Source | Meaning |
| --- | --- | --- |
| Period allowance | `subscription.kwh_used / kwh_included` | Charged energy used this billing period |
| Daily free energy | `daily_free_energy.kwh_used / kwh_included` | Today's free-energy promo usage |
| Credits | `balance.credits_used_usd / total_credits_usd` | Pay-as-you-go credit balance |
| Key allowance | `key.allowance.spent_usd / limit_usd` | Optional per-key spending cap |

The pill shows the primary resource in that order (period, daily, credits,
key). Tone thresholds: under 60% normal, 60–79% elevated, 80–99% near limit,
100% reached. Account ranking uses a headroom estimate from the same snapshot.
Quota is refreshed at most every 60 seconds per account and after each request,
with `/v1/quota` calls paced at least 1.1 seconds apart and failed refreshes
backed off exponentially (up to two minutes, or longer for `Retry-After`).
A quota error is only shown after five consecutive failures for that account;
until then the previous snapshot stays visible silently.

## Limitations

- **WebSocket transport (hidden)** — Neuralwatt's public gateway documents HTTP
  SSE for chat completions, so the plugin streams over HTTP SSE by default and
  ignores previously saved WebSocket choices. The WebSocket probe and its
  **Transport** selector are hidden until Neuralwatt makes WebSocket available.
- **Estimated spend** — the dashboard's cost is estimated from the catalog's
  listed token prices; energy comes from the `energy` block returned by
  Neuralwatt. Authoritative charges and invoices are on your Neuralwatt
  dashboard.
- **Local analytics** — usage history begins with requests routed through this
  plugin after installation. Earlier requests made through other clients are
  not imported.
- **Account switching** happens only before the first streamed chunk. If a
  failure occurs after output has started, the request fails instead of being
  replayed on another account, so a partial answer is never billed twice.
- A per-key spending allowance does not block the plugin from selecting an
  account; the gateway's rejection then fails over to the next account.

## Data and privacy

- API keys live in the DSH credential store, never in plugin config, and are
  never sent back to the browser. The UI only shows a masked prefix/suffix.
- Catalog, usage and last-known quota caches are stored under
  `$DSH_HOME/cache/dsh-neuralwatt/` (`catalog.json`, `usage.json`, `quota.json`).
- Prompts and completions are forwarded only to your configured Neuralwatt
  gateway; the plugin's own API serves metadata, quota and usage aggregates.
