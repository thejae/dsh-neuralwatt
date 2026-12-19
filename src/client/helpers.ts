import type { AccountView, AppState } from '../shared/types.ts'
import type { DirectorySelection } from './ui.tsx'

export type TranslateFn = (key: string, params?: Record<string, string | number>) => string

export function enabledAccounts(accounts: readonly AccountView[]): AccountView[] {
  return accounts.filter(account => account.enabled)
}

/** Best enabled account by remaining headroom; unknown quota ranks in the middle. */
export function pickBestAccount(accounts: readonly AccountView[]): AccountView | undefined {
  return [...accounts].sort((a, b) => {
    const sa = a.quotaSummary
    const sb = b.quotaSummary
    const available = (sa?.available === false ? 0 : 1) - (sb?.available === false ? 0 : 1)
    if (available !== 0) return -available
    const headroom = (sb?.headroom ?? 0.5) - (sa?.headroom ?? 0.5)
    if (Math.abs(headroom) > 1e-9) return headroom
    return (a.lastUsedAt ?? 0) - (b.lastUsedAt ?? 0)
  })[0]
}

export function resolveSessionAccount(state: AppState, sessionId: string): { account: AccountView | undefined; pinned: boolean } {
  const enabled = enabledAccounts(state.accounts)
  const route = state.sessionRoutes[sessionId]
  const routed = route?.accountId ? enabled.find(account => account.id === route.accountId) : undefined
  return { account: routed ?? pickBestAccount(enabled), pinned: route?.pinned === true && routed !== undefined }
}

export function selectedProviderId(selection: DirectorySelection | null | undefined): string | undefined {
  return selection?.provider
}

/** The composer popover only offers per-chat switching when more than one account is saved. */
export function shouldShowAccountSwitcher(accounts: readonly AccountView[]): boolean {
  return accounts.length > 1
}

export const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function formatAxisLabel(date: string): string {
  const [, m, d] = date.split('-')
  const month = SHORT_MONTHS[Number(m) - 1] ?? m
  return `${month} ${Number(d)}`
}

export function formatDateTime(timestamp: number): string {
  const d = new Date(timestamp)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}, ${hh}:${mm}`
}

export function formatTime(timestamp: number): string {
  const d = new Date(timestamp)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function tierLabel(tier: string | undefined, t: TranslateFn): string {
  switch (tier) {
    case 'flex': return t('tierFlex')
    case 'speed': return t('tierSpeed')
    default: return t('tierStandard')
  }
}
