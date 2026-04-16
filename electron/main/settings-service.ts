import type { Settings } from '../../src/types/bookworm.js'
import { DEFAULT_SETTINGS } from '../../src/types/bookworm.js'
import type { Repository } from './repository.js'

const SETTINGS_KEY = 'userSettings'

type SettingsRepository = Pick<Repository, 'getSetting' | 'setSetting'>

export class SettingsService {
  private readonly repository: SettingsRepository

  constructor(repository: SettingsRepository) {
    this.repository = repository
  }

  get(): Settings {
    const raw = this.repository.getSetting(SETTINGS_KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    try {
      return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) }
    } catch {
      return { ...DEFAULT_SETTINGS }
    }
  }

  set(partial: Partial<Settings>): void {
    const current = this.get()
    const merged: Settings = { ...current, ...partial }
    this.repository.setSetting(SETTINGS_KEY, JSON.stringify(merged))
  }
}
