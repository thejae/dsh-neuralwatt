# Screenshots

Every image on this page is rendered from the plugin's real React components
with **fictional sample data** — invented account names (`Main Account`,
`Research Pool`, `Team Shared`), demo key hints (`sk-…7Kq2`), sample quota
figures and a generated usage history. None of it reflects a real Neuralwatt
account.

## Usage dashboard

The plugin page, opened from the sidebar panel list, the sidebar Credits bar or
the composer quota popover.

![Usage dashboard with sample KPI cards, daily token chart, usage by model, live account quotas and recent requests](../assets/readme/usage-dashboard.png)

With the **Tok/s** daily-activity metric selected, the graph plots the highest
peak, average and lowest request rate for each day. The overview row ends with
the **Avg tok/s** card (peak and low in its subcaption), and Recent requests
includes an **Avg tok/s** column:

![Usage dashboard with the Tok/s daily activity chart showing peak, average and low lines](../assets/readme/usage-dashboard-speed.png)

## Sidebar and composer

| Sidebar · Quota | Sidebar · Trend |
| :---: | :---: |
| ![Sidebar Quota tab with sample data](../assets/readme/sidebar-quota.png) | ![Sidebar Trend tab with sample data](../assets/readme/sidebar-trend.png) |

The composer usage pill with its quota popover open. With two saved accounts
the per-chat switcher is shown; with only one saved account that section is
hidden.

![Composer usage pill and open quota popover with sample data](../assets/readme/quota-popover.png)

## Settings → Neuralwatt

### Overview

![Settings Overview tab with provider toggle and sample account pool](../assets/readme/settings-overview.png)

### Models

![Settings Models tab with sample catalogue, bulk buttons and model details](../assets/readme/settings-models.png)

### Appearance

![Settings Appearance tab with Neuralwatt and DeepSeek Harness native theme preview cards](../assets/readme/settings-appearance.png)

### Advanced

![Settings Advanced tab with connection, cache and timeout, and retry settings](../assets/readme/settings-advanced.png)

## Regenerating

```sh
npm run screenshots
```

`scripts/screenshots/render.tsx` server-renders the components with a fake
`AppState`; `scripts/screenshots/capture.mjs` captures them with headless
Chrome or Edge through `playwright-core`. Set `SCREENSHOT_BROWSER` to an
explicit executable path when the browser is in a non-standard location.
Output goes to `assets/readme/` (not included in the npm tarball).
