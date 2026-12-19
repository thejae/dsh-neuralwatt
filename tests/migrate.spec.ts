import { describe, expect, it } from 'vitest'
import { migratedAccountId, planLegacyMigration } from '../src/host/migrate.ts'
import { makeConfig } from './support/fixtures.ts'

describe('legacy llm-pi-ai Neuralwatt migration', () => {
  it('moves the credential reference into a pool account when the pool is empty', () => {
    const plan = planLegacyMigration({ apiKeyEnv: 'NEURALWATT_API_KEY', baseURL: 'https://api.neuralwatt.com/v1/', api: 'openai-completions' }, makeConfig({ accounts: [] }))
    expect(plan.account).toEqual({
      id: 'migrated-' + migratedAccountId('NEURALWATT_API_KEY').slice('migrated-'.length),
      name: 'Main Account', apiKeyEnv: 'NEURALWATT_API_KEY', enabled: true,
    })
    expect(plan.account?.id).toMatch(/^migrated-[a-f0-9]{8}$/)
    expect(migratedAccountId('NEURALWATT_API_KEY')).toBe(migratedAccountId('NEURALWATT_API_KEY'))
    // Default trailing-slash URL normalizes to the same default: no override.
    expect(plan.baseURL).toBeUndefined()
  })

  it('keeps a custom legacy gateway URL when ours is still the default', () => {
    const plan = planLegacyMigration({ apiKeyEnv: 'NEURALWATT_API_KEY', baseURL: 'https://gateway.example/nw/v1/' }, makeConfig({ accounts: [] }))
    expect(plan.baseURL).toBe('https://gateway.example/nw/v1')
  })

  it('does not overwrite an existing pool or custom gateway URL', () => {
    const config = makeConfig({ baseURL: 'https://custom.example/v1' })
    const plan = planLegacyMigration({ apiKeyEnv: 'NEURALWATT_API_KEY', baseURL: 'https://other.example/v1' }, config)
    expect(plan.account).toBeUndefined()
    expect(plan.baseURL).toBeUndefined()
  })

  it('ignores malformed legacy values', () => {
    expect(planLegacyMigration(null, makeConfig({ accounts: [] }))).toEqual({})
    expect(planLegacyMigration({ apiKeyEnv: 'not a ref', baseURL: 'ftp://bad' }, makeConfig({ accounts: [] }))).toEqual({})
    expect(planLegacyMigration({ apiKeyEnv: '' }, makeConfig({ accounts: [] }))).toEqual({})
  })
})
