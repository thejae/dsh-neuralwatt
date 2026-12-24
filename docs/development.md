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
npm test            # vitest: 93 tests
npm run check       # manifest, exports, locale metadata, icon, bundle and UTF-8 hygiene
npm run verify      # build + typecheck + tests + check
npm run screenshots # regenerate assets/readme/*.png with fictional sample data
```

`lib/` is generated from `src/` by esbuild and committed so GitHub source
installs are self-contained. Run `npm run build` after changing source; both
bundle files are included in the npm tarball. The screenshot generator is a
dev tool and is not part of `npm run verify`.

## Tests

| File | Covers |
| --- | --- |
| `tests/shared.spec.ts` | Quota and catalogue normalisation, visibility reconciliation, cost estimation, analytics buckets, settings validation (including `theme` and `barberShopBars`), bulk model visibility helper, formatters |
| `tests/chat.spec.ts` | OpenAI Chat Completions payload conversion, image handling, SSE parsing, stream decoder (reasoning, text, tool calls, usage, energy), non-streaming fallback |
| `tests/adapter.spec.ts` | Live SSE streaming into DSH chunks, usage recording, account failover on 429, error mapping (401/402/400), empty response handling, WebSocket→SSE fallback, model listing/resolution, retry policies |
| `tests/accounts.spec.ts` | Account add with key verification against `/v1/quota`, credential storage, headroom ranking, session pins/affinity, enable/remove cleanup, quota error suppression after five consecutive failures, request pacing and retry backoff |
| `tests/client-polling.spec.ts` | Client quota warm-up polling while cached snapshots await a live refresh, retry limit, timer cleanup |
| `tests/energy-reconcile.spec.ts` | Background recovery of missing streamed energy from the per-request usage API, unit conversion and ledger persistence |
| `tests/migrate.spec.ts` | Legacy `llm-pi-ai` Neuralwatt provider migration plan (credential reference, custom gateway, existing pool) |
| `tests/client-render.spec.tsx` | Server-render smoke pass for every UI surface and state: settings tabs, theme cards and barber-shop bar style picker, sidebar footer/Credits button/separator, quota popover single vs multiple accounts, composer pill visibility, empty states |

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

## Releasing to npm

Releases are published from the tag by
[`.github/workflows/publish.yml`](../.github/workflows/publish.yml) using npm
Trusted Publishing (OIDC), so no npm token or OTP is needed.

1. Move the `[Unreleased]` entries in [CHANGELOG.md](../CHANGELOG.md) under the
   new version and date, then update the version badge in the README.
2. Bump the package and lockfile with
   `npm version patch|minor|major --no-git-tag-version`, then run
   `npm run build` so the committed bundles carry the new version.
3. Run `npm run verify`, then inspect the package with `npm pack --dry-run`.
4. Commit the release and create an annotated tag `v<version>`.
5. Push the release commit and the tag:

   ```sh
   git push origin main
   git push origin v<version>
   ```

   The `Publish` workflow verifies the tagged commit, publishes
   `dsh-neuralwatt@<version>` to npm with provenance, and creates the GitHub
   Release from that version's changelog entry.
6. Confirm both channels are live: the GitHub Release and the npm version, and
   that npm's `latest` dist-tag points at it.

### One-time npm setup

On npmjs.com, open the package's **Settings → Trusted publishing** and add a
GitHub Actions trusted publisher with:

- Organization or user: `thejae`
- Repository: `dsh-neuralwatt`
- Workflow filename: `publish.yml` (exactly, including `.yml`)
- Allowed actions: enable **Allow npm publish** (staged publishes are always
  allowed, but approving a staged publish requires a maintainer's 2FA and
  cannot be automated)

The trusted publisher must complete its first successful publish within two
days of creation or it expires. After the first automated release succeeds,
set **Publishing access** to "Require two-factor authentication and disallow
tokens" and revoke any unused automation tokens.

## Verification status (v0.2.9)

Verified on DSH `0.3.0-rc.4` (Windows, Desktop runtime via the bundled `dsh`
CLI in isolated scratch profiles):

- Bundle installs from the local directory and is composed by the loader.
- The packed npm tarball contains both built entries, the manifest, locales,
  icon, docs and license; it installs as `dsh-neuralwatt@0.2.9` into an
  isolated scratch profile and is composed by the loader. `npm run verify`
  passes with 51 tests.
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
- Live WebSocket streaming: Neuralwatt Cloud documents HTTP SSE only and the
  Transport selector is hidden for now; the fallback path is covered by tests.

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
