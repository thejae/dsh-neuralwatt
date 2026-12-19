import { build } from 'esbuild'
import { access, mkdir, readFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
process.chdir(root)
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const out = 'lib'
await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })

const common = { bundle: true, minify: false, legalComments: 'none', logLevel: 'info' }

await build({
  ...common,
  entryPoints: { index: 'src/index.ts' },
  outdir: out,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  sourcemap: false,
  external: ['@deepseek-ai/*', 'undici'],
  banner: { js: `// ${pkg.name} ${pkg.version} — Host bundle` },
})

let hasClient = true
try { await access(join(root, 'src/client/index.tsx')) } catch { hasClient = false }

if (hasClient) {
  const clientExternals = ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client']
  await build({
    ...common,
    minify: true,
    entryPoints: { client: 'src/client/index.tsx' },
    outfile: join(out, 'client.js'),
    format: 'cjs',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    external: clientExternals,
    define: { 'process.env.NODE_ENV': '"production"', __NW_VERSION__: JSON.stringify(pkg.version) },
    metafile: true,
    banner: {
      js: `window.__ModuleLoader__.load({ id: ${JSON.stringify(pkg.name)}, factory: (require) => { var module = { exports: {} }; var exports = module.exports;`,
    },
    footer: { js: 'return module.exports; } });' },
  }).then(result => {
    for (const item of Object.values(result.metafile.outputs)) {
      for (const imp of item.imports) {
        if (imp.external && !clientExternals.includes(imp.path)) {
          throw new Error(`Unsupported client external: ${imp.path}`)
        }
      }
    }
  })
}

console.log(`Built ${pkg.name} ${pkg.version}${hasClient ? ' (host + client)' : ' (host only)'}`)
