import { describe, it, expect } from 'vitest'
import { SettingsService } from '../../electron/main/settings-service.js'
import type { Repository } from '../../electron/main/repository.js'
import { DEFAULT_SETTINGS } from '../../src/types/bookworm.js'
import { vi } from 'vitest'

// TC-016: returns DEFAULT_SETTINGS when repo has no stored value
// TC-017: returns merged settings when repo has partial stored value
// TC-018: set() calls repository.setSetting with JSON string
// TC-019: get() after set() reflects the update

function makeRepo(raw: string | null = null): Repository {
  const store: Record<string, string> = raw !== null ? { userSettings: raw } : {}
  return {
    getSetting: vi.fn((key: string) => store[key] ?? null),
    setSetting: vi.fn((key: string, val: string) => { store[key] = val })
  } as unknown as Repository
}

describe('SettingsService', () => {
  it('TC-016: returns default settings when no stored value', () => {
    const svc = new SettingsService(makeRepo())
    expect(svc.get()).toEqual(DEFAULT_SETTINGS)
  })

  it('TC-017: merges stored overrides on top of defaults', () => {
    const repo = makeRepo(JSON.stringify({ speed: 1.5 }))
    const svc = new SettingsService(repo)
    const s = svc.get()
    expect(s.speed).toBe(1.5)
    expect(s.voice).toBe(DEFAULT_SETTINGS.voice)
  })

  it('TC-018: set() calls setSetting with JSON string', () => {
    const repo = makeRepo()
    const svc = new SettingsService(repo)
    svc.set({ speed: 2.0 })
    expect(repo.setSetting).toHaveBeenCalledWith('userSettings', expect.stringContaining('"speed":2'))
  })

  it('TC-019: get() after set() reflects the change', () => {
    const repo = makeRepo()
    const svc = new SettingsService(repo)
    svc.set({ voice: 'custom_voice' })
    expect(svc.get().voice).toBe('custom_voice')
  })
})
