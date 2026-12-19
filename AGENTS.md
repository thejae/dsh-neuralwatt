# Agent guide

## Project

`dsh-neuralwatt` is a DeepSeek Harness plugin published to npm as
[`dsh-neuralwatt`](https://www.npmjs.com/package/dsh-neuralwatt). `src/` is the
source of truth; `lib/index.js` and `lib/client.js` are tracked build outputs.
Run `npm run build` after changing source, and do not hand-edit the bundles.

Run `npm run verify` before handing off a code change. See
[the development guide](docs/development.md) for setup, conventions and the
full release checklist.

## Releases and update channels

Every release must update **all** of these channels from the same tagged commit:

| Channel | What to do |
| --- | --- |
| GitHub | Push the release commit and annotated tag `v<version>`, then publish a GitHub Release for that tag using the version's [changelog](CHANGELOG.md) entry as its notes. |
| npm | Publish `dsh-neuralwatt@<version>` publicly with `npm publish`. `prepublishOnly` runs `npm run verify` before upload. For a stable release, confirm npm's `latest` dist-tag points to the new version. |

- Follow [Releasing to npm](docs/development.md#releasing-to-npm) for the
  version bump, changelog, rebuild, verification and tagging steps.
- A release is not complete until both the GitHub Release and the npm package
  are live. Never finish after tagging or creating the GitHub Release alone:
  **npm is a required release channel**.
- Keep `package.json`, the lockfile, the changelog heading, the README version
  badge, the Git tag and the published npm version in sync.
- Never publish over an existing npm version; bump it semantically. npm
  authentication can require a browser passkey or OTP. Never commit tokens,
  OTPs or authentication URLs.
