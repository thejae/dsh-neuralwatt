# Development

## Toolchain

- Node.js `>=22.19.0` (CI uses Node 24), npm
- DSH `0.3.0-rc.4` for held type packages and local verification
- Optional for screenshots: a locally installed Chrome or Edge
  (`playwright-core` drives it; no browser is downloaded)

```sh
npm install
npm run build       # bundles lib/index.js (Host) and lib/client.js (Client) with esbuild
npm run typecheck   # tsc --noEmit
npm test            # vitest: 51 tests
npm run check       # manifest, exports, locale metadata, icon, bundle and UTF-8 hygiene
npm run verify      # build + typecheck + tests + check
npm run screenshots # regenerate assets/readme/*.png with fictional sample data
```

`lib/` is generated and gitignored; run `npm run build` before installing from
a checkout. The screenshot generator is a dev tool and is not part of
`npm run verify`.

## Tests

| File | Covers |
| --- | --- |
| `tests/shared.spec.ts` | Quota and catalogue normalisation, visibility reconciliation, cost estimation, analytics buckets, settings validation (including `theme`), bulk model visibility helper, formatters |
| `tests/chat.spec.ts` | OpenAI Chat Completions payload conversion, image handling, SSE parsing, stream decoder (reasoning, text, tool calls, usage, energy), non-streaming fallback |
| `tests/adapter.spec.ts` | Live SSE streaming into DSH chunks, usage recording, account failover on 429, error mapping (401/402/400), empty response handling, WebSocket→SSE fallback, model listing/resolution, retry policies |
| `tests/accounts.spec.ts` | Account add with key verification against `/v1/quota`, credential storage, headroom ranking, session pins/affinity, enable/remove cleanup, quota errors |
| `tests/migrate.spec.ts` | Legacy `llm-pi-ai` Neuralwatt provider migration plan (credential reference, custom gateway, existing pool) |
| `tests/client-render.spec.tsx` | Server-render smoke pass for every UI surface and state: settings tabs and theme cards, sidebar footer/Credits button/separator, quota popover single vs multiple accounts, composer pill visibility, empty states |

## README screenshots

```sh
npm run screenshots
```

- `scripts/screenshots/render.tsx` builds a fictional `AppState` (three
  accounts, sample quota figures, demo key hints, nine models and a seeded
  30-day usage history) and server-renders the real components into standalone
  HTML pages. No user profile, credential or API is read.
- `scripts/screenshots/capture.mjs` captures each `#shot` element with headless
  Chromium at 2x scale through `playwright-core`, writing PNGs to
  `assets/readme/` (excluded from the npm tarball).
- The browser is found at the standard Chrome/Edge locations; set
  `SCREENSHOT_BROWSER=/path/to/browser` to override.

Selected theme and usage-visibility radio cards remain enabled (they ignore
clicks when already selected) so they do not pick up the disabled opacity. The
components accept optional `initial*` props (`SettingsSection.initialTab`,
`SidebarCard.initialTab/initialTrend`, `PluginPage.initialRange/initialMetric/
initialReport`) for the renderer and embedded previews; slot registration never
passes them.

## Verification status (v0.2.8)

Verified on DSH `0.3.0-rc.4` (Windows, Desktop runtime via the bundled `dsh`
CLI in isolated scratch profiles):

- Bundle installs from the local directory and is composed by the loader.
- Host plugin registers the `neuralwatt` route, fetches the live catalogue
  (24 chat models at the time of testing), normalises pricing/limits/reasoning
  and writes reconciled model visibility back to the profile through the config
  editor.
- Authenticated JSON API: state, analytics, settings save (including
  validation rejection), model enable/disable, bulk model enable/disable and
  account key verification against the live Neuralwatt `/v1/quota` endpoint
  were exercised.
- `theme: "harness"` was saved and read back from state on a scratch profile.
- The client bundle is served by the Host and appears in the web boot graph
  with all inject modules present. Live slot inspection confirmed the settings
  section and sidebar card registrations are active; the composer pill and
  other surfaces are covered by component render tests.
- Migration was exercised in a scratch profile declaring a legacy `llm-pi-ai`
  Neuralwatt provider: the patch was rewritten to `providers: {}`, a
  `migrated-...` account referencing the old `apiKeyEnv` was added, the
  migration note appeared in state and `routeError` stayed empty.

Not verified in the environment used for development:

- Full interactive visual review of every tab and dashboard state in a running
  browser. README screenshots are rendered from the real components with
  sample data (see above), not captured from a live DSH window.
- A live chat completion with a real API key and real quota snapshots: the
  build shell had no `NEURALWATT_API_KEY`, so streaming, failover and quota
  parsing are tested against deterministic fixtures modelled on the documented
  API responses.
- Live WebSocket streaming: Neuralwatt Cloud documents HTTP SSE only; the
  fallback path is covered by tests.

## Conventions

- **Changelog:** every user-visible change gets an entry under
  `## [Unreleased]` in [CHANGELOG.md](../CHANGELOG.md); version bumps follow
  Semantic Versioning.
- **Version:** `npm version patch|minor --no-git-tag-version` updates
  `package.json`, the lockfile and the version baked into the client bundle
  (`__NW_VERSION__`). Then update `docs/architecture.md` or verification notes
  if relevant and the README badge.
- **Persistence:** plugin configuration is written only through the DSH config
  editor; API keys only through `ctx.credentials`. Never read or rewrite
  `cordis.patch.yml` from plugin code.
- **Encoding:** all docs and locale files are UTF-8; `npm run check` rejects
  mojibake sequences and replacement characters.
