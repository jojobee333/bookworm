import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { App } from '../../src/App.js'
import { installBookwormApi, sampleBook, sampleChapter } from './bookworm-api.js'
import { DEFAULT_SETTINGS } from '../../src/types/bookworm.js'

describe('App renderer', () => {
  it('renders the library, opens the reader, and navigates to settings', async () => {
    const api = installBookwormApi({
      library: {
        list: vi.fn(async () => [sampleBook]),
        getChapterContent: vi.fn(async () => sampleChapter)
      },
      settings: {
        get: vi.fn(async () => ({ ...DEFAULT_SETTINGS, theme: 'dark' as const }))
      }
    })

    render(<App />)

    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('dark')
    })

    expect(await screen.findByRole('heading', { name: /my library/i })).toBeInTheDocument()
    expect(await screen.findByText(sampleBook.title)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^read$/i }))
    expect(await screen.findByRole('heading', { name: sampleBook.title })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /settings/i }))
    expect(await screen.findByRole('heading', { name: /settings/i })).toBeInTheDocument()
    expect(api.settings.get).toHaveBeenCalled()
  })
})