# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Neuralwatt model provider (`neuralwatt`) for DeepSeek Harness: live model
  catalog discovery with pricing, capabilities, reasoning efforts and limits,
  plus streaming chat completions over HTTP SSE with automatic fallback from
  the experimental WebSocket transport.
- Account pool with per-account credential storage, live quota snapshots from
  `GET /v1/quota`, automatic routing by remaining headroom, failover on
  auth/rate/quota errors before output, session affinity and session pins.
- Local usage ledger and analytics engine: daily buckets, totals, cache-hit
  rate, energy, estimated cost, model and account breakdowns.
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

### Fixed

- Nothing yet.
