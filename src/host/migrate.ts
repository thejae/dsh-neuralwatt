import { createHash } from 'node:crypto'
import {
  ACCOUNT_REF_PATTERN, DEFAULT_BASE_URL, type AccountConfig, type NeuralwattConfig,
} from '../shared/types.ts'
import { assertBaseURL } from '../shared/settings.ts'

/** Stable account id derived from the legacy credential reference. */
export function migratedAccountId(ref: string): string {
  return 'migrated-' + createHash('sha256').update(ref).digest('hex').slice(0, 8)
}

export interface LegacyMigrationPlan {
  account?: AccountConfig
  baseURL?: string
}

/**
 * Decide what to carry over from a legacy `llm-pi-ai` provider entry named
 * `neuralwatt`: its credential reference becomes a pool account (when the pool
 * is empty) and a custom gateway URL is kept when ours is still the default.
 */
export function planLegacyMigration(legacy: unknown, config: NeuralwattConfig): LegacyMigrationPlan {
  if (typeof legacy !== 'object' || legacy === null) return {}
  const raw = legacy as Record<string, unknown>
  const plan: LegacyMigrationPlan = {}
  const ref = typeof raw.apiKeyEnv === 'string' ? raw.apiKeyEnv.trim() : ''
  if (config.accounts.length === 0 && ACCOUNT_REF_PATTERN.test(ref)) {
    plan.account = { id: migratedAccountId(ref), name: 'Main Account', apiKeyEnv: ref, enabled: true }
  }
  if (typeof raw.baseURL === 'string' && raw.baseURL.trim().length > 0 && config.baseURL === DEFAULT_BASE_URL) {
    try {
      const normalized = assertBaseURL(raw.baseURL)
      if (normalized !== config.baseURL) plan.baseURL = normalized
    } catch { /* keep the default for an unusable legacy URL */ }
  }
  return plan
}
