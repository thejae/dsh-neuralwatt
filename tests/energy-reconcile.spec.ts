import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { energyFromUsageRow } from '../src/host/energy-reconcile.ts'
import { UsageLedger } from '../src/host/usage.ts'
import type { UsageRecord } from '../src/shared/types.ts'

const record: UsageRecord = {
  at: Date.now(), accountId: 'acc1', accountName: 'Main Account', model: 'deepseek-v4.1-flash',
  inputTokens: 100, outputTokens: 20, cachedTokens: 0, costUsd: 0.0001,
}

describe('per-request energy recovery', () => {
  it('reads measured kWh and joules from a usage row', () => {
    expect(energyFromUsageRow({ energy_kwh: 0.000048547, energy_joules: 174.76872 })).toEqual({
      energyKwh: 0.000048547, energyJoules: 174.76872,
    })
    expect(energyFromUsageRow({ energy_kwh: 0, energy_joules: 0 })).toEqual({ energyKwh: 0, energyJoules: 0 })
  })

  it('derives the companion unit and rejects missing or invalid values', () => {
    expect(energyFromUsageRow({ energy_kwh: 0.001, energy_joules: null })).toEqual({
      energyKwh: 0.001, energyJoules: 3600,
    })
    expect(energyFromUsageRow({ energy_joules: 3600 })).toEqual({ energyKwh: 0.001, energyJoules: 3600 })
    expect(energyFromUsageRow({ energy_kwh: null, energy_joules: null })).toBeNull()
    expect(energyFromUsageRow({ energy_kwh: -1, energy_joules: Number.NaN })).toBeNull()
    expect(energyFromUsageRow({})).toBeNull()
  })

  it('updates the ledger row in memory and persists the backfilled energy', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'nw-energy-ledger-'))
    try {
      const file = join(dir, 'usage.json')
      const ledger = new UsageLedger(file)
      const item = structuredClone(record)
      ledger.record(item)
      expect(ledger.addEnergy(item, { energyKwh: 0.000048547, energyJoules: 174.76872 })).toBe(true)
      expect(item).toMatchObject({ energyKwh: 0.000048547, energyJoules: 174.76872 })
      expect(ledger.report('7d').totals.energyKwh).toBeCloseTo(0.000048547)
      await ledger.flush()
      const saved = JSON.parse(await readFile(file, 'utf8')) as { records: UsageRecord[] }
      expect(saved.records[0]).toMatchObject({ energyKwh: 0.000048547, energyJoules: 174.76872 })
      expect(ledger.addEnergy(structuredClone(record), { energyKwh: 1, energyJoules: 2 })).toBe(false)
      await ledger.dispose()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
