import { readFile, stat, readdir } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
process.chdir(root)
const problems = []
const fail = (message) => problems.push(message)
const exists = async (path) => { try { await stat(path); return true } catch { return false } }

const pkg = JSON.parse(await readFile('package.json', 'utf8'))
if (pkg.name !== 'dsh-neuralwatt') fail('package name changed')
if (!/^\d+\.\d+\.\d+/.test(pkg.version)) fail('package version is not semver')
if (!pkg.dsh?.bundle?.patch) fail('dsh.bundle.patch is missing')
if (!pkg.dsh?.client) fail('dsh.client is missing')

// Every export target (and the icon) must exist in the built checkout.
for (const [key, target] of Object.entries(pkg.exports ?? {})) {
  const paths = typeof target === 'string' ? [target] : Object.values(target)
  for (const value of paths) {
    if (value.includes('*')) continue
    if (!(await exists(value))) fail(`export ${key} points at missing file ${value}`)
  }
}
if (pkg.icon && !(await exists(pkg.icon))) fail(`icon ${pkg.icon} is missing`)

// Built artifacts.
for (const artifact of ['lib/index.js', 'lib/client.js']) {
  if (!(await exists(artifact))) fail(`${artifact} is missing — run npm run build`)
}
const client = await readFile('lib/client.js', 'utf8')
if (!client.startsWith('window.__ModuleLoader__.load({ id: "dsh-neuralwatt", factory: (require) => {')) fail('client bundle has the wrong ModuleLoader wrapper')
const allowed = new Set(['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'])
for (const match of client.matchAll(/require\("([^"]+)"\)/g)) {
  if (!allowed.has(match[1])) fail(`client bundle requires unsupported browser external "${match[1]}"`)
}
try { new Function(client) } catch (error) { fail(`client bundle is not valid JavaScript: ${error.message}`) }

// Locale metadata and detail document.
for (const locale of ['en', 'zh']) {
  const file = `locale/${locale}.json`
  const data = JSON.parse(await readFile(file, 'utf8'))
  for (const field of ['title', 'description']) {
    if (typeof data.meta?.[field] !== 'string' || data.meta[field].length === 0) fail(`${file}: meta.${field} is missing`)
  }
  if (data.meta?.detail) {
    if (!(await exists(data.meta.detail))) fail(`${file}: meta.detail ${data.meta.detail} is missing`)
    else if ((await stat(data.meta.detail)).size > 1024 * 1024) fail(`${file}: meta.detail exceeds 1 MiB`)
  }
}

// Icon sanity.
if (pkg.icon) {
  const icon = await readFile(pkg.icon, 'utf8')
  if (!icon.trimStart().startsWith('<svg') || !icon.includes('</svg>')) fail('icon is not an SVG document')
  if ((await stat(pkg.icon)).size > 256 * 1024) fail('icon exceeds 256 KiB')
}

// Patch row.
const patch = await readFile('cordis.patch.yml', 'utf8')
if (!/id:\s*neuralwatt/.test(patch) || !/name:\s*dsh-neuralwatt/.test(patch)) fail('cordis.patch.yml does not insert the neuralwatt row')

// Cordis throws when a plugin reads a service outside its inject list. The
// client entry reads `scope.theme`; it must therefore inject `theme`.
const clientEntry = await readFile('src/client/index.tsx', 'utf8')
const injectList = clientEntry.match(/export const inject\s*=\s*\[([^\]]*)\]/)?.[1] ?? ''
if (/\bscope\.theme\b/.test(clientEntry)) {
  for (const service of ['slots', 'locale', 'theme']) {
    if (!new RegExp(`['"]${service}['"]`).test(injectList)) fail(`src/client/index.tsx reads scope.${service} but does not inject "${service}"`)
  }
}
if (/\bscope\.layout\b/.test(clientEntry) && !/inject\(\[['"]layout['"]\]/.test(clientEntry)) fail('src/client/index.tsx reads layout without ctx.inject')

// Guard UTF-8 copy against accidental double-encoding by editors or shells.
for (const file of [
  'README.md', 'CHANGELOG.md', 'docs/DETAIL.md', 'docs/configuration.md', 'docs/architecture.md',
  'docs/troubleshooting.md', 'docs/development.md', 'docs/screenshots.md', 'src/client/i18n.ts',
  'locale/en.json', 'locale/zh.json',
]) {
  const text = await readFile(file, 'utf8')
  if (/â€|â†|â”|Â·|\uFFFD/.test(text)) fail(`${file}: contains mojibake or replacement characters`)
}

// Client source must not import Harness client packages at runtime.
const walk = async (directory) => {
  const entries = await readdir(directory, { withFileTypes: true })
  return (await Promise.all(entries.map(entry => entry.isDirectory() ? walk(join(directory, entry.name)) : [join(directory, entry.name)]))).flat()
}
for (const file of await walk('src/client')) {
  if (!/\.(ts|tsx)$/.test(file)) continue
  const source = await readFile(file, 'utf8')
  for (const match of source.matchAll(/^import\s+(?!type\b)[^'"]*from\s+['"](@deepseek-ai\/[^'"]+)['"]/gm)) {
    fail(`${file}: runtime import of Harness package ${match[1]} in the client bundle`)
  }
  if (/dsh-client-ui-primitives/.test(source) && /^import\s+(?!type\b)/m.test(source)) fail(`${file}: imports DSH primitives`)
}

// Source must never contain a literal API key.
for (const file of await walk('src')) {
  if (!/\.(ts|tsx)$/.test(file)) continue
  const source = await readFile(file, 'utf8')
  if (/sk-[A-Za-z0-9]{20,}/.test(source)) fail(`${file}: looks like it contains a real API key`)
}

if (problems.length > 0) {
  console.error(`Manifest check failed (${problems.length}):`)
  for (const problem of problems) console.error(' - ' + problem)
  process.exit(1)
}
console.log(`Manifest check passed: ${relative(root, 'lib/index.js')}, ${relative(root, 'lib/client.js')}, locales, icon, patch row`)
