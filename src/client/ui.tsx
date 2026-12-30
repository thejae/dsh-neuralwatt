import {
  useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore,
  type CSSProperties, type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { clampPercent, cx, formatPercent, formatReset } from '../shared/format.ts'
import type { ThemeMode, UsageTone } from '../shared/types.ts'
import type { NeuralwattClient, Scheme } from './client.ts'
import { IconChevronRight } from './icons.tsx'

export function useClient(client: NeuralwattClient) {
  const snapshot = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot)
  useEffect(() => { client.ensureLoaded() }, [client])
  return snapshot
}

export function useScheme(client: NeuralwattClient): Scheme {
  const source = client.scheme
  return useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot)
}

export interface DirectorySelection { provider?: string; model?: string }
export interface DirectoryStore {
  subscribe(listener: () => void): () => void
  getSnapshot(): { current?: DirectorySelection | null; pending?: DirectorySelection | null; status?: string } | null
}

export function useDirectorySelection(store: DirectoryStore | undefined): { current?: DirectorySelection | null; pending?: DirectorySelection | null; status?: string } | null {
  const subscribe = useCallback((listener: () => void) => store?.subscribe(listener) ?? (() => {}), [store])
  const getSnapshot = useCallback(() => store?.getSnapshot() ?? null, [store])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

export function Toggle(props: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  disabled?: boolean
  title?: string
}) {
  return (
    <button
      type="button" role="switch" aria-checked={props.checked} aria-label={props.label} title={props.title ?? props.label}
      className="nw-switch" disabled={props.disabled}
      onClick={(event) => { event.stopPropagation(); props.onChange(!props.checked) }}
      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation() } }}
    />
  )
}

export function LevelBar(props: { value: number | null; tone?: UsageTone; large?: boolean; label?: string }) {
  const percent = props.value === null ? 0 : clampPercent(props.value)
  return (
    <div
      className={cx('nw-bar', props.large && 'nw-bar--lg')} role="progressbar" aria-label={props.label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={props.value === null ? undefined : Math.round(props.value)}
      style={{ height: props.large ? 8 : undefined }}
    >
      <span className="nw-bar__fill" data-tone={props.tone ?? 'normal'} style={{ width: `${percent}%` }} />
    </div>
  )
}

export function Spinner() {
  return <span className="nw-spinner" aria-hidden="true" />
}

export function Alert(props: { tone: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode }) {
  return <div className={`nw-alert nw-alert--${props.tone}`} role={props.tone === 'error' ? 'alert' : undefined}>{props.children}</div>
}

export function Segmented<T extends string>(props: {
  options: ReadonlyArray<{ value: T; label: string; title?: string }>
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  disabled?: boolean
  className?: string
}) {
  return (
    <div className={cx('nw-seg', props.className)} role="group" aria-label={props.ariaLabel}>
      {props.options.map(option => (
        <button
          key={option.value} type="button" className="nw-seg__item" aria-pressed={props.value === option.value}
          title={option.title} disabled={props.disabled}
          onClick={() => { if (option.value !== props.value) props.onChange(option.value) }}
        >{option.label}</button>
      ))}
    </div>
  )
}

export function TabBar<T extends string>(props: {
  tabs: ReadonlyArray<{ id: T; label: string; icon?: ReactNode }>
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  idPrefix?: string
  disabled?: boolean
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const move = (index: number, delta: number) => {
    const next = (index + delta + props.tabs.length) % props.tabs.length
    const tab = props.tabs[next]!
    props.onChange(tab.id)
    refs.current[next]?.focus()
  }
  return (
    <div className="nw-tabs" role="tablist" aria-label={props.ariaLabel}>
      {props.tabs.map((tab, index) => {
        const selected = tab.id === props.value
        return (
          <button
            key={tab.id} ref={element => { refs.current[index] = element }} type="button" role="tab"
            id={props.idPrefix ? `${props.idPrefix}-tab-${tab.id}` : undefined}
            aria-selected={selected}
            aria-controls={props.idPrefix ? `${props.idPrefix}-panel-${tab.id}` : undefined}
            tabIndex={selected ? 0 : -1} className="nw-tab" disabled={props.disabled}
            onClick={() => props.onChange(tab.id)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') { event.preventDefault(); move(index, 1) }
              else if (event.key === 'ArrowLeft') { event.preventDefault(); move(index, -1) }
              else if (event.key === 'Home') { event.preventDefault(); move(index, -index) }
              else if (event.key === 'End') { event.preventDefault(); move(index, props.tabs.length - 1 - index) }
            }}
          >
            {tab.icon}{tab.label}
          </button>
        )
      })}
    </div>
  )
}

export interface PopoverPlacement {
  left: number
  top?: number
  bottom?: number
  maxHeight: number
}

/**
 * Fixed-position geometry for an anchored panel. Portaled panels cannot rely on
 * CSS anchoring, so this clamps the panel inside the viewport. The dashboard
 * toolbar sits near the top of the page and opens downward; the composer pill
 * and sidebar card open upward.
 */
export function popoverPosition(
  anchor: { top: number; bottom: number; right: number },
  viewport: { width: number; height: number },
  options: { placement?: 'top' | 'bottom'; width?: number } = {},
): PopoverPlacement {
  const margin = 8
  const gap = 8
  const width = Math.min(options.width ?? 340, viewport.width - margin * 2)
  const left = Math.max(margin, Math.min(anchor.right - width, viewport.width - width - margin))
  if (options.placement === 'bottom') {
    const minHeight = 120
    const top = Math.max(margin, Math.min(anchor.bottom + gap, viewport.height - margin - minHeight))
    const maxHeight = Math.max(minHeight, Math.min(640, viewport.height - top - margin))
    return { left, top, maxHeight }
  }
  const minHeight = 220
  const bottom = Math.max(margin, viewport.height - anchor.top + gap)
  const maxHeight = Math.max(minHeight, Math.min(640, viewport.height - bottom - margin))
  return { left, bottom, maxHeight }
}

/** Body-portaled anchored panel. Opens above the anchor by default and clamps to the viewport. */
export function Popover(props: {
  anchor: HTMLElement | null
  onClose: () => void
  label: string
  children: ReactNode
  width?: number
  /** Preferred side of the anchor. Defaults to `top` for the composer pill and sidebar card. */
  placement?: 'top' | 'bottom'
  /** The portal leaves the page's `.nw-root`, so it carries its own scheme/theme. */
  scheme?: Scheme
  theme?: ThemeMode
  /** Carry the optional barber-shop hatch into the portaled panel. */
  barberShopBars?: boolean
}) {
  const panelRef = useRef<HTMLDivElement | null>(null)
  const [position, setPosition] = useState<PopoverPlacement | null>(null)

  useLayoutEffect(() => {
    const update = () => {
      const anchor = props.anchor
      if (!anchor) return
      const rect = anchor.getBoundingClientRect()
      setPosition(popoverPosition(rect, { width: window.innerWidth, height: window.innerHeight }, {
        placement: props.placement, width: props.width,
      }))
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => { window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true) }
  }, [props.anchor, props.width, props.placement])

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    panelRef.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); props.onClose(); anchorFocus(previous) }
    }
    document.addEventListener('keydown', onKey, true)
    return () => { document.removeEventListener('keydown', onKey, true); anchorFocus(previous) }
  }, [props.onClose])

  if (typeof document === 'undefined') return null
  return createPortal(
    <div
      className="nw-root nw-pop-anchor" data-nw-scheme={props.scheme ?? 'light'} data-nw-theme={props.theme ?? 'neuralwatt'}
      data-nw-bars={props.barberShopBars ? 'hatched' : undefined}
      onMouseDown={(event) => { if (event.target === event.currentTarget) props.onClose() }}
    >
      <div
        ref={panelRef} className="nw-pop" role="dialog" aria-modal="false" aria-label={props.label} tabIndex={-1}
        style={position ? {
          left: position.left,
          ...(position.top !== undefined ? { top: position.top } : { bottom: position.bottom }),
          maxHeight: position.maxHeight,
          width: Math.min(props.width ?? 340, window.innerWidth - 16),
        } : { visibility: 'hidden' }}
      >{props.children}</div>
    </div>,
    document.body,
  )
}

