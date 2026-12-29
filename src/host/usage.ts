import type { AnalyticsRange, AnalyticsReport, UsageRecord } from '../shared/types.ts'
import { buildAnalytics } from '../shared/analytics.ts'
import { dataPath, readJsonFile, writeJsonFile } from './storage.ts'

const MAX_RECORDS = 20_000
const SAVE_DEBOUNCE_MS = 700

interface LedgerFile {
  version: 1
  records: UsageRecord[]
}

function isRecord(value: unknown): value is UsageRecord {
  if (typeof value !== 'object' || value === null) return false
  const r = value as Record<string, unknown>
  return typeof r.at === 'number' && typeof r.accountId === 'string' && typeof r.model === 'string'
    && typeof r.inputTokens === 'number' && typeof r.outputTokens === 'number' && typeof r.cachedTokens === 'number'
}

/**
 * Local, append-only ledger of completed Neuralwatt requests. Kept on disk so
 * spending and token charts survive restarts; capped to bound file size.
 */
export class UsageLedger {
  private items: UsageRecord[] = []
  private loaded = false
  private loading: Promise<void> | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private saving: Promise<void> | undefined
  private dirty = false
  private readonly path: string

  constructor(path = dataPath('usage.json')) {
    this.path = path
  }

  load(): Promise<void> {
    if (this.loaded) return Promise.resolve()
    if (this.loading) return this.loading
    this.loading = (async () => {
      const file = await readJsonFile<LedgerFile>(this.path)
      if (file && Array.isArray(file.records)) {
        this.items = file.records.filter(isRecord).slice(-MAX_RECORDS)
      }
      this.loaded = true
    })().finally(() => { this.loading = undefined })
    return this.loading
  }

  get size(): number { return this.items.length }

  records(): readonly UsageRecord[] { return this.items }

  record(record: UsageRecord): void {
    this.items.push(record)
    if (this.items.length > MAX_RECORDS) this.items.splice(0, this.items.length - MAX_RECORDS)
    this.changed()
  }

  /** Attach measured energy recovered after the chat response had already finished. */
  addEnergy(record: UsageRecord, energy: { energyKwh: number; energyJoules: number }): boolean {
    if (!this.items.includes(record)) return false
    record.energyKwh = energy.energyKwh
    record.energyJoules = energy.energyJoules
    this.changed()
    return true
  }

  private changed(): void {
    this.dirty = true
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = setTimeout(() => { this.timer = undefined; void this.flush() }, SAVE_DEBOUNCE_MS)
    this.timer.unref?.()
  }

  report(range: AnalyticsRange, options: { now?: number; locale?: string; accountId?: string; models?: readonly string[]; modelNames?: Record<string, string> } = {}): AnalyticsReport {
    return buildAnalytics(this.items, { range, ...options })
  }

  async flush(): Promise<void> {
    if (this.timer !== undefined) { clearTimeout(this.timer); this.timer = undefined }
    if (!this.dirty) return this.saving
    if (this.saving) { await this.saving; if (!this.dirty) return }
    this.dirty = false
    const snapshot: LedgerFile = { version: 1, records: this.items.slice() }
    const save = writeJsonFile(this.path, snapshot).then(ok => { if (!ok) this.dirty = true }).finally(() => { this.saving = undefined })
    this.saving = save
    return save
  }

  async dispose(): Promise<void> {
    await this.flush()
  }
}
