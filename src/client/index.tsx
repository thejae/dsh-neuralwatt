import type { Context } from '@deepseek-ai/cordis'
import { PAGE_PANEL_ID, SETTINGS_SECTION_ID } from '../shared/types.ts'
import { en, zh, translate } from './i18n.ts'
import { PLUGIN_CSS } from './styles.ts'
import { NeuralwattClient, type Scheme } from './client.ts'
import { NeuralwattMark } from './icons.tsx'
import type { TranslateFn } from './helpers.ts'
import { SettingsSection } from './SettingsSection.tsx'
import { SidebarCard } from './SidebarCard.tsx'
import { ComposerUsage } from './ComposerUsage.tsx'
import { PluginPage } from './PluginPage.tsx'

const NS = 'settings.neuralwatt'

// `theme` must be injected explicitly: Cordis throws when a plugin reads a
// service that is not in its inject list, and every surface reads the scheme.
export const inject = ['slots', 'locale', 'theme']

function mountStyles(): () => void {
  if (typeof document === 'undefined' || document.head === null) return () => {}
  const id = 'dsh-neuralwatt/styles'
  let style = document.head.querySelector<HTMLStyleElement>(`style[data-plugin-css="${id}"]`)
  if (!style) {
    style = document.createElement('style')
    style.dataset.plugin = 'dsh-neuralwatt'
    style.dataset.pluginCss = id
    document.head.appendChild(style)
  }
  style.textContent = PLUGIN_CSS
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    try { style?.remove() } catch { /* already detached */ }
  }
}

/**
 * Browser entry: registers the settings page, sidebar usage card, composer
 * pill and full usage dashboard. All data comes from the Host JSON API via
 * the shared `NeuralwattClient` store.
 */
export function apply(ctx: Context): void {
  const scope = ctx as unknown as {
    slots: {
      inject(key: string, callback: () => () => void): () => void
      register(options: Record<string, unknown>, component: unknown): () => void
    }
    locale: {
      register(ns: string, dicts: Record<string, Record<string, string>>): () => void
      getLocale(): { active?: string }
      subscribe?(listener: () => void): () => void
    }
    theme?: { getTheme?: () => { active?: { colorScheme?: string } } }
    on(event: string, listener: (...args: unknown[]) => void): () => void
    inject(deps: string[], callback: (child: unknown) => void): void
    effect(callback: () => (() => void) | void, label?: string): void
  }

  scope.effect(() => mountStyles(), 'dsh-neuralwatt: styles')
  scope.effect(() => scope.locale.register(NS, { zh, en }), 'dsh-neuralwatt: locale')

  const activeLocale = (): string => String(scope.locale.getLocale()?.active || 'en').toLowerCase()
  const t: TranslateFn = (key, params) => translate((activeLocale().startsWith('zh') ? zh : en) as unknown as Record<string, string>, key, params)

  const scheme: { getSnapshot(): Scheme; subscribe(listener: () => void): () => void } = {
    getSnapshot: () => {
      try { return scope.theme?.getTheme?.()?.active?.colorScheme === 'dark' ? 'dark' : 'light' } catch { return 'light' }
    },
    subscribe: listener => {
      try { return scope.on('theme/change', listener) } catch { return () => {} }
    },
  }

  let layout: { selectPanel(id: string): unknown } | undefined
  ctx.inject(['layout'] as never, ((child: unknown) => {
    const childScope = child as { layout?: { selectPanel(id: string): unknown }; effect(callback: () => () => void): void }
    layout = childScope.layout
    childScope.effect(() => () => { layout = undefined })
  }) as never)

  const client = new NeuralwattClient(activeLocale, scheme, id => {
    try {
      if (!layout) return false
      layout.selectPanel(id)
      return true
    } catch { return false }
  })

  scope.effect(() => client.start(), 'dsh-neuralwatt: polling')
  scope.effect(() => {
    const stop = scope.locale.subscribe?.(() => client.notify())
    return () => { stop?.() }
  }, 'dsh-neuralwatt: locale refresh')

  // Settings page (Settings → Neuralwatt)
  scope.slots.inject('settings.section', () => scope.slots.register({
    name: 'settings.section', id: SETTINGS_SECTION_ID, order: 30, label: () => t('nav'), locale: NS,
    inject: () => ({ client, t }),
  }, SettingsSection))
  scope.slots.inject('settings.section.icon', () => scope.slots.register({
    name: 'settings.section.icon', id: SETTINGS_SECTION_ID,
  }, function NeuralwattSettingsIcon({ size }: { size?: number }) {
    return <NeuralwattMark size={size ?? 16} />
  }))

  // Sidebar usage card above Settings
  scope.slots.inject('sidebar.footer.action', () => scope.slots.register({
    name: 'sidebar.footer.action', id: 'neuralwatt-sidebar-card', order: 1000, locale: NS,
    inject: () => ({ client, t }),
  }, SidebarCard))

  // Composer usage pill, only when the session model directory is available
  ctx.inject(['modelDirectories'] as never, ((child: unknown) => {
    const childScope = child as {
      slots: typeof scope.slots
      modelDirectories: { directoryFor(sessionId: string): { store: unknown } }
      effect(callback: () => () => void): void
    }
    childScope.slots.inject('conversation.input.right', () => childScope.slots.register({
      name: 'conversation.input.right', id: 'neuralwatt-usage', order: 1000, locale: NS,
      inject: (sessionId: unknown) => ({
        client, t, sessionId: String(sessionId),
        directory: childScope.modelDirectories.directoryFor(String(sessionId)).store,
      }),
    }, ComposerUsage))
  }) as never)

  // Full usage dashboard page, reachable from the sidebar panel list and cards
  scope.slots.inject('main', () => scope.slots.register({
    name: 'main', key: PAGE_PANEL_ID, locale: NS, inject: () => ({ client, t }),
  }, PluginPage))
  scope.slots.inject('sidebar.panellist', () => scope.slots.register({
    name: 'sidebar.panellist', id: PAGE_PANEL_ID, order: 20, label: () => t('nav'), locale: NS,
  }, function NeuralwattPanelIcon({ size, className }: { size?: number; className?: string }) {
    return <NeuralwattMark size={size ?? 16} className={className} />
  }))
}

export { PAGE_PANEL_ID, SETTINGS_SECTION_ID }