function anchorFocus(previous: HTMLElement | null) {
  if (previous && document.contains(previous)) { try { previous.focus({ preventScroll: true }) } catch { /* detached */ } }
}

export function MetricRows(props: {
  metrics: ReadonlyArray<{ key: string; label: string; usedPercent: number | null; tone: UsageTone; detail: string; resetsAt?: string | null }>
  t: (key: string, params?: Record<string, string | number>) => string
  now: number
  /** When provided, the whole group of metric rows becomes one button. */
  onOpenDashboard?: () => void
}) {
  const clickable = props.onOpenDashboard !== undefined
  const rows = props.metrics.map(metric => (
    <div className="nw-quota-row" key={metric.key}>
      <div className="nw-quota-row__top">
        <span className="nw-quota-row__label">{metric.label}</span>
        <span className="nw-quota-row__right">
          {metric.resetsAt ? <span className="nw-faint nw-small">{formatReset(metric.resetsAt, props.now)}</span> : null}
          <span className="nw-quota-row__pct nw-num">{formatPercent(metric.usedPercent)}</span>
          {clickable ? <IconChevronRight size={13} className="nw-quota-row__chevron" /> : null}
        </span>
      </div>
      <LevelBar value={metric.usedPercent} tone={metric.tone} label={metric.label} />
      <div className="nw-quota-row__meta"><span>{metric.detail}</span></div>
    </div>
  ))
  if (!clickable) return <div className="nw-quota-group">{rows}</div>
  return (
    <button
      type="button" className="nw-quota-group nw-quota-group--clickable"
      aria-label={props.t('openDashboardAria')} title={props.t('openDashboardAria')}
      onClick={() => { props.onOpenDashboard?.() }}
    >{rows}</button>
  )
}

export function styleFor(scheme: Scheme): CSSProperties {
  return { colorScheme: scheme } as CSSProperties
}

export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])
  return now
}

export function useUid(prefix: string): string {
  const id = useId()
  return `${prefix}-${id.replace(/[^a-zA-Z0-9_-]/g, '')}`
}
