import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  awaitingQuotaRefresh, NeuralwattClient, QUOTA_WARMUP_POLL_LIMIT, QUOTA_WARMUP_POLL_MS,
} from '../src/client/client.ts'
import { summarizeQuota } from '../src/shared/quota.ts'
import type { AccountView, AppState } from '../src/shared/types.ts'
import { sampleQuota } from './support/fixtures.ts'

function account(patch: Partial<AccountView> = {}): AccountView {
  return {
    id: 'acc1', name: 'Main', ref: 'DSH_NEURALWATT_ACCOUNT_ACC1', enabled: true, configured: true,
    quota: sampleQuota, quotaSummary: summarizeQuota(sampleQuota), quotaStale: false, ...patch,
  }
}

function stateWith(...accounts: AccountView[]): AppState {
  return { accounts } as unknown as AppState
}

function okResponse(state: AppState): Response {
  return new Response(JSON.stringify({ ok: true, value: state }), { status: 200, headers: { 'content-type': 'application/json' } })
}

function makeClient(): NeuralwattClient {
  return new NeuralwattClient(() => 'en', { getSnapshot: () => 'dark', subscribe: () => () => {} }, () => true)
}

describe('client quota warm-up polling', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('flags only enabled, configured accounts that lack a live quota snapshot', () => {
    expect(awaitingQuotaRefresh(null)).toBe(false)
    expect(awaitingQuotaRefresh(stateWith(account()))).toBe(false)
    expect(awaitingQuotaRefresh(stateWith(account({ quotaStale: true })))).toBe(true)
    expect(awaitingQuotaRefresh(stateWith(account({ quota: null, quotaSummary: null })))).toBe(true)
    expect(awaitingQuotaRefresh(stateWith(account({ quotaStale: true, enabled: false })))).toBe(false)
    expect(awaitingQuotaRefresh(stateWith(account({ quotaStale: true, configured: false })))).toBe(false)
    // One account still awaiting is enough; fresh accounts do not mask it.
    expect(awaitingQuotaRefresh(stateWith(account(), account({ id: 'acc2', quotaStale: true })))).toBe(true)
  })

  it('polls quickly while cached quota is stale and stops once fresh data arrives', async () => {
    vi.useFakeTimers()
    let state = stateWith(account({ quotaStale: true }))
    const fetchMock = vi.fn(async () => okResponse(state))
    vi.stubGlobal('fetch', fetchMock)
    const client = makeClient()

    await client.refresh()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(awaitingQuotaRefresh(client.getSnapshot().state)).toBe(true)

    await vi.advanceTimersByTimeAsync(QUOTA_WARMUP_POLL_MS - 1)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // The first follow-up lands while the server is still reporting cached data.
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    state = stateWith(account({ quotaStale: false }))
    await vi.advanceTimersByTimeAsync(QUOTA_WARMUP_POLL_MS)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(client.getSnapshot().state!.accounts[0]!.quotaStale).toBe(false)
    expect(awaitingQuotaRefresh(client.getSnapshot().state)).toBe(false)

    // Fresh data ends the fast cadence; only the regular timer would poll now.
    await vi.advanceTimersByTimeAsync(QUOTA_WARMUP_POLL_MS * 5)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    client.dispose()
  })

  it('also polls quickly when there is no cached quota yet', async () => {
    vi.useFakeTimers()
    let state = stateWith(account({ quota: null, quotaSummary: null, quotaStale: false }))
    const fetchMock = vi.fn(async () => okResponse(state))
    vi.stubGlobal('fetch', fetchMock)
    const client = makeClient()

    await client.refresh()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(awaitingQuotaRefresh(client.getSnapshot().state)).toBe(true)

    await vi.advanceTimersByTimeAsync(QUOTA_WARMUP_POLL_MS)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    state = stateWith(account())
    await vi.advanceTimersByTimeAsync(QUOTA_WARMUP_POLL_MS)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(awaitingQuotaRefresh(client.getSnapshot().state)).toBe(false)
    await vi.advanceTimersByTimeAsync(QUOTA_WARMUP_POLL_MS * 3)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    client.dispose()
  })

  it('keeps following up after failed warm-up refreshes and stops at the limit', async () => {
    vi.useFakeTimers()
    const stale = stateWith(account({ quotaStale: true }))
    let calls = 0
    const fetchMock = vi.fn(async () => {
      calls += 1
      if (calls === 1) return okResponse(stale)
      throw new Error('offline')
    })
    vi.stubGlobal('fetch', fetchMock)
    const client = makeClient()

    await client.refresh()
    expect(calls).toBe(1)
    for (let i = 0; i < QUOTA_WARMUP_POLL_LIMIT; i++) {
      await vi.advanceTimersByTimeAsync(QUOTA_WARMUP_POLL_MS)
    }
    expect(calls).toBe(1 + QUOTA_WARMUP_POLL_LIMIT)
    // Failed refreshes keep the cached snapshot on screen and record the error.
    expect(client.getSnapshot().state!.accounts[0]!.quotaStale).toBe(true)
    expect(client.getSnapshot().error).toContain('offline')

    // The poll budget is capped; the regular cadence takes over from here.
    await vi.advanceTimersByTimeAsync(QUOTA_WARMUP_POLL_MS * 5)
    expect(calls).toBe(1 + QUOTA_WARMUP_POLL_LIMIT)
    client.dispose()
  })

  it('does not stack warm-up timers across manual refreshes', async () => {
    vi.useFakeTimers()
    const stale = stateWith(account({ quotaStale: true }))
    const fetchMock = vi.fn(async () => okResponse(stale))
    vi.stubGlobal('fetch', fetchMock)
    const client = makeClient()

    await client.refresh() // schedules the warm-up at t = 1500
    await vi.advanceTimersByTimeAsync(1000)
    await client.refresh() // t = 1000; the existing timer must be reused
    expect(fetchMock).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(QUOTA_WARMUP_POLL_MS - 1001)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    client.dispose()
  })

  it('clears the warm-up timer on dispose', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(async () => okResponse(stateWith(account({ quotaStale: true }))))
    vi.stubGlobal('fetch', fetchMock)
    const client = makeClient()

    await client.refresh()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    client.dispose()
    await vi.advanceTimersByTimeAsync(QUOTA_WARMUP_POLL_MS * 5)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('sends each selected model as its own analytics query parameter', async () => {
    const fetchMock = vi.fn(async (_url: string) => okResponse({} as unknown as AppState))
    vi.stubGlobal('fetch', fetchMock)
    const client = makeClient()
    await client.fetchAnalytics('7d', 'acc1', ['deepseek-v4.1-flash', 'glm-5.3'])
    expect(String(fetchMock.mock.calls[0]![0])).toBe(
      '/api/neuralwatt/analytics?range=7d&locale=en&account=acc1&model=deepseek-v4.1-flash&model=glm-5.3',
    )
    await client.fetchAnalytics('7d')
    expect(String(fetchMock.mock.calls[1]![0])).toBe('/api/neuralwatt/analytics?range=7d&locale=en&account=all')
  })
})
