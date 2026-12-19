import type { AppState } from '../../shared/types.ts'
import type { NeuralwattClient } from '../client.ts'
import type { TranslateFn } from '../helpers.ts'

export interface SettingsTabProps {
  client: NeuralwattClient
  t: TranslateFn
  state: AppState
  writable: boolean
}
