# Troubleshooting

## "Unknown or read-only setting: theme" (or another new setting)

The browser interface hot-reloads when the plugin's files change, but the Host
half only reloads when DSH restarts. If the updated interface saves a setting
the still-running older Host does not know, the Host rejects it with this
message.

**Quit DSH Desktop completely — including the tray icon, not just the window —
and open it again.** Closing the window can leave the Host process running.

Settings → Neuralwatt shows a warning banner with both versions whenever the
UI bundle and the running Host differ, for example:

> The Neuralwatt Host is running v0.2.0 while this interface is v0.2.9.

Once both versions match, **Appearance → Interface theme → DeepSeek Harness
native** saves normally.

## Legacy `neuralwatt` provider

Profiles created before this plugin may declare Neuralwatt through
`@deepseek-ai/dsh-llm-pi-ai` in `cordis.patch.yml`:

```yaml
- id: llm-pi-ai
  name: "@deepseek-ai/dsh-llm-pi-ai"
  config:
    providers:
      neuralwatt:
        apiKeyEnv: NEURALWATT_API_KEY
        api: openai-completions
        baseURL: https://api.neuralwatt.com/v1/
        models: [...]
```

On Host startup the plugin migrates this automatically:

- removes `neuralwatt` from the `llm-pi-ai` `providers` map;
- creates a pool account named **Main Account** referencing the same
  `apiKeyEnv` when your account pool is empty (the key stays in the credential
  store, never copied into config);
- keeps a custom `baseURL` if your gateway URL was still the default;
- registers the `neuralwatt` route itself and shows a migration note on the
  Overview tab.

If the migration has not run yet, **restart DSH completely**. If another plugin
(not `llm-pi-ai`) owns the `neuralwatt` route, Overview shows **Provider route
not registered** with the route error — remove that conflicting provider
manually. The Host log also records the reason.

Saved selections such as `provider: neuralwatt, model: deepseek-v4.1-flash`
keep working because the route name and model ids are unchanged. Legacy
per-model overrides are not copied; enable or hide models under **Models**.

To make Neuralwatt the default for new chats:

```yaml
- id: agent-default-model
  config:
    provider: neuralwatt
    model: deepseek-v4.1-flash
```

## The Neuralwatt settings page is read-only

`writable` is false when DSH does not expose its config editor for the plugin
row, or the plugin is running outside a normal profile composition. Changes
cannot be saved in that environment; the Host log explains which piece is
missing.

## Account and API-key errors

| Message | Meaning / fix |
| --- | --- |
| `Neuralwatt rejected this API key (HTTP 401)` | The key is wrong, revoked or copied with extra characters. Create a new key in the Neuralwatt portal and add it again. |
| `Could not reach Neuralwatt to verify the API key` | Network, DNS, TLS or proxy problem. Check the proxy field under Advanced; the gateway URL must be reachable from the Host. |
| `has no API key configured` | The credential reference could not be resolved. Add or replace the account's key, or check the environment variable named by the reference. |
| `no enabled account` | Enable at least one account in Overview, or add an account. |
| `Quota refresh failed` | The account's `/v1/quota` call failed (auth, rate limit or network) five times in a row. Transient failures stay hidden while the previous snapshot remains visible. Retries back off automatically, so a persistent problem can take a few minutes to surface. |
| `Provider route not registered` | Another plugin already owns the `neuralwatt` route. See [Legacy `neuralwatt` provider](#legacy-neuralwatt-provider). |

Keys are masked in the UI (`sk-…7Kq2`); the complete value never leaves the
Host.

## Quota or spend looks different from the Neuralwatt portal

- `/v1/quota` is cached by Neuralwatt for up to 30 seconds, so figures can lag.
- **Est. spend** in the dashboard is an estimate from listed token prices;
  **energy** is the measured `energy` block from each response. Your
  authoritative invoice is on the Neuralwatt dashboard.
- Daily free energy covers only the models listed in its `model_labels`; other
  requests draw on your period allowance, credits or key allowance instead.
- Usage analytics are local: they include requests routed through this plugin
  after installation, not earlier traffic from other clients.

## Transport or proxy problems

Neuralwatt Cloud serves chat completions over HTTP SSE, so the plugin streams
over HTTP SSE for every request. The **Transport** selector is hidden for now
until Neuralwatt supports WebSocket; a WebSocket choice saved by an older
version resolves to HTTP.

Proxy addresses must use `http://`, `https://` or `socks5://` and must not
contain a path or query. Leave the proxy empty for a direct connection.

## Where is my data?

- `$DSH_HOME/cache/dsh-neuralwatt/catalog.json` — cached model catalogue
- `$DSH_HOME/cache/dsh-neuralwatt/quota.json` — last successful quota snapshot
  per account (no credentials); shown dimmed in the sidebar until refreshed
- `$DSH_HOME/cache/dsh-neuralwatt/usage.json` — local usage ledger (last 20,000
  requests, no prompts or completions)
- DSH credential store — API keys (`DSH_NEURALWATT_ACCOUNT_<id>`)

Removing the plugin leaves these files in place; delete the cache folder if you
want to reset local usage history.

## Still stuck?

When opening an issue, include the DSH version, the plugin version (or the two
versions shown in the settings banner), the relevant Host log lines and the
exact error message. **Never paste API keys or full credential values.**
