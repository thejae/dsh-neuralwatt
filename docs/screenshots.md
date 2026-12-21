# Screenshots

Every image on this page is rendered from the plugin's real React components
with **fictional sample data** — invented account names (`Main Account`,
`Research Pool`, `Team Shared`), demo key hints (`sk-…7Kq2`), sample quota
figures and a generated usage history. None of it reflects a real Neuralwatt
account. The sample configuration uses the default **Barber-shop hatch**
so the hatched usage tracks are visible throughout the gallery.

## Usage dashboard

The plugin page, opened from the sidebar panel list, the sidebar Credits bar or
the composer quota popover.

![Usage dashboard with sample KPI cards, daily token chart, usage by model, live account quotas and recent requests](../assets/readme/usage-dashboard.png)

With the **E2E Tok/s** daily-activity metric selected, the graph plots each
day's peak, median and low end-to-end request rate as a stacked range bar
(peak at the top, low at the base), with the three values printed inside the
bar when it is wide enough. Hovering a bar always reveals that day's peak,
median and low. The overview row ends with the **Median E2E tok/s** and
**TPS (decode)** cards (each with peak and low in its subcaption), and Recent
requests includes an **E2E tok/s** column:

![Usage dashboard with the E2E Tok/s daily activity bar chart and both throughput overview cards](../assets/readme/usage-dashboard-speed.png)

## Sidebar and composer

| Sidebar · Quota | Sidebar · Trend |
| :---: | :---: |
| ![Sidebar Quota tab with sample data](../assets/readme/sidebar-quota.png) | ![Sidebar Trend tab with sample data](../assets/readme/sidebar-trend.png) |

The composer usage pill with its quota popover open. With two saved accounts
the per-chat switcher is shown; with only one saved account that section is
hidden. The popover footer and the sidebar card footer show the median
per-request decode throughput as a number (hover for the **TPS (decode)**
tooltip), excluding time to first token.

![Composer usage pill and open quota popover with sample data](../assets/readme/quota-popover.png)

### Sidebar view options

The sidebar card can be **Expanded** (Quota / Trend tabs), **Compact** (two
quota bars) or **Minimal** (a full-width single quota pill). Compare them side by side:

![Expanded, Compact and Minimal sidebar card views side by side](../assets/readme/sidebar-views.png)

| Sidebar · Compact | Sidebar · Minimal |
| :---: | :---: |
| ![Compact sidebar view with sample data](../assets/readme/sidebar-compact.png) | ![Minimal sidebar view with sample data](../assets/readme/sidebar-minimal.png) |

## Settings → Neuralwatt

### Overview

![Settings Overview tab with provider toggle and sample account pool](../assets/readme/settings-overview.png)

### Models

![Settings Models tab with sample catalogue, bulk buttons and model details](../assets/readme/settings-models.png)

### Appearance

![Settings Appearance tab with Neuralwatt and DeepSeek Harness native theme preview cards, the Barber-shop hatch and Solid track usage bar preview cards and the Sidebar view radio cards](../assets/readme/settings-appearance.png)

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
