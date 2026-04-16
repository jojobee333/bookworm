import React, { useEffect, useState } from 'react'
import type { Book } from '../types/bookworm.js'
import { isIpcError } from '../types/bookworm.js'
import { BookCard } from '../components/BookCard.js'

interface Props {
  onOpenBook: (book: Book) => void
}

export function LibraryView({ onOpenBook }: Props): React.JSX.Element {
  const [books, setBooks] = useState<Book[]>([])
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    window.bookworm.library.list().then(result => {
      if (!isIpcError(result)) setBooks(result)
    })
  }, [])

  async function handleImport(): Promise<void> {
    setImporting(true)
    setError(null)
    try {
      const result = await window.bookworm.library.import()
      if (isIpcError(result)) {
        setError(result.error)
      } else if (result) {
        setBooks(prev => [result, ...prev])
      }
    } catch {
      setError('Import failed')
    } finally {
      setImporting(false)
    }
  }

  async function handleRemove(bookId: string): Promise<void> {
    const result = await window.bookworm.library.remove(bookId)
    if (!isIpcError(result)) {
      setBooks(prev => prev.filter(b => b.id !== bookId))
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">My Library</h1>
          <p className="page-copy">Import EPUBs and keep your current chapter ready to resume. Bookworm now loads chapter text directly into the reader instead of making you paste it manually.</p>
        </div>
        <button
          onClick={handleImport}
          disabled={importing}
          className="action-button"
        >
          {importing ? 'Importing…' : '+ Import Book'}
        </button>
      </div>

      {error && (
        <div className="status-banner status-banner--error">
          {error}
        </div>
      )}

      {books.length === 0 ? (
        <div className="empty-state">No books yet. Import an e-book to start a calmer, cleaner reading flow.</div>
      ) : (
        <div className="library-grid">
          {books.map(book => (
            <BookCard
              key={book.id}
              book={book}
              onOpen={() => onOpenBook(book)}
              onRemove={() => handleRemove(book.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
