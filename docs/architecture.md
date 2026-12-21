# Architecture

The plugin has a Host half (Node, inside the DSH Host process) and a Client
half (browser bundle loaded by DSH's web shell). The Host owns all credentials,
network calls to Neuralwatt and stored data. The Client renders the UI and reads
one JSON API.

## Overview

```mermaid
flowchart LR
  subgraph Client["DSH Client (browser)"]
    direction TB
    Pill["Composer pill + quota popover"]
    Sidebar["Sidebar Quota / Trend card"]
    Page["Usage dashboard"]
    Settings["Settings · four tabs"]
    Store["Shared client store"]
    Pill --> Store
    Sidebar --> Store
    Page --> Store
    Settings --> Store
  end

  subgraph Host["DSH Host (plugin)"]
    direction TB
    Api["/api/neuralwatt/* JSON API"]
    Adapter["NeuralwattAdapter"]
    Pool["AccountService"]
    Catalog["ModelCatalog"]
    Ledger["UsageLedger"]
    Api --> Pool
    Api --> Catalog
    Api --> Ledger
    Adapter --> Pool
    Adapter --> Catalog
    Adapter --> Ledger
  end

  Store -->|"fetch, session cookie"| Api
  Adapter -->|"POST /v1/chat/completions"| Gateway["Neuralwatt API"]
  Pool -->|"GET /v1/quota"| Gateway
  Catalog -->|"GET /v1/models"| Gateway
```

The client bundle imports React only (plus `react-dom` for the popover portal);
all styling is injected as scoped `.nw-*` CSS. No DSH client UI package is
imported at runtime.

## Request flow

1. `prepareCall` / `stream` resolve the model from the cached catalogue, convert
   DSH messages into an OpenAI Chat Completions payload (`tools`,
   `reasoning_effort`, inline images for vision models, deterministic
   placeholders for text-only models) and order the enabled accounts:
   **session pin → session affinity → remaining-headroom ranking**.
2. Each attempt streams from `POST {gateway}/chat/completions` with
   `stream_options.include_usage`. An idle-read timer enforces
   `streamIdleTimeoutMs`; the whole call is bounded by `requestTimeoutMs`.
3. Before any content is emitted, auth, quota, rate-limit and transport
   failures move to the next account. Once content has started, an error is
   surfaced instead of replaying the request, so a partial answer is never
   billed twice.
4. Token usage (uncached input, cached input, output, reasoning), energy from
   the response's `energy` block and an estimated list-price cost are appended
   to the local ledger. Cached input is kept separate from uncached input.
5. The successful account is bound to the session and its quota is refreshed on
   the next poll. If the session has a manual pin, it stays on the pinned
   account.

`Normal` retry configuration is exposed to DSH through `providerRetryPolicy`;
DSH's retry service executes it at failed-step boundaries. `Always` reports an
unbounded retry policy.

## Account routing

- **Pinned:** the account chosen from the composer popover for one chat.
- **Affinity:** the last account that successfully served the chat.
- **Ranked:** enabled accounts sorted by `(available, headroom, least-recently
  used)`. `headroom` is `1 - used%` for the least-used resource of that
  account, so an account with an exhausted allowance or blocked key allowance
  ranks lower; zero remaining capacity is marked unavailable.
- Clearing a pin returns the chat to automatic selection and forgets its
  affinity. Disabling or removing an account drops every pin and affinity that
  referenced it.

## Client API

All routes are registered on DSH's web server with its normal session
authentication and respond with `{ "ok": true, "value": ... }` or
`{ "ok": false, "error": "...", "code": "..." }`.

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/neuralwatt/state` | GET | Version, config, account views with quota summaries, catalogue, analytics, session routes |
| `/api/neuralwatt/analytics` | GET | Analytics report filtered by range and account |
| `/api/neuralwatt/settings` | POST | Validate and save editable settings |
| `/api/neuralwatt/accounts` | POST | `add`, `update`, `remove`, `session-pin` |
| `/api/neuralwatt/models` | POST | `refresh`, `set-enabled`, `set-enabled-many`, `set-auto-enable` |
| `/api/neuralwatt/quota` | POST | Force-refresh every enabled account's quota |

The client store polls `/state` every 60 seconds while the page is visible and
also refreshes after every action. `quota` snapshots are cached for 60 seconds
per account on the Host. `/state` reads never trigger an upstream quota call:
the Host refreshes due quotas on its own schedule, paces every `/quota`
request at least 1.1 seconds apart across all accounts, backs off exponentially
after failures (honouring `Retry-After`), and only exposes `quotaError` after
five consecutive failures for that account. Key verification reuses its
snapshot when an account is added, so adding an account does not immediately
request `/quota` twice.

Successful quota snapshots are also written to disk (without credentials) and
restored when the Host starts, before the first live refresh completes. Until a
live refresh confirms an account's snapshot, `/state` marks it `quotaStale: true`
and the sidebar shows those cached metrics dimmed with a refreshing note. While
any enabled account is stale or has no snapshot yet, the client makes quick
follow-up `/state` reads (every 1.5 seconds, at most 30) so fresh data replaces
the cache as soon as the download finishes; normal polling then resumes.

## Stored data

| Path | Contents |
| --- | --- |
| `$DSH_HOME/cache/dsh-neuralwatt/catalog.json` | Last good model catalogue (atoms are re-sanitised on load) |
| `$DSH_HOME/cache/dsh-neuralwatt/quota.json` | Last successful quota snapshot per account, shown dimmed until a live refresh confirms it (no credentials) |
| `$DSH_HOME/cache/dsh-neuralwatt/usage.json` | Up to 20,000 completed request summaries, no message text |
| DSH credential store | API keys under `DSH_NEURALWATT_ACCOUNT_<id>` |
| Profile `cordis.patch.yml` → `neuralwatt.config` | Accounts (name, id, credential reference, enabled), model visibility, theme and advanced settings |

Legacy `llm-pi-ai` Neuralwatt providers are migrated at startup through the DSH
config editor (`editRow`, so a row that failed to activate can still be
rewritten). The credential reference and custom gateway URL are carried over
as described in [Configuration](configuration.md#already-have-a-neuralwatt-provider-under-llm-pi-ai).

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
    settings.ts         Validation, config resolution, visibility helper
    quota.ts            Quota and catalogue normalization, visibility logic
    analytics.ts        Daily buckets, totals, model/account breakdowns
    format.ts           Shared formatters
  client/
    index.tsx           Client entry: styles, locale, slot registrations
    client.ts           Shared store and JSON API client
    ComposerUsage.tsx   Composer pill + quota popover host
    QuotaPopover.tsx    Popover body (summary, bars, switcher, footer)
    SidebarCard.tsx     Sidebar Quota / Trend card
    PluginPage.tsx      Usage dashboard page
    SettingsSection.tsx Settings shell with four tabs
    settings/           Overview, Models, Appearance, Advanced tabs
    ui.tsx, icons.tsx   Local controls and icons
    styles.ts, i18n.ts  Scoped Neuralwatt palette and English/Chinese copy
scripts/
  build.mjs             esbuild bundles for Host (ESM) and Client (CJS wrapper)
  check.mjs             Manifest, exports, locale, icon and bundle hygiene checks
  screenshots/          Sample-data README screenshot renderer + capture script
docs/                   This documentation, plugin detail page, screenshots
```
