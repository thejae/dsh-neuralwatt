#!/usr/bin/env node
/**
 * Builds scripts/screenshots/render.tsx, renders the preview pages with
 * fictional sample data and captures each #shot element with headless
 * Chromium (Playwright Core) into assets/readme/*.png.
 *
 * Usage: npm run screenshots
 * Requires a local Chrome/Edge installation. Set SCREENSHOT_BROWSER to an
 * explicit executable path when the default locations do not match.
 */
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
process.chdir(root)
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const buildDir = join(root, 'scripts', 'screenshots', '.build')
const htmlDir = join(buildDir, 'html')
await rm(buildDir, { recursive: true, force: true })
await mkdir(htmlDir, { recursive: true })

const bundle = join(buildDir, 'render.mjs')
await build({
  entryPoints: ['scripts/screenshots/render.tsx'],
  outfile: bundle,
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  jsx: 'automatic',
  logLevel: 'silent',
  define: { __NW_VERSION__: JSON.stringify(pkg.version) },
})

const mod = await import(pathToFileURL(bundle).href + `?t=${Date.now()}`)
const shots = await mod.renderScreenshots(htmlDir)

const candidates = [
  process.env.SCREENSHOT_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean)
const executablePath = candidates.find(path => existsSync(path))
if (!executablePath) {
  console.error('No Chrome/Edge executable found. Set SCREENSHOT_BROWSER to a Chromium-based browser path.')
  process.exit(1)
}

const outDir = join(root, 'assets', 'readme')
await mkdir(outDir, { recursive: true })

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--no-sandbox', '--force-color-profile=srgb', '--hide-scrollbars', '--font-render-hinting=none'],
})

try {
  for (const shot of shots) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1400 }, deviceScaleFactor: 2, colorScheme: 'dark', locale: 'en-US', timezoneId: 'Asia/Hong_Kong',
    })
    const page = await context.newPage()
    await page.goto(pathToFileURL(join(htmlDir, shot.name + '.html')).href, { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)
    const target = page.locator('#shot')
    const out = join(outDir, shot.name + '.png')
    await target.screenshot({ path: out, type: 'png' })
    const box = await target.boundingBox()
    console.log(`${shot.name}.png  ${box ? Math.round(box.width) + 'x' + Math.round(box.height) : '?'} css px`)
    await context.close()
  }
} finally {
  await browser.close()
  await rm(buildDir, { recursive: true, force: true }).catch(() => {})
}
