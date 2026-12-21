import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AccountError, AccountService, maskKey } from '../src/host/accounts.ts'
import type { Context } from '@deepseek-ai/cordis'
import type { HttpTransport } from '../src/host/http.ts'
import type { AccountConfig, NeuralwattConfig } from '../src/shared/types.ts'
import { makeConfig } from './support/fixtures.ts'

const tempDirs: string[] = []
afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

function rawQuota(remainingUsd: number, totalUsd: number, kwhUsed = 4) {
  return {
    snapshot_at: '2026-12-19T00:00:00Z',
    balance: { credits_remaining_usd: remainingUsd, total_credits_usd: totalUsd, credits_used_usd: totalUsd - remainingUsd },
    subscription: { plan: 'standard', status: 'active', kwh_included: 20, kwh_used: kwhUsed, kwh_remaining: 20 - kwhUsed, in_overage: false, current_period_end: '2027-01-01T00:00:00Z' },
    daily_free_energy: null, key: { name: 'test', allowance: null },
  }
}

function setup() {
  let config: NeuralwattConfig = makeConfig({ accounts: [], knownModelIds: [], modelVisibility: {} })
  let clock = 1_700_000_000_000
  let failure: { status: number; body: string; retryAfter?: string } | null = null
  const stored = new Map<string, string>()
  const credentials = {
    set: async (ref: string, value: string) => { stored.set(String(ref), value) },
    unset: async (ref: string) => { stored.delete(String(ref)) },
    describe: async (ref: string) => ({ configured: stored.has(String(ref)), masked: stored.has(String(ref)) ? maskKey(stored.get(String(ref))!) : undefined }),
    resolve: async (ref: string) => stored.has(String(ref)) ? { value: stored.get(String(ref)) } : undefined,
  }
  const ctx = { get: (name: string) => name === 'credentials' ? credentials : undefined } as unknown as Context
  const quotaByKey: Record<string, ReturnType<typeof rawQuota>> = {}
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    if (failure) {
      const headers = failure.retryAfter === undefined ? undefined : { 'retry-after': failure.retryAfter }
      return new Response(failure.body, { status: failure.status, headers })
    }
    const auth = String((init.headers as Record<string, string>).Authorization ?? '')
    const key = auth.replace(/^Bearer /, '')
    if (!url.endsWith('/quota')) return new Response('not found', { status: 404 })
    const quota = quotaByKey[key]
    if (!quota) return new Response('{"error":{"message":"invalid api key"}}', { status: 401 })
    return new Response(JSON.stringify(quota), { status: 200, headers: { 'content-type': 'application/json' } })
  })
  const http = { fetch } as unknown as HttpTransport
  const dir = mkdtempSync(join(tmpdir(), 'dsh-neuralwatt-accounts-'))
  tempDirs.push(dir)
  const savePath = join(dir, 'quota.json')
  // A second instance sharing the same files simulates a fresh Host process.
  const createService = (now: () => number = () => clock) => new AccountService({
    ctx, config: () => config, http,
    writeConfig: async (patch) => { config = { ...config, ...patch } },
    resolveKey: async (ref) => stored.get(ref),
    now,
    sleep: async (ms) => { clock += ms },
    savePath,
  })
  const service = createService()
  const quota = (key: string, remaining: number, total = 100, kwhUsed = 4) => { quotaByKey[key] = rawQuota(remaining, total, kwhUsed) }
  const advance = (ms: number) => { clock += ms }
  return {
    service, createService, fetch, quota, stored, getConfig: () => config, advance, now: () => clock, savePath,
    setFailure: (next: typeof failure) => { failure = next },
  }
}

