<div align="center">

# Neuralwatt for DeepSeek Harness

**Energy-aware Neuralwatt models, a quota-aware account pool and usage analytics — built into DSH.**

[![DeepSeek Harness](https://img.shields.io/badge/DeepSeek%20Harness-%3E%3D0.3.0--rc.1-0f766e?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)](#requirements)
[![Version](https://img.shields.io/badge/version-0.9.0-d55934?style=flat-square)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-444444?style=flat-square)](LICENSE)


</div>


| Sidebar · Quota | Sidebar · Trend | Composer quota overview |
| :---: | :---: | :---: |
| ![Sidebar Quota tab with sample data](assets/readme/sidebar-quota.png) | ![Sidebar Trend tab with sample data](assets/readme/sidebar-trend.png) | ![Composer usage pill and quota popover with sample data](assets/readme/quota-popover.png) |


<div align="center"><sub>All four settings tabs (Overview, Models, Appearance, Advanced) </sub></div>

## Neuralwatt for DSH

- **All Neuralwatt models, ready to pick.** Catalogue, pricing, context
  windows, output limits, modalities, reasoning efforts and capabilities come
  from the live `GET /v1/models` endpoint.
- **Multi-account support** A quota pool that switches for you. Add your API keys once. Each chat
  starts on the enabled account with the most remaining capacity and fails over
  before any output on auth, quota, rate-limit and transport errors. 
- **Quota wherever you are.** A clickable usage pill beside the composer, a
  sidebar card with **Quota** and **Trend** tabs, and a full **Usage dashboard**
  with daily charts, model breakdowns, live account quotas and recent requests.
  Pick **Expanded**, **Compact** or **Minimal** for the sidebar card.
- **Energy, tokens and estimated spend.** Neuralwatt bills by energy. Track
  period allowance, daily free energy, credits and key allowances, plus token
  and energy usage per model with cache-hit rate.
- **Your theme.** Use Neuralwatt's warm-paper, ink-green and terracotta palette
  or switch to **DeepSeek Harness native** so every surface uses the host's own
  theme tokens.
- **Quietly integrated.** Keys stay in the DSH credential store and never reach
  the browser; usage history stays local on your machine.

## Quick start

### Requirements

- DeepSeek Harness `>=0.3.0-rc.1` (verified on `0.3.0-rc.4`)
- A [Neuralwatt](https://portal.neuralwatt.com/) API key

### Install

#### Option 1 · npm (recommended)

```
dsh plugin --profile web add dsh-neuralwatt@latest
```

Installs the published package from the npm registry.

#### Option 2 · From source
1. **Build** the bundles from this checkout:
   ```sh
   npm install
   npm run build
   ```
2. **Add it to DSH:** in Desktop or Web open **Plugins → Add plugin → Local
   path**, enter the absolute path to this folder and enable the bundle.

### After installation is completed
- **Add your account:** open **Settings → Neuralwatt → Overview → Add
   account**, give it a name (for example `Main Account`) and paste your API
   key.
- **Pick a model:** choose any **Neuralwatt** model in the composer. With the
   default *Auto* setting the usage pill appears beside the composer only for
   Neuralwatt models.

<details>
<summary>Install from the command line instead</summary>

```sh
dsh plugin --profile web add /absolute/path/to/dsh-neuralwatt-provider
```

</details>

> [!IMPORTANT]
> **Updated the plugin?** The browser interface hot-reloads, but the Host only
> reloads when DSH restarts. Quit DSH Desktop completely (including the tray
> icon) and reopen it before using newly added settings.
>
> **Used `neuralwatt` under `llm-pi-ai` before?** The plugin absorbs that legacy
> provider automatically on startup — no manual config edit needed. Details are
> in [Troubleshooting](docs/troubleshooting.md#legacy-neuralwatt-provider).

## Screenshots

<img src="assets/readme/usage-dashboard.png" width="840" alt="Neuralwatt usage dashboard with fictional sample data" />

<sub>Check your quota. Switch accounts. See where your energy goes.</sub>

The full dashboard live in [docs/screenshots.md](docs/screenshots.md).

Choose how much the sidebar card shows in **Settings → Neuralwatt → Appearance**:

| Sidebar · Compact | Sidebar · Minimal |
| :---: | :---: |
| ![Compact sidebar view with two quota bars and no tabs or footer](assets/readme/sidebar-compact.png) | ![Minimal sidebar view as a full-width quota pill](assets/readme/sidebar-minimal.png) |

![Settings Appearance tab with the Sidebar view radio cards](assets/readme/settings-appearance.png)

## Documentation

| Document | What you will find |
| --- | --- |
| [Configuration & behaviour](docs/configuration.md) | Settings tabs, advanced options and defaults, interface themes, quota interpretation, retry/transport, privacy |
| [Screenshots](docs/screenshots.md) | Full gallery of every surface, rendered from the real components with sample data |
| [Architecture](docs/architecture.md) | Request flow, account routing, diagram, project layout and stored data |
| [Troubleshooting](docs/troubleshooting.md) | Version mismatch / host restart, legacy `neuralwatt` provider, key and quota errors |
| [Development](docs/development.md) | Build and test commands, screenshot generation, verification status |
| [Plugin detail](docs/DETAIL.md) | The page DSH's plugin manager shows for this bundle |
| [Changelog](CHANGELOG.md) | Release notes for every version |

## At a glance

| Surface | What it does |
| --- | --- |
| **Composer pill** | Level-fill account usage; click for quota bars, reset times, last-updated time and (with 2+ accounts) per-chat account switching; the quota-metrics group opens the dashboard |
| **Sidebar card** | **Expanded** (Quota / Trend tabs, footer), **Compact** (two quota bars) or **Minimal** (single quota pill); the quota-metrics group opens the dashboard |
| **Usage dashboard** | Account/range/model filters, KPIs (including TTFT median, peak and low), multi-account quota trajectory and forecast, switchable daily chart (tokens, cost, energy, requests, cache hit rate, E2E and decode TPS, TTFT), usage by model, live quotas, sortable recent requests with E2E and decode TPS |
| **Settings → Neuralwatt** | **Overview** (provider + account pool), **Models** (auto-enable, refresh, bulk select, details), **Appearance** (theme cards, barber-shop bar style picker, pill visibility, sidebar toggle and sidebar view picker), **Advanced** (gateway, proxy, timeouts, retries) |

## Contributing

Issues and pull requests are welcome. Run `npm run verify` before opening a PR
and add a note under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md).
Regenerate the screenshot gallery with `npm run screenshots`.

## License

[MIT](LICENSE) · Built for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).

The plugin layout is inspired by
[Duskriver/dsh-opencode-go](https://github.com/Duskriver/dsh-opencode-go).
Neuralwatt and its visual identity belong to Neuralwatt. This project authorizes [DSH Plugin](https://dsh-plugin.org/) to list this repository and display its plugin information.
