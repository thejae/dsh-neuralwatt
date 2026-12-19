import type { ModelInfo, NeuralwattConfig, QuotaSnapshot } from '../../src/shared/types.ts'
import { DEFAULT_CONFIG } from '../../src/shared/types.ts'

export function makeConfig(patch: Partial<NeuralwattConfig> = {}): NeuralwattConfig {
  return {
    ...DEFAULT_CONFIG,
    accounts: [{ id: 'acc1', name: 'Main Account', apiKeyEnv: 'DSH_NEURALWATT_ACCOUNT_ACC1', enabled: true }],
    knownModelIds: ['deepseek-v4.1-flash', 'glm-5.3-flex', 'qwen3.8-max'],
    modelVisibility: {},
    ...patch,
  }
}

export const sampleModel: ModelInfo = {
  id: 'deepseek-v4.1-flash',
  name: 'DeepSeek V4.1 Flash',
  description: 'DeepSeek V4.1 Flash — MoE with tool calling and adjustable reasoning effort.',
  providerName: 'DeepSeek',
  contextWindow: 1048560,
  maxOutputTokens: 393216,
  inputModalities: ['text', 'image'],
  outputModalities: ['text'],
  pricing: { inputPerMillion: 0.15, outputPerMillion: 0.6, cachedInputPerMillion: 0.015, currency: 'USD', pricingTbd: false },
  capabilities: { tools: true, vision: true, reasoning: true, reasoning_effort: true, streaming: true, flex: true },
  reasoning: { mandatory: false, defaultEnabled: true, defaultEffort: 'high', supportedEfforts: ['max', 'xhigh', 'high', 'low', 'none'], acceptedEfforts: ['max', 'xhigh', 'high', 'medium', 'low', 'minimal', 'none'] },
  priorityTier: 'standard',
}

export const sampleQuota: QuotaSnapshot = {
  fetchedAt: 1_700_000_000_000,
  snapshotAt: '2026-04-16T18:30:00Z',
  balance: { creditsRemainingUsd: 32.6774, totalCreditsUsd: 52.34, creditsUsedUsd: 19.6626, accountingMethod: 'energy' },
  usage: {
    lifetime: { costUsd: 243.9145, requests: 37801, tokens: 1235477176, energyKwh: 15.6009 },
    currentMonth: { costUsd: 160.1463, requests: 23902, tokens: 1116658995, energyKwh: 9.7278 },
  },
  subscription: {
    plan: 'standard', status: 'active', billingInterval: 'month', currentPeriodEnd: '2026-05-11T05:05:25Z',
    kwhIncluded: 20, kwhUsed: 13.9023, kwhRemaining: 6.0977, inOverage: false,
  },
  dailyFreeEnergy: { kwhIncluded: 0.15, kwhUsed: 0.0421, kwhRemaining: 0.1079, resetAt: '2026-04-17T00:00:00Z', modelLabels: ['DeepSeek-V4.1-Flash'] },
  key: { name: 'prod', allowance: null },
  rateLimitTier: 'standard',
}
