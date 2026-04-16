import React from 'react'
import type { Book } from '../types/bookworm.js'

interface Props {
  book: Book
  onOpen: () => void
  onRemove: () => void
}

// Security T-04: book metadata is rendered as React text nodes (JSX {variable}),
// never via dangerouslySetInnerHTML — React escapes all values automatically.
export function BookCard({ book, onOpen, onRemove }: Props): React.JSX.Element {
  return (
    <div className="book-card">
      <div className="book-card-cover">
        📚
      </div>
      {/* TC-038: title rendered as text node — XSS safe */}
      <strong className="book-card-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {book.title}
      </strong>
      <span className="book-card-meta" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {book.author}
      </span>
      <span className="book-card-format">
        {book.format}
      </span>
      <div className="book-card-actions">
        <button
          onClick={onOpen}
          className="action-button"
        >
          Read
        </button>
        <button
          onClick={onRemove}
          className="danger-button"
          aria-label="Remove book"
        >
          ✕
        </button>
      </div>
    </div>
  )
}