describe('AccountService', () => {
  it('adds an account after verifying the key and stores the credential', async () => {
    const { service, fetch, quota, stored, getConfig } = setup()
    quota('sk-good-123456', 80)
    const account = await service.addAccount({ name: '  Main Account  ', apiKey: '  sk-good-123456  ' })
    expect(account.name).toBe('Main Account')
    expect(account.id).toMatch(/^[a-f0-9]{8}$/)
    expect(account.apiKeyEnv).toBe(`DSH_NEURALWATT_ACCOUNT_${account.id.toUpperCase()}`)
    expect(stored.get(account.apiKeyEnv)).toBe('sk-good-123456')
    expect(getConfig().accounts).toEqual([account])
    expect(fetch.mock.calls.length).toBeGreaterThanOrEqual(1)
    expect(String(fetch.mock.calls[0]![0])).toBe('https://api.neuralwatt.com/v1/quota')
    const views = await service.accountsView()
    expect(views).toHaveLength(1)
    expect(views[0]).toMatchObject({ name: 'Main Account', enabled: true, configured: true, masked: 'sk-…3456' })
    expect(views[0]!.quotaSummary?.primary.usedPercent).toBeCloseTo(20)
    expect(views[0]!.quotaError).toBeNull()
    // Adding an account reuses the snapshot from key verification instead of
    // immediately requesting `/quota` a second time.
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('rejects a key Neuralwatt refuses and leaves config untouched', async () => {
    const { service, stored, getConfig } = setup()
    await expect(service.addAccount({ name: 'Bad', apiKey: 'sk-invalid' })).rejects.toMatchObject({ code: 'INVALID_KEY', status: 400 })
    expect(stored.size).toBe(0)
    expect(getConfig().accounts).toEqual([])
    await expect(service.addAccount({ name: '', apiKey: 'sk-invalid' })).rejects.toMatchObject({ code: 'INVALID_NAME' })
    await expect(service.addAccount({ name: 'Blank', apiKey: '   ' })).rejects.toMatchObject({ code: 'INVALID_KEY' })
  })

  it('ranks enabled accounts by remaining headroom and honors pins and affinity', async () => {
    const { service, quota } = setup()
    quota('sk-low-000000', 5, 100, 19) // 5% credits left, period 95% used
    quota('sk-high-000000', 80, 100, 1) // 80% credits left, period 5% used
    const low = await service.addAccount({ name: 'Low', apiKey: 'sk-low-000000' })
    const high = await service.addAccount({ name: 'High', apiKey: 'sk-high-000000' })
    await service.refreshQuota(low.id, true)
    await service.refreshQuota(high.id, true)
    expect(service.candidateOrder()).toEqual([high.id, low.id])
    expect(service.candidateOrder('chat-1')).toEqual([high.id, low.id])

    service.bindSession('chat-1', low.id)
    expect(service.candidateOrder('chat-1')[0]).toBe(low.id)
    expect(service.candidateOrder('chat-2')[0]).toBe(high.id)
    expect(service.sessionRoutes()['chat-1']).toEqual({ accountId: low.id, pinned: false })

    service.setSessionPin('chat-1', high.id)
    expect(service.candidateOrder('chat-1')[0]).toBe(high.id)
    expect(service.sessionRoutes()['chat-1']).toEqual({ accountId: high.id, pinned: true })
    service.setSessionPin('chat-1', low.id)
    expect(service.candidateOrder('chat-1')[0]).toBe(low.id)
    expect(service.sessionRoutes()['chat-1']).toEqual({ accountId: low.id, pinned: true })

    // Back to automatic: drops pin + affinity and re-ranks by headroom.
    service.setSessionPin('chat-1', null)
    expect(service.candidateOrder('chat-1')[0]).toBe(high.id)
    expect(service.sessionRoutes()['chat-1']).toBeUndefined()
    expect(() => service.setSessionPin('chat-1', 'missing')).toThrow(AccountError)
  })

  it('updates, disables and removes accounts while cleaning credentials and routes', async () => {
    const { service, quota, stored, getConfig } = setup()
    quota('sk-one-000000', 50, 100, 1)
    quota('sk-two-000000', 60, 100, 1)
    const one = await service.addAccount({ name: 'One', apiKey: 'sk-one-000000' })
    const two = await service.addAccount({ name: 'Two', apiKey: 'sk-two-000000' })
    service.setSessionPin('s1', one.id)
    const renamed = await service.updateAccount(one.id, { name: 'Renamed' })
    expect(renamed.name).toBe('Renamed')
    expect(getConfig().accounts.find(a => a.id === one.id)?.name).toBe('Renamed')
    await service.updateAccount(one.id, { enabled: false })
    expect(getConfig().accounts.find(a => a.id === one.id)?.enabled).toBe(false)
    expect(service.sessionRoutes()['s1']).toBeUndefined()
    expect(service.candidateOrder('s1')).toEqual([two.id])
    await service.removeAccount(two.id)
    expect(getConfig().accounts.map(a => a.id)).toEqual([one.id])
    expect(stored.has(two.apiKeyEnv)).toBe(false)
    await expect(service.removeAccount('nope')).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('records quota errors without dropping the previous snapshot', async () => {
    const { service, quota } = setup()
    quota('sk-one-000000', 50, 100, 1)
    const one = await service.addAccount({ name: 'One', apiKey: 'sk-one-000000' })
    await service.refreshQuota(one.id, true)
    // Rotate to a key the gateway rejects; previous quota stays visible with the error.
    const credentials = (service as unknown as { options: { ctx: Context } }).options.ctx.get('credentials') as { set(ref: string, value: string): Promise<void> }
    await credentials.set(one.apiKeyEnv, 'sk-rotated-bad')
    await service.refreshQuota(one.id, true)
    const view = (await service.accountsView())[0]!
    expect(view.quota).not.toBeNull()
    // A single failure is treated as transient and stays hidden.
    expect(view.quotaError).toBeNull()
    expect(view.quotaFailureCount).toBe(1)
    for (let i = 2; i <= 5; i++) {
      await service.refreshQuota(one.id, true)
      const current = (await service.accountsView())[0]!
      expect(current.quota).not.toBeNull()
      expect(current.quotaFailureCount).toBe(i)
      if (i >= 5) expect(current.quotaError).toContain('HTTP 401')
      else expect(current.quotaError).toBeNull()
    }
    expect(service.candidateOrder()[0]).toBe(one.id)
  })

  it('surfaces a quota error only after five consecutive failures and resets after a success', async () => {
    const { service, quota } = setup()
    quota('sk-one-000000', 50, 100, 1)
    const one = await service.addAccount({ name: 'One', apiKey: 'sk-one-000000' })
    const credentials = (service as unknown as { options: { ctx: Context } }).options.ctx.get('credentials') as { set(ref: string, value: string): Promise<void> }
    await credentials.set(one.apiKeyEnv, 'sk-rotated-bad')

    for (let i = 1; i <= 4; i++) {
      await service.refreshQuota(one.id, true)
      const view = (await service.accountsView())[0]!
      expect(view.quotaError).toBeNull()
      expect(view.quotaFailureCount).toBe(i)
    }
    await service.refreshQuota(one.id, true)
    expect((await service.accountsView())[0]!.quotaError).toContain('HTTP 401')

    // Recovering clears the streak; the next isolated failure is hidden again.
    await credentials.set(one.apiKeyEnv, 'sk-one-000000')
    await service.refreshQuota(one.id, true)
    let view = (await service.accountsView())[0]!
    expect(view.quotaError).toBeNull()
    expect(view.quotaFailureCount).toBe(0)

    await credentials.set(one.apiKeyEnv, 'sk-rotated-bad')
    await service.refreshQuota(one.id, true)
    view = (await service.accountsView())[0]!
    expect(view.quotaError).toBeNull()
    expect(view.quotaFailureCount).toBe(1)
  })

  it('restores cached quota as stale and replaces it after the first live refresh', async () => {
    const { service, createService, quota, fetch, savePath, advance } = setup()
    quota('sk-one-123456', 80)
    const account = await service.addAccount({ name: 'One', apiKey: 'sk-one-123456' })
    const [before] = await service.accountsView()
    expect(before!.quotaStale).toBe(false)

    const raw = readFileSync(savePath, 'utf8')
    expect(raw).not.toContain('sk-one-123456')
    const cached = JSON.parse(raw)
    expect(cached.version).toBe(1)
    expect(cached.snapshots[account.id].balance.creditsRemainingUsd).toBe(80)
    expect(cached.snapshots[account.id].fetchedAt).toBe(before!.quotaFetchedAt)
    service.dispose()

    quota('sk-one-123456', 40, 100, 10)
    const restarted = createService()
    const [restored] = await restarted.accountsView()
    expect(restored!.quotaStale).toBe(true)
    expect(restored!.quota!.balance!.creditsRemainingUsd).toBe(80)
    expect(restored!.quotaFetchedAt).toBe(before!.quotaFetchedAt)
    expect(restored!.quotaSummary!.primary.usedPercent).toBeCloseTo(20)
    expect(restored!.quotaError).toBeNull()
    // Nothing was fetched for the new instance yet.
    expect(fetch).toHaveBeenCalledTimes(1)

    // Even though the cached snapshot was written moments ago (well inside
    // the 60 s TTL), a non-forced refresh must hit the gateway because it is
    // still unconfirmed.
    advance(1_000)
    await restarted.refreshAll(false)
    expect(fetch).toHaveBeenCalledTimes(2)
    const [fresh] = await restarted.accountsView()
    expect(fresh!.quotaStale).toBe(false)
    expect(fresh!.quota!.balance!.creditsRemainingUsd).toBe(40)
    expect(fresh!.quotaSummary!.primary.usedPercent).toBeCloseTo(50)
    expect(fresh!.quotaFetchedAt).toBeGreaterThan(before!.quotaFetchedAt!)
    expect(JSON.parse(readFileSync(savePath, 'utf8')).snapshots[account.id].balance.creditsRemainingUsd).toBe(40)
  })

  it('keeps showing cached quota as stale while the first refreshes fail', async () => {
    const { service, createService, quota, setFailure } = setup()
    quota('sk-one-123456', 80)
    await service.addAccount({ name: 'One', apiKey: 'sk-one-123456' })
    service.dispose()

    quota('sk-one-123456', 40, 100, 10)
    const restarted = createService()
    setFailure({ status: 503, body: 'unavailable' })
    await restarted.refreshAll(false)
    const [view] = await restarted.accountsView()
    expect(view!.quotaStale).toBe(true)
    expect(view!.quota!.balance!.creditsRemainingUsd).toBe(80)
    expect(view!.quotaFailureCount).toBe(1)
    // One failure is still treated as transient; the stale snapshot stays visible.
    expect(view!.quotaError).toBeNull()

    // No successful refresh was written, so another restart is still stale.
    restarted.dispose()
    setFailure(null)
    const third = createService()
    expect((await third.accountsView())[0]!.quotaStale).toBe(true)
    await third.refreshAll(false)
    const [fresh] = await third.accountsView()
    expect(fresh!.quotaStale).toBe(false)
    expect(fresh!.quota!.balance!.creditsRemainingUsd).toBe(40)
  })

  it('keeps cached snapshots in sync with API-key rotation and account removal', async () => {
    const { service, createService, quota, savePath } = setup()
    quota('sk-one-123456', 80)
    quota('sk-two-123456', 60)
    const one = await service.addAccount({ name: 'One', apiKey: 'sk-one-123456' })
    const two = await service.addAccount({ name: 'Two', apiKey: 'sk-two-123456' })

    quota('sk-new-123456', 30, 100, 2)
    await service.updateAccount(one.id, { apiKey: 'sk-new-123456' })
    const views = await service.accountsView()
    expect(views.map(view => [view.id, view.quotaStale, view.quota!.balance!.creditsRemainingUsd, view.quotaFailureCount])).toEqual([
      [one.id, false, 30, 0],
      [two.id, false, 60, 0],
    ])
    let onDisk = JSON.parse(readFileSync(savePath, 'utf8'))
    expect(onDisk.snapshots[one.id].balance.creditsRemainingUsd).toBe(30)
    expect(onDisk.snapshots[two.id].balance.creditsRemainingUsd).toBe(60)
    service.dispose()

    const restarted = createService()
    const restored = await restarted.accountsView()
    expect(restored.map(view => [view.id, view.quotaStale, view.quota!.balance!.creditsRemainingUsd])).toEqual([
      [one.id, true, 30],
      [two.id, true, 60],
    ])
    await restarted.removeAccount(two.id)
    onDisk = JSON.parse(readFileSync(savePath, 'utf8'))
    expect(Object.keys(onDisk.snapshots)).toEqual([one.id])
    restarted.dispose()

    const third = createService()
    const remaining = await third.accountsView()
    expect(remaining).toHaveLength(1)
    expect(remaining[0]!.id).toBe(one.id)
    expect(remaining[0]!.quota!.balance!.creditsRemainingUsd).toBe(30)
  })

  it('ignores missing, corrupt, outdated or malformed quota caches', async () => {
    const { service, createService, quota, savePath } = setup()
    quota('sk-one-123456', 80)
    const one = await service.addAccount({ name: 'One', apiKey: 'sk-one-123456' })
    service.dispose()

    rmSync(savePath, { force: true })
    let view = (await createService().accountsView())[0]!
    expect(view.quota).toBeNull()
    expect(view.quotaStale).toBe(false)

    writeFileSync(savePath, '{ not json')
    expect((await createService().accountsView())[0]!.quota).toBeNull()

    writeFileSync(savePath, JSON.stringify({ version: 2, snapshots: {} }))
    expect((await createService().accountsView())[0]!.quota).toBeNull()

    writeFileSync(savePath, JSON.stringify({
      version: 1,
      snapshots: {
        [one.id]: { fetchedAt: 'yesterday', balance: { creditsRemainingUsd: 5 } },
        ghost: { fetchedAt: 1_700_000_000_000 },
      },
    }))
    view = (await createService().accountsView())[0]!
    expect(view.quota).toBeNull()
    expect(view.quotaStale).toBe(false)
  })

  it('paces quota requests to one per second and backs off failed refreshes', async () => {
    const { service, fetch, quota, advance, now, setFailure } = setup()
    quota('sk-one-000000', 50, 100, 1)
    quota('sk-two-000000', 60, 100, 1)
    const one = await service.addAccount({ name: 'One', apiKey: 'sk-one-000000' })
    const two = await service.addAccount({ name: 'Two', apiKey: 'sk-two-000000' })
    expect(fetch).toHaveBeenCalledTimes(2)

    // Force-refreshing two accounts at once must not burst the gateway.
    const startedAt: number[] = []
    const original = fetch.getMockImplementation()!
    fetch.mockImplementation(async (url: string, init: RequestInit) => {
      startedAt.push(now())
      return original(url, init)
    })
    await Promise.all([service.refreshQuota(one.id, true), service.refreshQuota(two.id, true)])
    expect(startedAt).toHaveLength(2)
    expect(startedAt[1]! - startedAt[0]!).toBeGreaterThanOrEqual(1_000)

    // A failure is retried with growing delays instead of every few seconds.
    advance(60_000)
    setFailure({ status: 429, body: '{"detail":"Rate limit exceeded. Maximum 1 request per second."}' })
    await service.refreshQuota(one.id, false)
    const callsAfterFailure = fetch.mock.calls.length
    let view = (await service.accountsView()).find(item => item.id === one.id)!
    expect(view.quotaError).toBeNull()
    expect(view.quotaFailureCount).toBeGreaterThanOrEqual(1)

    advance(5_000)
    await service.refreshQuota(one.id, false)
    expect(fetch.mock.calls.length).toBe(callsAfterFailure)

    advance(60_000)
    await service.refreshQuota(one.id, false)
    expect(fetch.mock.calls.length).toBe(callsAfterFailure + 1)

    // A successful refresh clears the backoff and restores the normal cache TTL.
    setFailure(null)
    advance(60_000)
    await service.refreshQuota(one.id, false)
    view = (await service.accountsView()).find(item => item.id === one.id)!
    expect(view.quotaError).toBeNull()
    expect(view.quotaFailureCount).toBe(0)
    const callsAfterRecovery = fetch.mock.calls.length
    advance(30_000)
    await service.refreshQuota(one.id, false)
    expect(fetch.mock.calls.length).toBe(callsAfterRecovery)
    advance(31_000)
    await service.refreshQuota(one.id, false)
    expect(fetch.mock.calls.length).toBe(callsAfterRecovery + 1)
  })

  it('masks keys without revealing them', () => {
    expect(maskKey('sk-abcdefgh12345678')).toBe('sk-…5678')
    expect(maskKey('short')).toBe('••••')
    const accounts: AccountConfig[] = []
    expect(accounts).toEqual([])
  })
})
