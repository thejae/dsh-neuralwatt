import type { UsageTone } from './types.ts'

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, value))
}

export function formatTokens(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0'
  if (value >= 1e12) return (value / 1e12).toFixed(2) + 'T'
  if (value >= 1e9) return (value / 1e9).toFixed(2) + 'B'
  if (value >= 1e6) return (value / 1e6).toFixed(1) + 'M'
  if (value >= 1e4) return (value / 1e3).toFixed(1) + 'K'
  if (value >= 1e3) return (value / 1e3).toFixed(2) + 'K'
  return Math.round(value).toLocaleString('en-US')
}

export function formatUsd(value: number, options: { compact?: boolean } = {}): string {
  if (!Number.isFinite(value)) return '$0.00'
  const abs = Math.abs(value)
  if (options.compact && abs >= 1000) return '$' + (abs / 1000).toFixed(1) + 'K'
  if (abs >= 1000) return '$' + value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
  if (abs >= 0.01 || abs === 0) return '$' + value.toFixed(2)
  return '$' + value.toFixed(4)
}

export function formatKwh(kwh: number, digits = 4): string {
  if (!Number.isFinite(kwh) || kwh <= 0) return '0 kWh'
  if (kwh >= 100) return kwh.toFixed(0) + ' kWh'
  if (kwh >= 1) return kwh.toFixed(2) + ' kWh'
  if (kwh >= 0.01) return kwh.toFixed(digits) + ' kWh'
  if (kwh >= 0.0001) return kwh.toFixed(digits) + ' kWh'
  return kwh.toExponential(1) + ' kWh'
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  if (value >= 100) return Math.round(value) + '%'
  if (value >= 10) return Math.round(value) + '%'
  return (Math.round(value * 10) / 10).toFixed(value % 1 === 0 ? 0 : 1) + '%'
}

/** Compact numeric throughput, without the unit; null/invalid becomes an em dash. */
export function formatTokPerSecNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const rate = Math.max(0, value)
  if (rate >= 1_000_000) return (rate / 1_000_000).toFixed(rate >= 10_000_000 ? 0 : 1) + 'M'
  if (rate >= 1000) return (rate / 1000).toFixed(rate >= 10_000 ? 0 : 1) + 'K'
  if (rate >= 100) return Math.round(rate).toLocaleString('en-US')
  return (Math.round(rate * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 })
}

/** Output-token throughput with its unit, e.g. "476 tok/s"; "—" when unavailable. */
export function formatTokPerSec(value: number | null | undefined): string {
  const text = formatTokPerSecNumber(value)
  return text === '—' ? text : `${text} tok/s`
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return '—'
  if (ms < 1000) return Math.round(ms) + ' ms'
  if (ms < 60_000) return (ms / 1000).toFixed(ms < 10_000 ? 1 : 0) + ' s'
  if (ms < 3_600_000) return Math.round(ms / 60_000) + ' min'
  return (ms / 3_600_000).toFixed(1) + ' h'
}

/** Compact latency for chart labels and axes, e.g. "0.7s", "12s", "2m"; null becomes an em dash. */
export function formatLatencyCompact(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—'
  const value = Math.max(0, ms)
  if (value >= 3_600_000) return (value / 3_600_000).toFixed(1).replace(/\.0$/, '') + 'h'
  if (value >= 60_000) return (value / 60_000).toFixed(1).replace(/\.0$/, '') + 'm'
  if (value >= 10_000) return Math.round(value / 1000) + 's'
  return (value / 1000).toFixed(1) + 's'
}

/** Relative time until an ISO reset timestamp, or null when unknown. */
export function formatReset(resetsAt: string | null | undefined, now = Date.now()): string | null {
  if (!resetsAt) return null
  const at = Date.parse(resetsAt)
  if (!Number.isFinite(at)) return null
  const ms = at - now
  if (ms <= 0) return 'resets soon'
  const minutes = Math.floor(ms / 60_000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60
  if (days > 0) return `resets in ${days}d${hours > 0 ? ' ' + hours + 'h' : ''}`
  if (hours > 0) return `resets in ${hours}h${mins > 0 ? ' ' + mins + 'm' : ''}`
  return `resets in ${Math.max(1, mins)}m`
}

export function formatClock(timestamp: number, locale = 'en'): string {
  try {
    return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : locale, { hour: 'numeric', minute: '2-digit' }).format(timestamp)
  } catch {
    return new Date(timestamp).toLocaleTimeString()
  }
}

export function localDayKey(timestamp: number | Date): string {
  const d = typeof timestamp === 'number' ? new Date(timestamp) : timestamp
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function shortDayLabel(timestamp: number, locale = 'en'): string {
  try {
    return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : locale, { month: 'short', day: 'numeric' }).format(timestamp)
  } catch {
    const d = new Date(timestamp)
    return `${d.getMonth() + 1}/${d.getDate()}`
  }
}

export const TONE_LABEL: Record<UsageTone, string> = {
  normal: 'Low usage',
  elevated: 'Elevated usage',
  high: 'Near limit',
  exhausted: 'Limit reached',
  unknown: 'No data',
}
