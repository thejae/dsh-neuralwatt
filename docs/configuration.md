# Configuration and behaviour

Everything the Neuralwatt plugin can be tuned to do. For installation and a
feature overview see the [README](../README.md).

## Settings tabs

Open **Settings → Neuralwatt** to configure the plugin.

### Overview

Manage the provider and the account pool.

- **Enable Neuralwatt** turns the provider route and all plugin surfaces on or
  off.
- **Refresh quotas** fetches fresh `GET /v1/quota` snapshots for every enabled
  account.
- **Add account** accepts a name (for example `Main Account`) and an API key.
  The key is verified against `GET /v1/quota` before it is accepted and is then
  stored in the DSH credential store under `DSH_NEURALWATT_ACCOUNT_<id>`.
- Each account card shows credits, period allowance, daily free energy and any
  per-key allowance as fill bars, plus its last request time, last quota refresh
  and reset times.
- Toggles enable or disable one account at a time. Removing an account asks for
  confirmation, removes its stored credential and clears its session routes.

### Models

- **Automatically enable new models** (on by default): models that appear in
  the Neuralwatt catalogue are enabled in the picker as soon as they appear.
  Turn it off to review additions first — new models stay hidden until you
  enable them manually. Model IDs that disappear from the catalogue are
  forgotten, so a returning model is treated as new.
- **Refresh models** fetches `GET /v1/models` immediately. The catalogue is
  cached at `$DSH_HOME/cache/dsh-neuralwatt/catalog.json` and refreshed at most
  every *Catalogue cache* interval.
- **Select all** and **Deselect all** enable or hide every model in the
  catalogue in one action.
- The left list shows every chat model with a per-model toggle; the right pane
  shows the selected model's context window, maximum output, input/output
  modalities, family, tier, reasoning efforts (with the default marked),
  per-million-token pricing and declared capabilities.

### Appearance

- **Interface theme** offers two radio cards with live previews:
  - **Neuralwatt** (default) — warm paper, deep ink green and terracotta
    accents, following the host's light/dark scheme.
  - **DeepSeek Harness native** — maps every surface to the host's theme tokens
    (`--dsw-alias-bg-*`, `--dsw-alias-label-*`, `--dsw-alias-border-*`,
    `--dsw-alias-brand-primary`, `--dsw-alias-state-*`) and follows the host
    theme instead of using the Neuralwatt green.
- **Usage pill visibility**:
  - **Auto** (default) — show the pill only while the selected chat model is a
    Neuralwatt model.
  - **Always** — show the pill in every chat.
  - **Off** — never show it.
- **Usage bars** offers two radio cards with live previews:
  - **Barber-shop hatch** (on by default) — fills the unfilled track of quota,
    usage, cost-share and composer-pill bars with Neuralwatt's diagonal
    stripes, outlined by a subtle inner edge.
  - **Solid track** — leaves the unfilled track as a plain fill.
  The hatch follows the active interface theme and light/dark scheme, and the
  previews update with the selected interface theme.
- **Show sidebar usage card** toggles the Quota / Trend card above Settings.
  The plugin's usage dashboard page stays available from the sidebar panel list
  and by clicking the **Credits** row in the sidebar card or composer popover.
- **Sidebar view** picks how much the sidebar card shows, with a live preview
  on each radio card:
  - **Expanded** (default) — account and refresh header, Quota / Trend tabs, the
    full quota metrics and the footer with last-updated time and TPS.
  - **Compact** — a slimmer card with two quota tracks (period allowance and
    daily free energy), the account name and refresh button. No tabs, footer or
    credits row; clicking opens the usage dashboard.
  - **Minimal** — a single centered quota pill that opens the usage dashboard.
    No card header or tabs.
  The choice is saved as `sidebarView` in the plugin config.

### Advanced

Every default can be overridden:

| Group | Setting | Default |
| --- | --- | --- |
| Connection | Neuralwatt gateway URL | `https://api.neuralwatt.com/v1` |
| Connection | Proxy address (HTTP, HTTPS or SOCKS5) | empty (direct) |
| Cache and timeouts | Catalogue cache (minutes) | `60` |
| Cache and timeouts | Stream idle timeout (ms) | `300000` |
| Cache and timeouts | Request preparation timeout (ms) | `60000` |
| Cache and timeouts | Request timeout (ms) | `1800000` |
| Requests retry | Retry mode | `Normal` (retries transient errors such as HTTP 429) |
| Requests retry | Max retries | `5` |
| Requests retry | Max retry delay (ms) | `30000` |

Changes are validated, then written to your profile through the DSH config
editor. All fields are volatile, so saved settings apply without restarting
DSH. **Reset to defaults** fills the form with the defaults above; nothing is
saved until you press **Save changes**.

## Interface themes

`theme` in the plugin config selects the palette for every surface the plugin
renders:

- **`neuralwatt`** (default) — warm paper `#fdfcf7`, deep ink green `#081a17`
  and terracotta `#d55934`, wrapped in the host's light/dark scheme.
