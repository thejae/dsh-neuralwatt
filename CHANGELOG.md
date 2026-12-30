# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project uses
[Semantic Versioning](https://semver.org/).

## [0.9.0] - 2026-12-30

### Added

- The Usage dashboard's **Daily activity** charts for tokens, cost, energy,
  requests and cache hit rate now print each day's value above its bar when
  the bars are wide enough, matching the throughput views.
- The Usage dashboard now reports **time to first token (TTFT)** from the
  already-recorded per-request timing: an overview card with the range's
  median, peak and low, and a **TTFT** daily-activity view that stacks each
  day's low, median and peak wait into a range bar.

### Fixed

- The Usage dashboard's **Model** filter popover now opens below its toolbar
  button instead of above the page, keeping the model options reachable.

## [0.8.0] - 2026-12-29

### Added

- The Usage dashboard gains a **Model** multi-select filter in its toolbar that
  narrows every panel — daily activity, KPI cards, model breakdown, recent
  requests and quota trajectory — to the selected models.
- The Usage dashboard's **Daily activity** chart gains a **Cache hit rate**
  view that plots each day's cached tokens as a percentage of cached plus
  uncached input tokens on a fixed 0–100% scale.

## [0.7.2] - 2026-12-29

### Fixed

- The Usage dashboard's **E2E Tok/s** and **TPS (decode)** bar charts keep
  peak, median and low labels inside the bar whenever they fit, moving only
  the rows that still do not fit above the bar; those rows use the theme's
  foreground ink so they remain readable in dark mode.

## [0.7.1] - 2026-12-28

### Fixed

- The Usage dashboard's **E2E Tok/s** and **TPS (decode)** bar charts keep
  peak, median and low labels readable in dark mode when a short bar lifts
  them above the bar onto the chart background.

## [0.7.0] - 2026-12-25

### Changed

- The Usage dashboard still opens on the 7-day range by default, but now
  switches to 30 days automatically when recorded usage history reaches back
  more than 10 days; an explicit range selection is kept.
- The Usage dashboard's throughput bars now keep peak, median and low values
  readable: labels lift above short 30-day bars instead of shrinking or
  disappearing, and rates of 10M+ tok/s are rounded to whole millions.
- On narrow Usage dashboard layouts, KPIs keep two columns (the odd last card
  spans the row) and long range selectors wrap instead of overflowing.

### Fixed

- Transient Neuralwatt failures that carry a server `Retry-After` longer than
  the configured max retry delay (for example a Cloudflare HTTP 520 with
  `Retry-After: 60`) are now retried, and the retry waits for the full
  server-requested delay instead of being skipped.

## [0.6.0] - 2026-12-24

### Added

- The Usage dashboard now shows a **Quota trajectory** chart: each account's
  current quota usage history and a dashed forecast at the same pace, with a
  dashed 100% limit line and the range filter applied to the forecast horizon.
  Hovering the chart shows a crosshair tooltip with each account's exact
  usage or forecast percentage, and the legend swatches mirror the solid and
  dashed lines.

## [0.5.1] - 2026-12-24

### Changed

- Removed the upper bound from the declared DeepSeek Harness compatibility.
  `engines.dsh` is now `>=0.3.0-rc.1`, keeping the same minimum version.

## [0.5.0] - 2026-12-22

### Added

- The Usage dashboard's **Recent requests** table now includes a **TPS (decode)**
  column beside **E2E tok/s**, and every column header can be clicked to sort
  the table (click again to reverse). Requests without a value for the sorted
  column always stay at the bottom.

## [0.4.1] - 2026-12-22

### Changed

- The Usage dashboard's throughput charts (**E2E Tok/s** and **TPS (decode)**)
  now stack each day's low, median and peak into one range bar instead of
  plotting the median alone. The three values are printed inside each bar,
  top-aligned to their bands, when the bars are wide enough (7- and 30-day
  views); the hover tooltip still lists them for every range.
  The in-bar values use the same font weight as the axis labels.
- The Usage dashboard now opens on the **7-day** range by default.

### Fixed

- TPS (decode) peak no longer reports tens of thousands of tokens per second
  when a response is delivered in a burst: decode samples with a first-to-last
  chunk window shorter than 250 ms are treated as unmeasurable and excluded
  from the dashboard and sidebar statistics.
- Throughput chart value labels now use theme-aware ink, so they stay readable
  on dark themes.

## [0.4.0] - 2026-12-21

### Added

- **Settings → Neuralwatt → Appearance → Usage bars**: the hatch setting is now
  a two-card picker with live previews for **Barber-shop hatch** (default) and
  **Solid track**, matching the Interface theme and Sidebar view pickers. The
  choice is still saved as `barberShopBars`.
- **Settings → Neuralwatt → Appearance → Sidebar view**: choose **Expanded**
  (the existing Quota / Trend card), **Compact** (a shorter card with period
  allowance and daily free energy bars) or **Minimal** (a full-width single
  quota pill whose bar fills the sidebar width).
  Each radio card shows a live preview, like the Interface theme picker, and
  the choice is saved as `sidebarView` in the plugin config.

## [0.3.0] - 2026-12-21

### Added

- **Settings → Neuralwatt → Appearance → Usage bars → Barber-shop hatch**
  (on by default): gives unfilled quota and usage bar tracks the diagonal
  hatched pattern from Neuralwatt's energy-pricing bars. The optional track
  styling applies across the plugin in both interface themes, with colours
  derived from the active palette.
- **TPS (decode)** in the sidebar footer and composer quota popover, replacing
  the average tok/s figure there. Like stats.alde.sh's decode throughput, it is
  output tokens divided by the time between the first and last streamed
  content chunk — excluding time to first token — aggregated as the median per
  request. The footers show only the number; hovering it shows the
  **TPS (decode)** tooltip. Requests without a measured streaming window show
  `—`.
- The usage dashboard adds a **TPS (decode)** overview card (median with
  peak/low) beside **Median E2E tok/s**, and a **TPS (decode)** option in the
  Daily activity metric switcher. Decode samples are aggregated per day
  independently from end-to-end samples.
- The sidebar **Quota** card now shows the last successful quota snapshots
  immediately when DSH starts, dimmed at half opacity with a refreshing note,
  instead of an empty loading state. The latest data replaces them as soon as
  the first live refresh completes; while waiting, the client checks for it
  every 1.5 seconds (up to 30 times) before returning to normal polling.

### Changed

- In the sidebar **Quota** card and the composer quota popover, the whole
  quota-metrics group — from **Period allowance** down through **Credits** —
  is now one clickable target that opens the usage dashboard, not just the
  **Credits** row. Every metric row shows its own disclosure chevron so the
  affordance matches the full clickable area.
- Throughput statistics now report the **median** per-request rate instead of
  the arithmetic mean, so a single outlier no longer skews the dashboard.
  End-to-end tok/s is measured from sending the request to the last generated
  token (including time to first token); records now also keep `ttftMs` and
  `decodeMs` so decode TPS can be computed separately. The dashboard labels
  the metric **Median E2E tok/s** / **E2E tok/s**.
- Every Daily activity graph now uses the same plain bar-chart style: the
  **E2E Tok/s** and **TPS (decode)** views plot each day's median as bars
  instead of the distinct line/range/point chart, and hovering a throughput bar
  shows that day's peak, median and low. Bar width, spacing and highlight
  colours match the Tokens, Cost, Energy and Requests graphs.
- **Usage by Model** and **Live Accounts** on the usage dashboard now each
  occupy their own full-width row instead of sharing a two-column layout, and
  the overview row keeps all seven KPI cards on one line on desktop.
- When the usage dashboard's seven KPI cards cannot fit on one line, they now
  wrap into balanced rows that grow to fill the dashboard width. On narrow
  pages they stack in a single full-width column.
- Transport now defaults to HTTP (SSE). The Advanced → Connection **Transport**
  selector is hidden for now until Neuralwatt supports WebSocket; any
  previously saved WebSocket choice resolves to HTTP. With Transport hidden,
  the **Proxy address (HTTP)** field now spans the connection card's width.
- Quota refreshes are less aggressive: `/v1/quota` requests are paced at least
  1.1 seconds apart across all accounts, successful snapshots are cached for
  60 seconds, failed refreshes back off exponentially (honouring
  `Retry-After`), the client polls `/state` every 60 seconds instead of 20,
  and `/state` reads no longer trigger quota checks. Adding an account reuses
  the snapshot returned by key verification instead of requesting `/quota`
  again immediately.

### Fixed

- Streamed requests now record their energy use. Neuralwatt sends energy as an
  SSE comment before `[DONE]`; the parser discarded comments, so every streamed
  request was stored without energy and the dashboard showed `0 kWh`. When the
  stream omits that measurement, the plugin now recovers the measured energy in
  the background from Neuralwatt's per-request usage API and updates the ledger
  and dashboard.
- Transient quota refresh failures no longer show `Quota refresh failed` in the
  sidebar and other plugin surfaces while the previous snapshot is still
  usable. The error is surfaced only after five consecutive failures for the
  same account, and clears after a successful refresh.
- Button labels are readable again in dark mode on the settings Overview and
  Advanced tabs. Primary, ghost and danger button variants now keep their
  intended foreground colour instead of inheriting near-white body text over
  pale button backgrounds.
- Overlapping requests now keep their own usage telemetry. Previously a
  concurrently started stream could overwrite the shared telemetry slot and
  record a zero-token entry with no finish reason, producing a `0 tok/s` low.
- Zero-output requests are excluded from throughput statistics (median, peak
  and low), so they no longer drag the reported tok/s down.

## [0.2.10] - 2026-12-20

### Added

- Token-throughput (`tok/s`) reporting across the plugin. A request's rate is
  its output tokens divided by its request duration; requests without a
  positive recorded duration are excluded from throughput statistics.
  - The sidebar footer and composer quota popover show average tok/s beside
    the Updated time. The composer popover's Credits row now opens the usage
    dashboard, replacing the removed footer link.
  - The usage dashboard adds an **Avg tok/s** overview card after Cache hit
    rate with a peak/low subcaption, an **Avg tok/s** column in Recent
    requests, and a **Tok/s** Daily activity metric plotting the highest peak,
    average and lowest request rates per day.

## [0.2.9] - 2026-12-19

### Added

- Published `dsh-neuralwatt` on npm. `npm publish` now runs the full
  `npm run verify` gate first via `prepublishOnly`.
- `repository`, `homepage` and `bugs` metadata in `package.json` pointing at
  `thejae/dsh-neuralwatt`.
- Built `lib/index.js` and `lib/client.js` are now tracked in Git so source
  installs from GitHub (`dsh plugin --profile web add
  github:thejae/dsh-neuralwatt`) include the `apply(ctx)` entry module and the
  client bundle.
- `package.json#dshWorkshop` (`omdsh-workshop-package/v1`) declaring the
  Profile Bundle integration, permissions, tested DSH version and
  `neuralwatt-chat-provider` capability for DSH Hub Workshop intake review.
- README note authorizing DSH Plugin to list the repository and display its
  plugin information.

### Changed

- README install instructions now recommend the published npm package
  (`dsh plugin --profile web add dsh-neuralwatt@latest`), with building from a
  checkout as the fallback. Development notes now reflect that `lib/` is
  committed and document the npm release flow.
- **README rewritten** in a compact GitHub Flavored Markdown layout: centered
  badge header, hero screenshot, short feature highlights, quick start and a
  documentation index. Long-form material moved into focused guides under
  `docs/`: [configuration](docs/configuration.md),
  [screenshots](docs/screenshots.md), [architecture](docs/architecture.md)
  (with a Mermaid diagram), [troubleshooting](docs/troubleshooting.md) and
  [development](docs/development.md).

### Security

- Updated the runtime HTTP dependency `undici` to `7.30.5` (`^7.30.5`) and the
  test runner Vitest to `4.1.12`; `npm audit` reports no vulnerabilities.

## [0.2.8] - 2026-12-19

### Added

- README screenshot gallery in `assets/readme/` (sidebar Quota and Trend tabs,
  composer quota popover, all four settings tabs and the usage dashboard),
  rendered from the plugin's real components with fictional sample data.
- `npm run screenshots` regenerates them through
  `scripts/screenshots/render.tsx` + `capture.mjs` using headless Chromium
  (`playwright-core` dev dependency).

### Fixed

- The selected theme card and selected usage-visibility card under Appearance
  no longer look dimmed: selected radio cards stay enabled and simply ignore
  clicks instead of being rendered with the disabled opacity.
- Model details now label the priority tier field **Tier** instead of
  **Transport**.
- The recent-requests table header now reads **Latency** instead of **ms**,
  matching values formatted as seconds or milliseconds.

### Changed

- `SettingsSection`, `SidebarCard` and `PluginPage` accept optional
  `initial*` props used by embedded previews and the screenshot renderer.

## [0.2.7] - 2026-12-19

### Changed

- **Sidebar card fills the host sidebar width.** The slot wrapper is now a
  full-width flex root (`.nw-sidebar-root`), so the card and its quota bars,
  tabs and trend chart stretch with the DeepSeek Harness sidebar instead of
  shrink-wrapping to their content. Added container-query adjustments for
  narrow columns (tighter account chip, stat padding and footer text).

## [0.2.6] - 2026-12-19

### Changed

- **Sidebar Trend tab spacing:** a horizontal divider now separates the
  **Quota | Trend** selector from the Trend pane's **7 days | 30 days**
  control, with added vertical breathing room above and below the line.

## [0.2.5] - 2026-12-19

### Changed

- **Sidebar Trend tab:** removed the redundant footer row that repeated the
  selected range (`7 days` / `30 days`); the segmented control above already
  shows the active range. The Today / Daily average row stays.

## [0.2.4] - 2026-12-19

### Changed

- The **Updated <time>** label in the sidebar footer and the composer quota
  popover now uses the same 11.5px size as the quota detail line
  (`$x remaining of $y`) instead of the larger 12px small-text size.

## [0.2.3] - 2026-12-19

### Changed

- **Sidebar Quota | Trend selector is centered.**
- **Sidebar Quota pane is compact.** Removed the reserved empty body height
  and moved the Updated time out of the pane, eliminating the large blank gap
  above the footer.
- **Updated time now lives in the sidebar footer.** It replaces the removed
  **Usage dashboard** link, which used to sit in the footer.
- **The Credits bar opens the usage dashboard.** The Credits row in the
  sidebar Quota pane is now a button (with hover highlight and chevron) that
  opens the dashboard page. No separate Usage dashboard button is needed.
- **"1 of 1 accounts enabled" is hidden** when only one account is saved; the
  enabled-accounts summary only appears with more than one saved account.

## [0.2.2] - 2026-12-19

### Added

- **Host/UI version banner.** Settings > Neuralwatt now compares the version
  baked into the browser bundle with the version reported by the running Host.
  When they differ (the client hot-reloaded but the Host was not restarted) a
  warning explains how to load the new Host instead of leaving "Unknown or
  read-only setting" errors unexplained.

### Changed

- The client build now bakes its package version (`__NW_VERSION__`) into the
  bundle for this comparison.

## [0.2.1] - 2026-12-19

### Changed

- **Composer quota popover with a single account.** The "Account for this
  chat" section is hidden while only one account is saved, since it would
  only repeat that account. It returns as soon as a second account is saved;
  the popover also uses the single account directly for its summary.
- **Updated time moved to the popover footer.** The `Updated <time>` line now
  replaces the static "Live quota" label at the bottom-left of the popover
  (falling back to "Live quota" only before the first quota snapshot). Reset
  times remain beside each quota bar.

### Added

- `QuotaPopoverBody` is a standalone presentational component with SSR tests
  for one account, multiple accounts and the no-snapshot fallback.

## [0.2.0] - 2026-12-19

### Added

- **Models: Select all / Deselect all.** Two toolbar buttons enable every model
  in the catalogue or hide every model from the picker in one action, backed by
  a new Host `set-enabled-many` models action and the shared
  `applyModelVisibility` helper.
- **Appearance: Interface theme.** A radio-card selector with a live preview
  thumbnail for each option: **Neuralwatt** (default warm paper, ink green and
  terracotta) and **DeepSeek Harness native** (maps every surface, bar, pill,
  popover card and dashboard panel onto the host's `--dsw-alias-*` theme
  tokens and follows the host light/dark scheme). Saved as `theme` in the
  plugin config and applied immediately to the composer pill, quota popover,
  sidebar card, settings page and usage dashboard.

### Fixed

- The portaled composer quota popover now carries the active color scheme and
  interface theme instead of falling back to the light Neuralwatt palette.
- Added a mojibake guard to the manifest check for README, changelog, detail
  document and locale dictionaries.

## [0.1.2] - 2026-12-19

### Changed

- Default account labelling now uses **Main Account** instead of a personal
  name: the add-account placeholder, the Appearance pill preview, the detail
  documentation example, and the account created when a legacy `llm-pi-ai`
  Neuralwatt provider is migrated.

## [0.1.1] - 2026-12-19

### Fixed

- **Settings → Neuralwatt no longer shows a blank page.** The client entry
  injected `slots` and `locale` but read the `theme` service to follow the
  host's light/dark scheme. Cordis rejects reading a service that is not in
  the plugin's `inject` list, so every registered surface threw during its
  first render and the slot renderer retired the crashed entries. `theme` is
  now injected and reads are guarded.
- **Profiles that already register `neuralwatt` through `llm-pi-ai` are
  migrated automatically.** On startup the plugin removes the legacy
  `neuralwatt` provider from `llm-pi-ai`, carries its `apiKeyEnv` credential
  reference into a pool account when the pool is empty, keeps a custom legacy
  gateway URL when the configured URL is still the default, then claims the
  freed `neuralwatt` route. If the legacy `llm-pi-ai` row lost the duplicate
  route race and failed to activate, migration uses `editRow` so the failed
  row can still be rewritten. The Overview tab reports the migration.
- Removed the "remove your `llm-pi-ai` Neuralwatt provider first" limitation
  from the installation steps.

## [0.1.0] - 2026-12-19

### Added

- Neuralwatt model provider (`neuralwatt`) for DeepSeek Harness: live model
  catalog discovery with pricing, capabilities, reasoning efforts and limits,
  plus streaming chat completions over HTTP SSE with automatic fallback from
  the experimental WebSocket transport.
- Account pool with per-account credential storage, live quota snapshots from
  `GET /v1/quota`, automatic routing by remaining headroom, failover on
  auth/rate/quota errors before output, session affinity and per-chat pins.
- Local usage ledger and analytics engine: daily buckets, totals, cache-hit
  rate, energy, estimated list-price cost, model and account breakdowns and
  recent requests.
- Host JSON API under `/api/neuralwatt/*` for state, analytics, settings,
  accounts, models and quota refresh.
- Shared settings validation for gateway URL, transport, proxy, cache,
  timeouts and retry policy.
- Composer usage pill: pill-shaped level-fill bar beside the composer showing
  the routed account and primary quota usage, with a popover for live quota
  details, per-chat account pinning and a shortcut to the dashboard. Visibility
  follows the Auto / Always / Off preference (Auto only on Neuralwatt models).
- Sidebar usage card with **Quota** and **Trend** tabs: account quota bars with
  reset times, a 7/30-day token/request/spend summary and an inline bar chart.
- Full usage dashboard page (sidebar panel entry) with account and range
  filters, KPI cards, switchable daily-activity chart (tokens, cost, energy,
  requests), usage-by-model table, live account quotas and recent requests.
- Neuralwatt settings page with Overview (provider toggle and account pool),
  Models (auto-enable, refresh, searchable toggle list and detail pane),
  Appearance (input-bar visibility, sidebar toggle) and Advanced (connection,
  cache/timeouts, retries) tabs, styled with Neuralwatt's warm-paper, ink and
  terracotta palette in light and dark host themes.
- Documentation: project README, plugin detail document (`docs/DETAIL.md`),
  English and Chinese bundle metadata, original SVG icon, MIT license.
- Tests for quota/catalogue normalization, visibility reconciliation, cost
  estimation, analytics, settings validation, chat conversion, SSE decoding,
  adapter streaming/failover/transport fallback, retry policy, the account pool
  and server-render smoke coverage of the UI components.

### Fixed

- Clearing a pinned account from **Automatic** now also drops the old session
  affinity so the chat re-ranks the pool by remaining headroom.
- Disabling or removing an account now clears pins and affinity for every chat
  that used it, instead of leaving stale routes behind.
