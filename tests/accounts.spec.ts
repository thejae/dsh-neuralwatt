import { describe, expect, it, vi } from 'vitest'
import { AccountError, AccountService, maskKey } from '../src/host/accounts.ts'
import type { Context } from '@deepseek-ai/cordis'
import type { HttpTransport } from '../src/host/http.ts'
import type { AccountConfig, NeuralwattConfig } from '../src/shared/types.ts'
import { makeConfig } from './support/fixtures.ts'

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
    const auth = String((init.headers as Record<string, string>).Authorization ?? '')
    const key = auth.replace(/^Bearer /, '')
    if (!url.endsWith('/quota')) return new Response('not found', { status: 404 })
    const quota = quotaByKey[key]
    if (!quota) return new Response('{"error":{"message":"invalid api key"}}', { status: 401 })
    return new Response(JSON.stringify(quota), { status: 200, headers: { 'content-type': 'application/json' } })
  })
  const http = { fetch } as unknown as HttpTransport
  const service = new AccountService({
    ctx, config: () => config, http,
    writeConfig: async (patch) => { config = { ...config, ...patch } },
    resolveKey: async (ref) => stored.get(ref),
  })
  const quota = (key: string, remaining: number, total = 100, kwhUsed = 4) => { quotaByKey[key] = rawQuota(remaining, total, kwhUsed) }
  return { service, fetch, quota, stored, getConfig: () => config }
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
    await service.refreshQuota(account.id)
    const views = await service.accountsView()
    expect(views).toHaveLength(1)
    expect(views[0]).toMatchObject({ name: 'Main Account', enabled: true, configured: true, masked: 'sk-…3456' })
    expect(views[0]!.quotaSummary?.primary.usedPercent).toBeCloseTo(20)
    expect(views[0]!.quotaError).toBeNull()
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
    expect(view.quotaError).toContain('HTTP 401')
    expect(service.candidateOrder()[0]).toBe(one.id)
  })

  it('masks keys without revealing them', () => {
    expect(maskKey('sk-abcdefgh12345678')).toBe('sk-…5678')
    expect(maskKey('short')).toBe('••••')
    const accounts: AccountConfig[] = []
    expect(accounts).toEqual([])
  })
})