- **`harness`** — maps semantic variables to the current host tokens
  (`--dsw-alias-bg-base`, `--dsw-alias-bg-layer-1/2/overlay`,
  `--dsw-alias-label-primary/secondary`, `--dsw-alias-border-l1/l2`,
  `--dsw-alias-brand-primary`, `--dsw-alias-state-success/warn/error-primary`),
  so buttons, bars, pills, cards, the composer popover and the dashboard use
  the host's own colours and surfaces.

Change it under **Settings → Neuralwatt → Appearance**. Both cards render a
miniature preview of their palette using the current host colour scheme.

## Quota interpretation

Neuralwatt bills energy (kWh) against included allowances, credits or a key
cap. The plugin shows **used percentages** of:

| Resource | Source | Meaning |
| --- | --- | --- |
| Period allowance | `subscription.kwh_used / kwh_included` | Charged energy used this billing period |
| Daily free energy | `daily_free_energy.kwh_used / kwh_included` | Today's free-energy promo usage |
| Credits | `balance.credits_used_usd / total_credits_usd` | Pay-as-you-go credit balance |
| Key allowance | `key.allowance.spent_usd / limit_usd` | Optional per-key spending cap |

Tone thresholds: below 60% normal, 60–79% elevated, 80–99% near limit, 100%
reached. The pill displays the primary resource in the order period → daily →
credits → key. Quota is refreshed at most every 60 seconds per account and
again after each request. Requests to `/v1/quota` are paced to at most one per
1.1 seconds across all accounts; failed refreshes retry after 15 seconds,
doubling up to a two-minute cap (or longer when the gateway sends
`Retry-After`). Account routing uses the remaining headroom from the same
snapshot.

`GET /v1/quota` is cached by Neuralwatt for up to 30 seconds, so freshly
updated figures can lag a few seconds behind the dashboard.

Transient quota failures (such as a one-off HTTP 429) keep the previous
snapshot and stay hidden. The **Quota refresh failed** alert only appears after
five consecutive failures for the same account and clears after the next
successful refresh.

## Retry and transport

- **Normal** retry mode reports a retry policy to DSH for transient failures
  (`EMPTY_RESPONSE`, `INVALID_TOOL_ARGUMENTS`, `RATE_LIMIT`, `SERVER`, `TIMEOUT`,
  `TRANSPORT`, `MALFORMED_RESPONSE`) with the configured retry count and max
  backoff. **Always** retries every failure. The retry is executed by DSH's
  retry service when it is mounted in the profile.
- A provider `Retry-After` header on a retryable failure is always honored,
  even when it exceeds the configured max retry delay. In Normal mode DSH waits the full server delay
  (the retry policy ceiling is the timer maximum) while local exponential
  backoff still stays within the configured max. When the requested delay
  exceeds the policy ceiling (as can happen in Always mode), the plugin reports
  the ceiling so DSH still schedules the retry, then holds the next request to
  that gateway until the server's full deadline has passed. Waits are cancelled
  if the turn is aborted.
- **HTTP (SSE)** is the Neuralwatt transport and is used for every request.
- **WebSocket** is implemented but its **Transport** selector is hidden for now
  until Neuralwatt makes it available. Neuralwatt Cloud currently documents
  HTTP SSE only, so previously saved WebSocket choices resolve to HTTP SSE.

## Already have a `neuralwatt` provider under `llm-pi-ai`?

If your profile declares Neuralwatt through
`@deepseek-ai/dsh-llm-pi-ai` (`providers.neuralwatt`), the plugin absorbs it
automatically on Host startup:

- the `neuralwatt` entry is removed from the `llm-pi-ai` `providers` block, so
  the two plugins never compete for the `neuralwatt` route id;
- its `apiKeyEnv` credential reference becomes a pool account named
  `Main Account` when the account pool is still empty (the key stays in the
  credential store; nothing is copied into config);
- a custom `baseURL` from the legacy entry is kept when your gateway URL is
  still the default;
- the Overview tab shows a note that the migration happened.

Saved model selections such as `provider: neuralwatt` keep working because the
plugin registers the same route name and the live catalogue contains the same
model ids. The legacy per-model overrides are not copied; toggle models under
**Models** instead.

If another plugin owns the `neuralwatt` route, Overview shows **Provider route
not registered** with the underlying error; remove that conflicting provider
manually.

To set the default model explicitly:

```yaml
- id: agent-default-model
  config:
    provider: neuralwatt
    model: deepseek-v4.1-flash
```

## Data and privacy

- API keys are stored via `ctx.credentials`; the client only receives a masked
  hint. Keys are never written into plugin config.
- The usage ledger (`usage.json`), catalogue cache (`catalog.json`) and last
  successful quota snapshots (`quota.json`, no credentials) live in
  `$DSH_HOME/cache/dsh-neuralwatt/`.
- The ledger keeps the last 20,000 completed requests: timestamp, account
  name/id, model, token counts, energy, estimated cost and timings. It contains
  no prompt or completion text.
- The client API is served same-origin under `/api/neuralwatt/*` with DSH's
  normal session authentication.
- **Estimated spend** is calculated from the catalogue's listed token prices;
  energy comes from the `energy` block returned by Neuralwatt. Authoritative
  charges are on your Neuralwatt dashboard. Local analytics only include
  requests routed through this plugin after installation.
