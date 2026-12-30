/**
 * Scoped Neuralwatt design system for the plugin UI. Palette follows the
 * Neuralwatt portal: warm paper (#fdfcf7) and deep ink green (#081a17) with
 * terracotta (#d55934) accents. Layout and motion stay close to the DSH host
 * so the plugin feels like part of the harness.
 */
export const PLUGIN_CSS = `
.nw-root {
  --nw-bg: #fdfcf7;
  --nw-surface: #ffffff;
  --nw-surface-2: #f3efe6;
  --nw-surface-3: #ece5d8;
  --nw-fg: #081a17;
  --nw-fg2: rgba(8, 26, 23, 0.66);
  --nw-fg3: rgba(8, 26, 23, 0.44);
  --nw-accent: #d55934;
  --nw-accent-strong: #b0431f;
  --nw-accent-contrast: #fffaf5;
  --nw-accent-soft: #f6ddd2;
  --nw-rate-peak: var(--nw-accent);
  --nw-rate-median: color-mix(in srgb, var(--nw-accent) 60%, var(--nw-surface));
  --nw-rate-low: color-mix(in srgb, var(--nw-accent) 30%, var(--nw-surface));
  --nw-rate-ink: #081a17;
  --nw-border: rgba(8, 26, 23, 0.12);
  --nw-border-strong: rgba(8, 26, 23, 0.3);
  --nw-track: rgba(8, 26, 23, 0.08);
  --nw-bar-hatch: rgba(8, 26, 23, 0.12);
  --nw-bar-hatch-gap: rgba(8, 26, 23, 0.035);
  --nw-bar-edge: rgba(8, 26, 23, 0.22);
  --nw-good: #3f7a52;
  --nw-warn: #b9781a;
  --nw-bad: #c0432b;
  --nw-info: #3a6ea5;
  --nw-series-1: #d55934;
  --nw-series-2: #3a6ea5;
  --nw-series-3: #2e8b85;
  --nw-series-4: #7b61b5;
  --nw-series-5: #b9781a;
  --nw-series-6: #6b8e23;
  --nw-shadow: 0 18px 44px rgba(8, 26, 23, 0.16), 0 2px 6px rgba(8, 26, 23, 0.08);
  --nw-radius: 14px;
  --nw-font: var(--dsw-font-family-base, "Satoshi", "Inter", "Segoe UI", system-ui, -apple-system, sans-serif);
  color: var(--nw-fg);
  font-family: var(--nw-font);
  font-size: 13px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  box-sizing: border-box;
}
.nw-root[data-nw-scheme="dark"] {
  --nw-bg: #081a17;
  --nw-surface: #0e231e;
  --nw-surface-2: #162b25;
  --nw-surface-3: #1e352e;
  --nw-fg: #fdfcf7;
  --nw-fg2: hsla(50, 60%, 98%, 0.72);
  --nw-fg3: hsla(50, 60%, 98%, 0.5);
  --nw-accent: #e69274;
  --nw-accent-strong: #f2a88f;
  --nw-accent-contrast: #081a17;
  --nw-accent-soft: rgba(213, 89, 52, 0.24);
  /* Dark native bars ramp toward the light foreground; ink stays dark on all bands. */
  --nw-rate-median: color-mix(in srgb, var(--nw-accent) 68%, var(--nw-fg));
  --nw-rate-low: color-mix(in srgb, var(--nw-accent) 42%, var(--nw-fg));
  --nw-rate-ink: #081a17;
  --nw-border: hsla(50, 60%, 98%, 0.14);
  --nw-border-strong: hsla(50, 60%, 98%, 0.34);
  --nw-track: hsla(50, 60%, 98%, 0.1);
  --nw-bar-hatch: hsla(50, 60%, 98%, 0.16);
  --nw-bar-hatch-gap: hsla(50, 60%, 98%, 0.05);
  --nw-bar-edge: hsla(50, 60%, 98%, 0.22);
  --nw-good: #8fcb8f;
  --nw-warn: #f2a64a;
  --nw-bad: #f08a70;
  --nw-info: #7db7ea;
  --nw-series-1: #e69274;
  --nw-series-2: #7db7ea;
  --nw-series-3: #5fb8b0;
  --nw-series-4: #b49ae0;
  --nw-series-5: #f2a64a;
  --nw-series-6: #a8c66c;
  --nw-shadow: 0 18px 44px rgba(0, 0, 0, 0.5), 0 2px 6px rgba(0, 0, 0, 0.3);
}
/* Harness native palette: every semantic variable maps onto a host theme token. */
.nw-root[data-nw-theme="harness"] {
  --nw-bg: var(--dsw-alias-bg-base, #0e1211);
  --nw-surface: var(--dsw-alias-bg-layer-1, #171c1a);
  --nw-surface-2: var(--dsw-alias-bg-layer-2, #1f2624);
  --nw-surface-3: var(--dsw-alias-bg-overlay, #27302d);
  --nw-fg: var(--dsw-alias-label-primary, #f2f2f2);
  --nw-fg2: var(--dsw-alias-label-secondary, rgba(242, 242, 242, 0.72));
  --nw-fg3: color-mix(in srgb, var(--dsw-alias-label-secondary, rgba(242, 242, 242, 0.72)) 68%, transparent);
  --nw-accent: var(--dsw-alias-brand-primary, #4d6bfe);
  --nw-accent-strong: var(--dsw-alias-brand-primary, #4d6bfe);
  --nw-accent-contrast: var(--dsw-alias-bg-base, #ffffff);
  --nw-accent-soft: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 16%, transparent);
  --nw-rate-peak: var(--nw-accent);
  /* Harness accents flip with the scheme (dark ink on light, light ink on dark);
     keep the bands near the accent so the paired contrast ink stays readable. */
  --nw-rate-median: color-mix(in srgb, var(--nw-accent) 80%, var(--nw-surface));
  --nw-rate-low: color-mix(in srgb, var(--nw-accent) 65%, var(--nw-surface));
  --nw-rate-ink: var(--nw-accent-contrast);
  --nw-border: var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.12));
  --nw-border-strong: var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.3));
  --nw-track: var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.12));
  --nw-bar-hatch: color-mix(in srgb, var(--nw-fg) 16%, transparent);
  --nw-bar-hatch-gap: color-mix(in srgb, var(--nw-fg) 5%, transparent);
  --nw-bar-edge: color-mix(in srgb, var(--nw-fg) 22%, transparent);
  --nw-good: var(--dsw-alias-state-success-primary, #3fb950);
  --nw-warn: var(--dsw-alias-state-warn-primary, #d29922);
  --nw-bad: var(--dsw-alias-state-error-primary, #f85149);
  --nw-info: var(--dsw-alias-brand-primary, #4d6bfe);
  --nw-shadow: 0 18px 44px rgba(0, 0, 0, 0.42), 0 2px 6px rgba(0, 0, 0, 0.25);
}
.nw-root[data-nw-theme="harness"][data-nw-scheme="light"] {
  --nw-bar-hatch: color-mix(in srgb, var(--nw-fg) 12%, transparent);
  --nw-bar-hatch-gap: color-mix(in srgb, var(--nw-fg) 3.5%, transparent);
}
.nw-root[data-nw-theme="harness"] .nw-brand__mark,
.nw-root[data-nw-theme="harness"] .nw-page__mark {
  background: var(--dsw-alias-bg-layer-2, #1f2624);
  color: var(--dsw-alias-label-primary, #f2f2f2);
  border: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.12));
}
.nw-root *, .nw-root *::before, .nw-root *::after { box-sizing: border-box; }
/* :where keeps this base rule below button-variant classes in specificity, so
   the primary button's contrast colour is not overridden by inherited text. */
.nw-root :where(button) { font: inherit; color: inherit; cursor: pointer; }
.nw-root button:disabled { cursor: not-allowed; opacity: 0.5; }
.nw-root input, .nw-root select { font: inherit; color: inherit; }
.nw-root :focus-visible { outline: 2px solid var(--nw-accent); outline-offset: 2px; }
.nw-root svg { display: block; flex: none; }
.nw-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.nw-row { display: flex; align-items: center; gap: 8px; }
.nw-row--between { justify-content: space-between; }
.nw-row--wrap { flex-wrap: wrap; }
.nw-col { display: flex; flex-direction: column; gap: 8px; }
.nw-grow { flex: 1 1 auto; min-width: 0; }
.nw-muted { color: var(--nw-fg2); }
.nw-faint { color: var(--nw-fg3); }
.nw-small { font-size: 12px; }
/* Timestamp meta: same 11.5px size as the quota detail lines (e.g. "$x remaining"). */
.nw-updated { font-size: 11.5px; line-height: 1.5; color: var(--nw-fg3); font-variant-numeric: tabular-nums; }
.nw-mono, .nw-num { font-variant-numeric: tabular-nums; }
.nw-kicker { font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--nw-fg3); }
.nw-truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nw-wrap { overflow-wrap: anywhere; }
.nw-link { display: inline-flex; align-items: center; gap: 5px; padding: 4px 6px; margin: -4px -6px; border: 0; background: transparent; color: var(--nw-accent-strong); font-weight: 600; font-size: 12.5px; border-radius: 6px; text-decoration: none; }
.nw-link:hover { background: var(--nw-accent-soft); }
.nw-divider { height: 1px; background: var(--nw-border); border: 0; margin: 0; }

/* Surfaces */
.nw-card { background: var(--nw-surface); border: 1px solid var(--nw-border); border-radius: var(--nw-radius); }
.nw-badge { display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 8px; border-radius: 999px; border: 1px solid var(--nw-border); background: var(--nw-surface-2); color: var(--nw-fg2); font-size: 11px; font-weight: 600; letter-spacing: 0.01em; white-space: nowrap; }
.nw-badge--accent { background: var(--nw-accent-soft); border-color: transparent; color: var(--nw-accent-strong); }
.nw-badge--good { color: var(--nw-good); background: transparent; border-color: currentColor; }
.nw-badge--warn { color: var(--nw-warn); background: transparent; border-color: currentColor; }
.nw-badge--bad { color: var(--nw-bad); background: transparent; border-color: currentColor; }
.nw-chip { display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; border-radius: 7px; border: 1px solid var(--nw-border); background: var(--nw-surface-2); font-size: 11.5px; font-weight: 500; color: var(--nw-fg2); }
.nw-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--nw-fg3); flex: none; }
.nw-dot--on { background: var(--nw-good); box-shadow: 0 0 0 3px color-mix(in srgb, var(--nw-good) 18%, transparent); }
.nw-dot--off { background: var(--nw-fg3); }
.nw-dot--warn { background: var(--nw-warn); }

/* Buttons */
.nw-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--nw-border-strong); background: transparent; color: var(--nw-fg); font-size: 12.5px; font-weight: 600; white-space: nowrap; transition: background 120ms ease, border-color 120ms ease, transform 80ms ease; }
.nw-btn:hover:not(:disabled) { background: var(--nw-surface-2); }
.nw-btn:active:not(:disabled) { transform: translateY(1px); }
.nw-btn--primary { background: var(--nw-accent); border-color: transparent; color: var(--nw-accent-contrast); }
.nw-btn--primary:hover:not(:disabled) { background: var(--nw-accent-strong); }
.nw-btn--ghost { border-color: transparent; color: var(--nw-fg2); }
.nw-btn--ghost:hover:not(:disabled) { color: var(--nw-fg); background: var(--nw-surface-2); }
.nw-btn--danger { border-color: transparent; color: var(--nw-bad); }
.nw-btn--danger:hover:not(:disabled) { background: color-mix(in srgb, var(--nw-bad) 12%, transparent); }
.nw-btn--sm { height: 28px; padding: 0 9px; font-size: 12px; border-radius: 7px; }
.nw-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 7px; border: 0; background: transparent; color: var(--nw-fg2); transition: background 120ms ease, color 120ms ease; }
.nw-icon-btn:hover:not(:disabled) { background: var(--nw-surface-2); color: var(--nw-fg); }
.nw-spinner { width: 13px; height: 13px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: nw-spin 700ms linear infinite; opacity: 0.8; flex: none; }
@keyframes nw-spin { to { transform: rotate(360deg); } }

/* Inputs */
.nw-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.nw-field__label { font-size: 12px; font-weight: 600; color: var(--nw-fg); }
.nw-field__hint { font-size: 11.5px; color: var(--nw-fg3); line-height: 1.45; }
.nw-field__error { font-size: 11.5px; color: var(--nw-bad); }
.nw-input { height: 34px; width: 100%; padding: 0 10px; border-radius: 8px; border: 1px solid var(--nw-border-strong); background: var(--nw-surface); color: var(--nw-fg); font-size: 13px; outline: none; transition: border-color 120ms ease, box-shadow 120ms ease; }
.nw-input::placeholder { color: var(--nw-fg3); }
.nw-input:hover { border-color: var(--nw-fg2); }
.nw-input:focus { border-color: var(--nw-accent); box-shadow: 0 0 0 3px var(--nw-accent-soft); }
.nw-input--mono { font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; font-size: 12.5px; }
.nw-input--sm { height: 30px; font-size: 12.5px; }
.nw-search { position: relative; }
.nw-search .nw-input { padding-left: 30px; }
.nw-search__icon { position: absolute; left: 9px; top: 50%; transform: translateY(-50%); color: var(--nw-fg3); pointer-events: none; }
.nw-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.nw-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }

/* Switch */
.nw-switch { position: relative; display: inline-flex; align-items: center; width: 36px; height: 20px; padding: 0; border-radius: 999px; border: 1px solid var(--nw-border-strong); background: var(--nw-surface-3); transition: background 140ms ease, border-color 140ms ease; flex: none; }
.nw-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--nw-fg2); transition: transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1), background 140ms ease; }
.nw-switch[aria-checked="true"] { background: var(--nw-accent); border-color: var(--nw-accent); }
.nw-switch[aria-checked="true"]::after { transform: translateX(16px); background: var(--nw-accent-contrast); }

/* Progress bars */
.nw-bar { position: relative; height: 6px; border-radius: 999px; background: var(--nw-track); overflow: hidden; flex: 1 1 auto; min-width: 24px; }
.nw-bar__fill { position: absolute; inset: 0 auto 0 0; border-radius: 999px; background: var(--nw-accent); transition: width 320ms cubic-bezier(0.2, 0.8, 0.2, 1), background 140ms ease; min-width: 0; }
.nw-bar__fill[data-tone="elevated"] { background: var(--nw-warn); }
.nw-bar__fill[data-tone="high"], .nw-bar__fill[data-tone="exhausted"] { background: var(--nw-bad); }
.nw-bar__fill[data-tone="unknown"] { background: var(--nw-fg3); }
.nw-bar--lg { height: 8px; }
/* Grid rows stretch their metrics to equal height; keep the bar itself at its standard thickness. */
.nw-quota-row > .nw-bar { flex: 0 0 auto; }
/* Opt-in barber-shop hatch on unfilled usage tracks, matching Neuralwatt's pricing bars. */
.nw-root[data-nw-bars="hatched"] .nw-bar,
.nw-root[data-nw-bars="hatched"] .nw-pill__track {
  background: repeating-linear-gradient(135deg, var(--nw-bar-hatch) 0 2px, var(--nw-bar-hatch-gap) 2px 7px);
  box-shadow: inset 0 0 0 1px var(--nw-bar-edge);
}
.nw-root[data-nw-bars="solid"] .nw-bar,
.nw-root[data-nw-bars="solid"] .nw-pill__track {
  background: var(--nw-track);
  box-shadow: none;
}

/* Tabs / segmented */
.nw-tabs { display: inline-flex; align-items: center; gap: 2px; padding: 3px; border-radius: 10px; background: var(--nw-surface-2); border: 1px solid var(--nw-border); max-width: 100%; overflow-x: auto; }
.nw-tab { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 12px; border: 0; border-radius: 7px; background: transparent; color: var(--nw-fg2); font-size: 12.5px; font-weight: 600; white-space: nowrap; transition: background 120ms ease, color 120ms ease; }
.nw-tab:hover { color: var(--nw-fg); }
.nw-tab[aria-selected="true"] { background: var(--nw-surface); color: var(--nw-fg); box-shadow: 0 1px 2px rgba(8, 26, 23, 0.12), 0 0 0 1px var(--nw-border); }
.nw-seg { display: inline-flex; max-width: 100%; padding: 2px; border-radius: 8px; background: var(--nw-surface-2); border: 1px solid var(--nw-border); gap: 2px; }
.nw-seg__item { height: 26px; padding: 0 10px; border: 0; border-radius: 6px; background: transparent; color: var(--nw-fg2); font-size: 12px; font-weight: 600; white-space: nowrap; }
.nw-seg__item[aria-pressed="true"], .nw-seg__item[aria-selected="true"] { background: var(--nw-surface); color: var(--nw-fg); box-shadow: 0 1px 2px rgba(8, 26, 23, 0.12); }
.nw-seg__item:hover:not([aria-pressed="true"]) { color: var(--nw-fg); }

/* Pill */
.nw-pill { display: inline-flex; align-items: center; gap: 7px; height: 28px; padding: 0 10px 0 8px; border-radius: 999px; border: 1px solid var(--nw-border); background: var(--nw-surface-2); color: var(--nw-fg); font-size: 12px; font-weight: 600; white-space: nowrap; transition: background 120ms ease, border-color 120ms ease, box-shadow 120ms ease; }
.nw-pill:hover { border-color: var(--nw-border-strong); background: var(--nw-surface-3); }
.nw-pill[aria-expanded="true"] { border-color: var(--nw-accent); box-shadow: 0 0 0 3px var(--nw-accent-soft); }
.nw-pill__mark { color: var(--nw-accent); display: inline-flex; }
.nw-pill__label { max-width: 96px; overflow: hidden; text-overflow: ellipsis; }
.nw-pill__track { position: relative; width: 48px; height: 6px; border-radius: 999px; background: var(--nw-track); overflow: hidden; flex: none; }
.nw-pill__fill { position: absolute; inset: 0 auto 0 0; border-radius: 999px; background: var(--nw-accent); transition: width 320ms cubic-bezier(0.2, 0.8, 0.2, 1); }
.nw-pill[data-tone="elevated"] .nw-pill__fill { background: var(--nw-warn); }
.nw-pill[data-tone="high"] .nw-pill__fill, .nw-pill[data-tone="exhausted"] .nw-pill__fill { background: var(--nw-bad); }
.nw-pill__pct { font-variant-numeric: tabular-nums; min-width: 30px; text-align: right; }

/* Popover */
.nw-pop-anchor { position: fixed; inset: 0; z-index: 2147483000; }
.nw-pop { position: fixed; width: 340px; max-width: calc(100vw - 16px); max-height: min(72vh, 620px); overflow-x: hidden; overflow-y: auto; background: var(--nw-surface); border: 1px solid var(--nw-border); border-radius: 16px; box-shadow: var(--nw-shadow); padding: 16px; outline: none; scrollbar-width: thin; }
.nw-pop__head { display: flex; align-items: center; gap: 9px; margin-bottom: 12px; }
.nw-pop__title { font-size: 14px; font-weight: 700; letter-spacing: -0.01em; }
.nw-pop__section { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--nw-border); }
.nw-pop__foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--nw-border); }
.nw-quota-row { display: flex; flex-direction: column; gap: 5px; margin-bottom: 11px; }
.nw-quota-row__top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.nw-quota-row__label { font-size: 12.5px; font-weight: 600; }
.nw-quota-row__right { display: inline-flex; align-items: baseline; gap: 8px; white-space: nowrap; }
.nw-quota-row__pct { font-weight: 700; font-size: 12.5px; min-width: 38px; text-align: right; }
.nw-quota-row__meta { display: flex; justify-content: space-between; gap: 8px; font-size: 11.5px; color: var(--nw-fg3); }
.nw-quota-view { transition: opacity 160ms ease; }
.nw-quota-view--cached { opacity: 0.5; }
.nw-sidebar__cache-note { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; color: var(--nw-fg3); font-size: 11.5px; line-height: 1.4; }
.nw-quota-group { display: flex; flex-direction: column; }
.nw-quota-group--clickable { width: calc(100% + 16px); margin: -8px -8px -5px; padding: 8px 8px 6px; border: 0; border-radius: 10px; background: transparent; text-align: left; font: inherit; color: inherit; cursor: pointer; transition: background 120ms ease; }
.nw-quota-group--clickable > .nw-quota-row { margin-bottom: 11px; }
.nw-quota-group--clickable > .nw-quota-row:last-child { margin-bottom: 0; }
.nw-quota-group--clickable:hover { background: var(--nw-surface-2); }
.nw-quota-group--clickable:hover .nw-quota-row__label { color: var(--nw-accent-strong); }
.nw-quota-group--clickable:active .nw-bar__fill { filter: brightness(0.92); }
.nw-quota-group--clickable:focus-visible { outline: 2px solid var(--nw-accent); outline-offset: 2px; }
.nw-quota-row__chevron { color: var(--nw-fg3); opacity: 0.8; transition: transform 120ms ease, color 120ms ease; }
.nw-quota-group--clickable:hover .nw-quota-row__chevron, .nw-quota-group--clickable:focus-visible .nw-quota-row__chevron { color: var(--nw-accent-strong); opacity: 1; transform: translateX(1px); }
.nw-account-option { display: flex; align-items: center; gap: 9px; width: 100%; padding: 8px 9px; border: 1px solid transparent; border-radius: 9px; background: transparent; text-align: left; transition: background 120ms ease, border-color 120ms ease; }
.nw-account-option:hover { background: var(--nw-surface-2); }
.nw-account-option[aria-pressed="true"] { background: var(--nw-accent-soft); border-color: color-mix(in srgb, var(--nw-accent) 35%, transparent); }
.nw-radio { width: 14px; height: 14px; border-radius: 50%; border: 1.5px solid var(--nw-border-strong); display: inline-flex; align-items: center; justify-content: center; flex: none; }
.nw-account-option[aria-pressed="true"] .nw-radio { border-color: var(--nw-accent-strong); }
.nw-account-option[aria-pressed="true"] .nw-radio::after { content: ""; width: 7px; height: 7px; border-radius: 50%; background: var(--nw-accent-strong); }
.nw-model-filter { max-width: 220px; }
.nw-model-filter__label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nw-model-filter__clear { margin-left: auto; }
.nw-model-filter__list { display: flex; flex-direction: column; gap: 2px; }
.nw-model-filter__option { cursor: pointer; }
.nw-model-filter__option[aria-checked="true"] { background: var(--nw-accent-soft); border-color: color-mix(in srgb, var(--nw-accent) 35%, transparent); }
.nw-model-filter__check { width: 15px; height: 15px; border-radius: 4px; border: 1.5px solid var(--nw-border-strong); display: inline-flex; align-items: center; justify-content: center; flex: none; color: var(--nw-accent-strong); }
.nw-model-filter__option[aria-checked="true"] .nw-model-filter__check { border-color: var(--nw-accent-strong); background: var(--nw-surface); }
.nw-model-filter__text { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1 1 auto; text-align: left; }
.nw-model-filter__name { font-size: 12.5px; font-weight: 600; overflow-wrap: anywhere; }
.nw-model-filter__id { font-size: 11px; color: var(--nw-fg3); font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; overflow-wrap: anywhere; }

/* Sidebar card */
/* The host's footer-actions row stretches its children; fill all of it. */
.nw-sidebar-root { width: 100%; min-width: 0; display: flex; }
.nw-sidebar { display: flex; flex-direction: column; gap: 10px; padding: 12px; background: var(--nw-surface); border: 1px solid var(--nw-border); border-radius: var(--nw-radius); box-shadow: 0 1px 2px rgba(8, 26, 23, 0.04); width: 100%; min-width: 0; container-type: inline-size; }
.nw-sidebar__head { display: flex; align-items: center; gap: 8px; min-width: 0; }
.nw-brand { display: inline-flex; align-items: center; gap: 7px; min-width: 0; }
.nw-brand__mark { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 7px; background: #081a17; color: #e69274; flex: none; }
.nw-brand__name { font-weight: 700; font-size: 13px; letter-spacing: -0.01em; white-space: nowrap; }
.nw-sidebar__acct { min-width: 0; margin-left: auto; display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 7px; border-radius: 6px; background: var(--nw-surface-2); color: var(--nw-fg2); font-size: 11px; font-weight: 600; max-width: 120px; }
.nw-sidebar__tabs { display: flex; justify-content: center; }
.nw-sidebar__body { min-height: 0; }
.nw-trend-pane { display: flex; flex-direction: column; }
.nw-sidebar__separator { flex: none; height: 1px; margin: 4px 0 16px; border: 0; background: var(--nw-border); }
.nw-sidebar__foot { display: flex; flex-direction: column; gap: 2px; padding-top: 9px; border-top: 1px solid var(--nw-border); }
.nw-foot-row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; min-width: 0; }
.nw-foot-rate { font-size: 11.5px; line-height: 1.5; color: var(--nw-fg2); white-space: nowrap; font-variant-numeric: tabular-nums; }
.nw-foot-rate b { color: var(--nw-fg); font-weight: 600; }
.nw-empty { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px 0 6px; color: var(--nw-fg2); font-size: 12px; text-align: left; }
.nw-empty__title { font-weight: 600; color: var(--nw-fg); font-size: 12.5px; }
.nw-empty--compact { align-items: center; padding: 8px 4px; text-align: center; }

/* Collapsed sidebar views */
.nw-sidebar--compact { gap: 8px; padding: 10px; }
.nw-sidebar__head--compact .nw-sidebar__acct { max-width: 104px; }
.nw-sidebar__head--compact .nw-icon-btn { flex: none; }
.nw-compact-quota { display: flex; flex-direction: column; gap: 8px; width: 100%; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--nw-border); background: var(--nw-surface-2); color: var(--nw-fg); text-align: left; cursor: pointer; transition: border-color 120ms ease, background 120ms ease; }
.nw-compact-quota:hover { border-color: var(--nw-border-strong); background: var(--nw-surface); }
.nw-compact-quota:focus-visible { outline: 2px solid var(--nw-accent); outline-offset: 2px; }
.nw-compact-row { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.nw-compact-row__top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; min-width: 0; font-size: 11.5px; }
.nw-compact-row__label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--nw-fg2); font-weight: 600; }
.nw-compact-row__pct { flex: none; color: var(--nw-fg); font-weight: 700; font-variant-numeric: tabular-nums; }
.nw-compact-row .nw-bar { display: block; width: 100%; height: 5px; min-width: 0; }
.nw-sidebar__cache-note--compact { margin-bottom: 0; }
.nw-sidebar-root--minimal { align-items: stretch; }
.nw-sidebar-pill { display: flex; align-items: center; gap: 6px; width: 100%; min-width: 0; max-width: 100%; height: 26px; padding: 0 9px 0 7px; border-radius: 999px; border: 1px solid var(--nw-border); background: var(--nw-surface); color: var(--nw-fg); cursor: pointer; transition: border-color 120ms ease, background 120ms ease, opacity 120ms ease; }
.nw-sidebar-pill:hover { border-color: var(--nw-border-strong); background: var(--nw-surface-2); }
.nw-sidebar-pill:focus-visible { outline: 2px solid var(--nw-accent); outline-offset: 2px; }
.nw-sidebar-pill--cached { opacity: 0.72; }
.nw-sidebar-pill__mark { display: inline-flex; align-items: center; flex: none; color: var(--nw-accent); }
.nw-sidebar-pill__bar { display: block; flex: 1 1 auto; width: auto; height: 5px; min-width: 0; }
.nw-sidebar-pill__pct { flex: none; min-width: 30px; text-align: right; font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; }
.nw-trend-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-bottom: 9px; }
.nw-stat { padding: 7px 8px; border-radius: 9px; background: var(--nw-surface-2); border: 1px solid transparent; min-width: 0; }
.nw-stat__label { font-size: 10.5px; color: var(--nw-fg3); font-weight: 600; letter-spacing: 0.02em; }
.nw-stat__value { font-size: 13px; font-weight: 700; letter-spacing: -0.01em; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nw-stat__meta { font-size: 10.5px; color: var(--nw-fg3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nw-spark { display: flex; align-items: flex-end; gap: 3px; height: 74px; padding: 4px 2px 0; border-bottom: 1px solid var(--nw-border); }
.nw-spark__col { flex: 1 1 0; height: 100%; display: flex; align-items: flex-end; justify-content: center; min-width: 2px; }
.nw-spark__bar { width: 100%; max-width: 14px; min-height: 2px; border-radius: 3px 3px 1px 1px; background: color-mix(in srgb, var(--nw-accent) 38%, var(--nw-surface-3)); transition: height 240ms ease; }
.nw-spark__col[data-active="true"] .nw-spark__bar { background: var(--nw-accent); }
.nw-spark__labels { display: flex; justify-content: space-between; margin-top: 5px; font-size: 10.5px; color: var(--nw-fg3); }
.nw-trend-note { display: flex; justify-content: space-between; gap: 8px; margin-top: 8px; font-size: 11px; color: var(--nw-fg3); }
.nw-trend-note b { color: var(--nw-fg2); font-weight: 600; }

/* Settings */
.nw-settings { display: flex; flex-direction: column; gap: 14px; padding: 4px 2px 24px; min-height: 100%; }
.nw-settings__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.nw-title { margin: 0; font-size: 20px; line-height: 1.25; font-weight: 700; letter-spacing: -0.02em; }
.nw-sub { margin: 4px 0 0; color: var(--nw-fg2); font-size: 12.5px; line-height: 1.5; }
.nw-settings__body { display: flex; flex-direction: column; gap: 14px; }
.nw-section { display: flex; flex-direction: column; gap: 10px; }
.nw-section__head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.nw-section__title { margin: 0; font-size: 13px; font-weight: 700; letter-spacing: -0.005em; }
.nw-section__desc { margin: 0; color: var(--nw-fg2); font-size: 12px; line-height: 1.55; }
.nw-switch-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 14px 16px; }
.nw-switch-row__text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.nw-switch-row__title { font-size: 13px; font-weight: 600; }
.nw-switch-row__hint { font-size: 12px; color: var(--nw-fg2); line-height: 1.5; }
.nw-alert { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; border-radius: 10px; font-size: 12px; line-height: 1.5; border: 1px solid transparent; }
.nw-alert--info { background: var(--nw-surface-2); border-color: var(--nw-border); color: var(--nw-fg2); }
.nw-alert--error { background: color-mix(in srgb, var(--nw-bad) 10%, transparent); border-color: color-mix(in srgb, var(--nw-bad) 35%, transparent); color: var(--nw-bad); }
.nw-alert--warn { background: color-mix(in srgb, var(--nw-warn) 12%, transparent); border-color: color-mix(in srgb, var(--nw-warn) 40%, transparent); color: var(--nw-fg); }
.nw-alert--ok { background: color-mix(in srgb, var(--nw-good) 10%, transparent); border-color: color-mix(in srgb, var(--nw-good) 35%, transparent); color: var(--nw-good); }

.nw-account { padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; }
.nw-account__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.nw-account__name { font-size: 13.5px; font-weight: 700; letter-spacing: -0.01em; }
.nw-account__meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; }
.nw-account__metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 14px 18px; }
.nw-account__actions { display: flex; align-items: center; gap: 4px; flex: none; }
.nw-add-form { padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; background: var(--nw-surface-2); border-radius: var(--nw-radius); border: 1px dashed var(--nw-border-strong); }
.nw-add-form__row { display: grid; grid-template-columns: minmax(140px, 0.8fr) minmax(180px, 1.2fr) auto; gap: 10px; align-items: end; }
.nw-advanced { display: flex; flex-direction: column; gap: 14px; }
.nw-advanced__card { padding: 16px; display: flex; flex-direction: column; gap: 14px; }
.nw-advanced__title { margin: 0; font-size: 13px; font-weight: 700; }
.nw-advanced__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 16px; }
.nw-radio-cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.nw-radio-card { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; padding: 10px 11px; border-radius: 10px; border: 1px solid var(--nw-border); background: var(--nw-surface); text-align: left; transition: border-color 120ms ease, background 120ms ease; }
.nw-radio-card:hover:not(:disabled) { border-color: var(--nw-border-strong); }
.nw-radio-card[aria-checked="true"] { border-color: var(--nw-accent); background: var(--nw-accent-soft); }
.nw-radio-card__title { display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 12.5px; }
.nw-radio-card__dot { width: 12px; height: 12px; border-radius: 50%; border: 1.5px solid var(--nw-border-strong); display: inline-flex; align-items: center; justify-content: center; flex: none; }
.nw-radio-card[aria-checked="true"] .nw-radio-card__dot { border-color: var(--nw-accent-strong); }
.nw-radio-card[aria-checked="true"] .nw-radio-card__dot::after { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--nw-accent-strong); }
.nw-radio-card__hint { font-size: 11.5px; color: var(--nw-fg2); line-height: 1.45; }
.nw-save-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0 0; position: sticky; bottom: 0; background: linear-gradient(to top, var(--nw-bg) 70%, transparent); z-index: 2; }
.nw-preview-box { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 14px; border-radius: 12px; background: var(--nw-surface-2); border: 1px solid var(--nw-border); }
.nw-preview-box__label { font-size: 11.5px; font-weight: 600; color: var(--nw-fg3); }

/* Interface theme selector (Appearance) */
.nw-theme-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.nw-theme-card { display: flex; flex-direction: column; gap: 9px; padding: 14px; border-radius: 14px; border: 1.5px solid var(--nw-border); background: var(--nw-surface); text-align: left; transition: border-color 120ms ease, box-shadow 120ms ease, background 120ms ease; }
.nw-theme-card:hover:not(:disabled) { border-color: var(--nw-border-strong); }
.nw-theme-card[aria-checked="true"] { border-color: var(--nw-accent); box-shadow: 0 0 0 1px var(--nw-accent); }
.nw-theme-card__head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.nw-theme-card__title { display: inline-flex; align-items: center; gap: 7px; font-size: 13.5px; font-weight: 700; letter-spacing: -0.01em; }
.nw-theme-card__hint { display: block; margin: 0 0 2px; font-size: 11.5px; color: var(--nw-fg2); line-height: 1.5; min-height: 2.9em; }
.nw-theme-card__radio { width: 18px; height: 18px; border-radius: 50%; border: 1.5px solid var(--nw-border-strong); display: inline-flex; align-items: center; justify-content: center; flex: none; transition: border-color 120ms ease; }
.nw-theme-card[aria-checked="true"] .nw-theme-card__radio { border-color: var(--nw-accent); }
.nw-theme-card[aria-checked="true"] .nw-theme-card__radio::after { content: ""; width: 9px; height: 9px; border-radius: 50%; background: var(--nw-accent); }
.nw-theme-preview.nw-root { border-radius: 11px; padding: 13px 13px 12px; border: 1px solid var(--nw-border); background: var(--nw-bg); display: flex; flex-direction: column; gap: 9px; pointer-events: none; min-height: 158px; font-size: 12px; }
.nw-theme-preview__brand { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--nw-fg); }
.nw-theme-preview__name { display: inline-flex; align-items: center; gap: 6px; font-weight: 700; font-size: 14px; letter-spacing: -0.015em; }
.nw-theme-preview__dots { display: inline-flex; gap: 4px; }
.nw-theme-preview__dots i { display: block; width: 7px; height: 7px; border-radius: 50%; }
.nw-theme-preview__dots i:nth-child(1) { background: var(--nw-accent); }
.nw-theme-preview__dots i:nth-child(2) { background: var(--nw-warn); }
.nw-theme-preview__dots i:nth-child(3) { background: var(--nw-good); }
.nw-theme-preview__sub { margin-top: -5px; font-size: 10.5px; color: var(--nw-fg2); }
.nw-theme-preview__quota { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border-radius: 8px; background: var(--nw-surface); border: 1px solid var(--nw-border); color: var(--nw-fg); font-size: 11px; font-weight: 600; }
.nw-theme-preview__quota .nw-bar { display: block; width: 100%; }
.nw-theme-preview__pill { align-self: flex-start; height: 22px; padding: 0 9px; font-size: 10.5px; gap: 5px; background: var(--nw-surface-2); cursor: default; }
.nw-theme-preview__pill .nw-pill__label { max-width: none; }

/* Sidebar view selector (Appearance) */
.nw-view-cards { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.nw-view-card .nw-theme-card__hint { min-height: 4.4em; }
.nw-view-preview.nw-root { display: flex; align-items: center; justify-content: center; min-height: 184px; padding: 14px; border-radius: 11px; border: 1px solid var(--nw-border); background: var(--nw-bg); pointer-events: none; font-size: 12px; }
.nw-view-preview__surface { display: flex; flex-direction: column; gap: 5px; width: 100%; max-width: 200px; min-width: 0; padding: 8px; border-radius: 10px; border: 1px solid var(--nw-border); background: var(--nw-surface); box-shadow: 0 3px 10px rgba(8, 26, 23, 0.06); }
.nw-view-preview__head { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; }
.nw-view-preview__brand { display: inline-flex; align-items: center; gap: 4px; font-size: 10px; font-weight: 700; white-space: nowrap; }
.nw-view-preview__acct { display: inline-flex; align-items: center; gap: 3px; max-width: 64px; padding: 1px 5px; border-radius: 4px; background: var(--nw-surface-2); color: var(--nw-fg2); font-size: 8.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nw-view-preview__acct .nw-dot { width: 4px; height: 4px; box-shadow: none; }
.nw-view-preview__tabs { display: flex; gap: 3px; }
.nw-view-preview__tabs > span { padding: 2px 6px; border-radius: 5px; color: var(--nw-fg2); font-size: 8.5px; font-weight: 600; }
.nw-view-preview__tabs > span[data-on="true"] { color: var(--nw-accent); background: color-mix(in srgb, var(--nw-accent) 12%, transparent); }
.nw-view-preview__metric { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.nw-view-preview__metric-head { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; color: var(--nw-fg); font-size: 9px; font-weight: 600; white-space: nowrap; }
.nw-view-preview__metric-head > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--nw-fg2); }
.nw-view-preview__metric .nw-bar { display: block; width: 100%; height: 4px; min-width: 0; }
.nw-view-preview__foot { display: flex; justify-content: space-between; gap: 6px; padding-top: 4px; border-top: 1px solid var(--nw-border); color: var(--nw-fg3); font-size: 8.5px; white-space: nowrap; }
.nw-view-preview__pill.nw-sidebar-pill { height: 24px; padding: 0 8px; gap: 5px; cursor: default; }
.nw-view-preview__pill .nw-sidebar-pill__pct { min-width: 26px; font-size: 10px; }

/* Usage bar style selector (Appearance) */
.nw-bar-preview__surface { display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: 300px; min-width: 0; padding: 14px; border-radius: 10px; border: 1px solid var(--nw-border); background: var(--nw-surface); box-shadow: 0 3px 10px rgba(8, 26, 23, 0.06); }
.nw-bar-preview__row { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.nw-bar-preview__head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; color: var(--nw-fg2); font-size: 11px; font-weight: 600; }
.nw-bar-preview__head .nw-num { color: var(--nw-fg); font-weight: 700; }
.nw-bar-preview__row .nw-bar { display: block; width: 100%; height: 8px; min-width: 0; }

/* Models */
.nw-models { display: flex; flex-direction: column; gap: 10px; }
.nw-models__toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.nw-models__status { font-size: 11.5px; color: var(--nw-fg3); margin-left: auto; text-align: right; }
.nw-models__split { display: grid; grid-template-columns: minmax(220px, 310px) minmax(0, 1fr); gap: 12px; align-items: start; }
.nw-models__list { padding: 8px; display: flex; flex-direction: column; gap: 6px; max-height: 560px; overflow: auto; scrollbar-width: thin; }
.nw-model-row { display: flex; align-items: center; gap: 8px; padding: 8px 9px; border-radius: 9px; border: 1px solid transparent; background: transparent; text-align: left; width: 100%; transition: background 100ms ease; }
.nw-model-row:hover { background: var(--nw-surface-2); }
.nw-model-row[data-selected="true"] { background: var(--nw-accent-soft); border-color: color-mix(in srgb, var(--nw-accent) 30%, transparent); }
.nw-model-row__main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.nw-model-row__name { font-size: 12.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nw-model-row__id { font-size: 11px; color: var(--nw-fg3); font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nw-models__detail { padding: 16px; min-height: 260px; display: flex; flex-direction: column; gap: 14px; }
.nw-detail__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.nw-detail__name { margin: 0; font-size: 16px; font-weight: 700; letter-spacing: -0.015em; line-height: 1.3; }
.nw-detail__id { font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; font-size: 11.5px; color: var(--nw-fg3); margin-top: 2px; overflow-wrap: anywhere; }
.nw-detail__desc { margin: 0; font-size: 12.5px; color: var(--nw-fg2); line-height: 1.55; }
.nw-detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; }
.nw-detail-item { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.nw-detail-item__label { font-size: 11px; font-weight: 600; color: var(--nw-fg3); letter-spacing: 0.02em; }
.nw-detail-item__value { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.nw-price-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.nw-price { padding: 9px 10px; border-radius: 9px; background: var(--nw-surface-2); min-width: 0; }
.nw-price__label { font-size: 10.5px; font-weight: 600; color: var(--nw-fg3); }
.nw-price__value { font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; margin-top: 1px; }
.nw-price__unit { font-size: 10px; color: var(--nw-fg3); }
.nw-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.nw-detail-section { display: flex; flex-direction: column; gap: 6px; }
.nw-models-empty { padding: 22px 16px; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; color: var(--nw-fg2); font-size: 12.5px; }

/* Page */
.nw-page { height: 100%; min-height: 0; display: flex; flex-direction: column; background: var(--nw-bg); color: var(--nw-fg); }
.nw-page__scroller { flex: 1 1 auto; overflow: auto; min-height: 0; scrollbar-width: thin; }
.nw-page__inner { max-width: 1180px; margin: 0 auto; padding: 26px 28px 40px; display: flex; flex-direction: column; gap: 18px; container: nw-page / inline-size; }
.nw-page__header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.nw-page__lead { display: flex; align-items: flex-start; gap: 12px; min-width: 0; }
.nw-page__mark { width: 40px; height: 40px; border-radius: 12px; background: #081a17; color: #e69274; display: inline-flex; align-items: center; justify-content: center; flex: none; border: 1px solid rgba(253, 252, 247, 0.08); }
.nw-page__title { margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700; letter-spacing: -0.025em; }
.nw-page__sub { margin: 4px 0 0; color: var(--nw-fg2); font-size: 13px; }
.nw-page__tools { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
/* Grow cards to share each line; balance keeps the wrapped rows from leaving an orphan. */
.nw-kpis { display: flex; flex-wrap: wrap; flex-wrap: balance; gap: 10px; }
.nw-kpi { flex: 1 1 140px; padding: 13px 14px; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.nw-kpi__label { font-size: 11px; font-weight: 600; color: var(--nw-fg3); letter-spacing: 0.03em; text-transform: uppercase; }
.nw-kpi__value { font-size: 21px; font-weight: 700; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; line-height: 1.25; overflow-wrap: anywhere; }
.nw-kpi__meta { font-size: 11.5px; color: var(--nw-fg2); }
.nw-panel { padding: 16px 18px; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.nw-panel__head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.nw-panel__title { margin: 0; font-size: 14px; font-weight: 700; letter-spacing: -0.01em; }
.nw-panel__meta { font-size: 11.5px; color: var(--nw-fg3); }
.nw-chart { width: 100%; height: auto; display: block; overflow: visible; }
.nw-chart text { font-family: var(--nw-font); font-weight: 400; }
.nw-chart-legend { display: flex; align-items: center; gap: 14px; font-size: 11.5px; color: var(--nw-fg2); flex-wrap: wrap; }
.nw-chart-legend span { display: inline-flex; align-items: center; gap: 5px; }
.nw-chart-legend__series { gap: 10px; }
.nw-legend-swatch { width: 8px; height: 8px; border-radius: 2px; background: var(--nw-accent); }
.nw-legend-swatch--peak { background: var(--nw-rate-peak); }
.nw-legend-swatch--median { background: var(--nw-rate-median); }
.nw-legend-swatch--low { background: var(--nw-rate-low); }
.nw-trajectory-chart { position: relative; }
.nw-trajectory-swatch { display: block; flex: none; overflow: visible; }
.nw-trajectory-tooltip {
  position: absolute; z-index: 2; pointer-events: none; min-width: 150px; max-width: 230px;
  padding: 7px 9px; border: 1px solid var(--nw-border); border-radius: 8px;
  background: var(--nw-surface); box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12);
  font-size: 11.5px; color: var(--nw-fg2);
}
.nw-trajectory-tooltip--left { transform: translateX(-4px); }
.nw-trajectory-tooltip--center { transform: translateX(-50%); }
.nw-trajectory-tooltip--right { transform: translateX(calc(-100% + 4px)); }
.nw-trajectory-tooltip__head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
.nw-trajectory-tooltip__date { font-weight: 600; color: var(--nw-fg); white-space: nowrap; }
.nw-trajectory-tooltip__kind { color: var(--nw-fg3); text-transform: uppercase; letter-spacing: 0.04em; font-size: 10px; white-space: nowrap; }
.nw-trajectory-tooltip__row { display: flex; align-items: center; gap: 6px; line-height: 1.55; }
.nw-trajectory-tooltip__dot { width: 6px; height: 6px; border-radius: 50%; flex: none; }
.nw-trajectory-tooltip__name { color: var(--nw-fg2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nw-trajectory-tooltip__resource { color: var(--nw-fg3); font-size: 10.5px; white-space: nowrap; }
.nw-trajectory-tooltip__value { margin-left: auto; font-variant-numeric: tabular-nums; font-weight: 600; color: var(--nw-fg); white-space: nowrap; }
.nw-trajectory-legend { display: flex; flex-wrap: wrap; gap: 5px 14px; font-size: 11.5px; color: var(--nw-fg2); }
.nw-trajectory-legend__item { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.nw-trajectory-legend__name { font-weight: 600; color: var(--nw-fg); overflow-wrap: anywhere; }
.nw-trajectory-legend__value { font-variant-numeric: tabular-nums; color: var(--nw-fg3); }
.nw-chart__rate-label { fill: var(--nw-rate-ink); font-variant-numeric: tabular-nums; letter-spacing: -0.02em; pointer-events: none; }
.nw-chart__rate-label--outside { fill: var(--nw-fg); }
.nw-chart__value-label { fill: var(--nw-fg); font-variant-numeric: tabular-nums; letter-spacing: -0.02em; pointer-events: none; }
.nw-table-wrap { overflow-x: auto; scrollbar-width: thin; margin: 0 -4px; }
.nw-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.nw-table th { text-align: left; font-size: 10.5px; font-weight: 600; color: var(--nw-fg3); letter-spacing: 0.04em; text-transform: uppercase; padding: 6px 8px; border-bottom: 1px solid var(--nw-border); white-space: nowrap; }
.nw-table td { padding: 9px 8px; border-bottom: 1px solid var(--nw-border); vertical-align: middle; white-space: nowrap; }
.nw-table tr:last-child td { border-bottom: 0; }
.nw-table th.nw-right, .nw-table td.nw-right { text-align: right; }
.nw-table th .nw-sort { display: inline-flex; align-items: center; gap: 3px; padding: 0; border: 0; background: none; font: inherit; color: inherit; letter-spacing: inherit; text-transform: inherit; cursor: pointer; }
.nw-table th .nw-sort:hover { color: var(--nw-fg); }
.nw-table th .nw-sort:focus-visible { outline: 2px solid var(--nw-accent); outline-offset: 2px; border-radius: 3px; }
.nw-sort__arrow { font-size: 9px; line-height: 1; opacity: 0.35; }
.nw-sort__arrow--on { opacity: 1; color: var(--nw-accent); }
.nw-table th .nw-sort:hover .nw-sort__arrow { opacity: 0.7; }
.nw-table th .nw-sort:hover .nw-sort__arrow--on { opacity: 1; }
.nw-table td.nw-wrap-cell { white-space: normal; min-width: 160px; }
.nw-table__primary { font-weight: 600; }
.nw-table__sub { display: block; font-size: 11px; color: var(--nw-fg3); margin-top: 1px; }
.nw-share { display: inline-flex; flex-direction: column; gap: 3px; align-items: flex-end; min-width: 70px; }
.nw-share .nw-bar { width: 64px; height: 4px; }
.nw-live-account { display: flex; flex-direction: column; gap: 5px; padding: 9px 0; border-top: 1px solid var(--nw-border); }
.nw-live-account:first-child { border-top: 0; padding-top: 0; }
.nw-live-account__top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.nw-live-account__name { font-weight: 600; font-size: 12.5px; display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.nw-live-account__meta { font-size: 11.5px; color: var(--nw-fg3); }
.nw-recent-time { color: var(--nw-fg3); font-variant-numeric: tabular-nums; }

/* Sidebar card adapts to the width its host column gives it. */
@container (max-width: 250px) {
  .nw-sidebar__acct { max-width: 88px; }
  .nw-trend-stats { gap: 4px; }
  .nw-stat { padding: 6px 6px; }
  .nw-stat__value { font-size: 12px; }
  .nw-trend-note { gap: 4px; font-size: 10.5px; }
}

/* Narrow pages keep two columns; the odd last card spans both so it isn't an orphan. */
@container nw-page (inline-size < 440px) {
  .nw-kpis { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .nw-kpi { padding: 11px 12px; }
  .nw-kpi__value { font-size: 18px; }
  .nw-kpi:last-child:nth-child(odd) { grid-column: 1 / -1; }
  .nw-seg { flex-wrap: wrap; }
  .nw-seg__item { flex: 1 1 auto; padding: 0 8px; }
}

@media (max-width: 760px) {
  .nw-grid-2, .nw-grid-3, .nw-advanced__grid { grid-template-columns: minmax(0, 1fr); }
  .nw-add-form__row { grid-template-columns: minmax(0, 1fr); align-items: stretch; }
  .nw-radio-cards { grid-template-columns: minmax(0, 1fr); }
  .nw-theme-cards { grid-template-columns: minmax(0, 1fr); }
  .nw-view-card .nw-theme-card__hint { min-height: 0; }
  .nw-models__split { grid-template-columns: minmax(0, 1fr); }
  .nw-models__list { max-height: 280px; }
  .nw-price-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .nw-page__inner { padding: 18px 14px 32px; }
}
@media (prefers-reduced-motion: reduce) {
  .nw-root *, .nw-root *::before, .nw-root *::after { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; }
}
`
