import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { LibraryView } from '../../src/views/LibraryView.js'
import { installBookwormApi, sampleBook } from './bookworm-api.js'

describe('LibraryView', () => {
  it('shows library books and opens the selected book', async () => {
    const onOpenBook = vi.fn()
    installBookwormApi({
      library: {
        list: vi.fn(async () => [sampleBook])
      }
    })

    render(<LibraryView onOpenBook={onOpenBook} />)

    expect(await screen.findByText(sampleBook.title)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^read$/i }))
    expect(onOpenBook).toHaveBeenCalledWith(sampleBook)
  })

  it('imports a book through the main-process picker flow', async () => {
    const importedBook = { ...sampleBook, id: 'book-2', title: 'Neuromancer' }
    const api = installBookwormApi({
      library: {
        list: vi.fn(async () => []),
        import: vi.fn(async () => importedBook)
      }
    })

    render(<LibraryView onOpenBook={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: /import book/i }))

    await waitFor(() => {
      expect(api.library.import).toHaveBeenCalledTimes(1)
    })
    expect(await screen.findByText(importedBook.title)).toBeInTheDocument()
  })
})