import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { SettingsView } from '../../src/views/SettingsView.js'
import { DEFAULT_SETTINGS } from '../../src/types/bookworm.js'
import { installBookwormApi } from './bookworm-api.js'
import { VOICE_PREVIEW_TEXT } from '../../src/voices.js'

describe('SettingsView', () => {
  it('loads settings and persists voice changes from the voice picker', async () => {
    const api = installBookwormApi({
      settings: {
        get: vi.fn(async () => DEFAULT_SETTINGS),
        set: vi.fn(async () => ({ ok: true }))
      }
    })

    render(<SettingsView />)

    const voiceSelect = await screen.findByRole('combobox', { name: /voice/i })
    fireEvent.change(voiceSelect, { target: { value: 'bf_emma' } })

    await waitFor(() => {
      expect(api.settings.set).toHaveBeenCalledWith({ voice: 'bf_emma' })
    })
    expect(await screen.findByText(/british english/i)).toBeInTheDocument()
    expect(await screen.findByText(/saved\./i)).toBeInTheDocument()
  })

  it('starts a voice preview using the selected voice', async () => {
    const api = installBookwormApi({
      settings: {
        get: vi.fn(async () => DEFAULT_SETTINGS),
        set: vi.fn(async () => ({ ok: true }))
      }
    })

    render(<SettingsView />)

    const previewButton = await screen.findByRole('button', { name: /preview voice/i })
    fireEvent.click(previewButton)

    await waitFor(() => {
      expect(api.tts.start).toHaveBeenCalledWith(
        expect.objectContaining({
          voice: DEFAULT_SETTINGS.voice,
          bookId: 'voice-preview'
        }),
        VOICE_PREVIEW_TEXT
      )
    })
  })

  it('applies dark mode immediately when the theme changes', async () => {
    const api = installBookwormApi({
      settings: {
        get: vi.fn(async () => DEFAULT_SETTINGS),
        set: vi.fn(async () => ({ ok: true }))
      }
    })

    render(<SettingsView />)

    const themeSelect = await screen.findByRole('combobox', { name: /theme/i })
    fireEvent.change(themeSelect, { target: { value: 'dark' } })

    await waitFor(() => {
      expect(api.settings.set).toHaveBeenCalledWith({ theme: 'dark' })
      expect(document.documentElement.dataset.theme).toBe('dark')
    })
  })
})