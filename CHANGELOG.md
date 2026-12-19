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

### Fixed

- Nothing yet.
