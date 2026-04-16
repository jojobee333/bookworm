import Database from 'better-sqlite3'
import type { IRepository } from '../../src/types/ports.js'
import type { Book, ReadingPosition } from '../../src/types/bookworm.js'

export class Repository {
  private readonly db: Database.Database

  constructor(dbPath: string) {
    this.db = new Database(dbPath)
    this.db.pragma('journal_mode = WAL')
    this.db.pragma('foreign_keys = ON')
    this.migrate()
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS books (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        author TEXT NOT NULL,
        file_path TEXT NOT NULL,
        cover_path TEXT,
        format TEXT NOT NULL,
        epub_cache_path TEXT,
        total_chapters INTEGER NOT NULL DEFAULT 0,
        imported_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS reading_positions (
        id TEXT PRIMARY KEY,
        book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
        chapter_index INTEGER NOT NULL DEFAULT 0,
        char_offset INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS bookmarks (
        id TEXT PRIMARY KEY,
        book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
        chapter_index INTEGER NOT NULL,
        char_offset INTEGER NOT NULL,
        label TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `)
  }

  // ── Books ──────────────────────────────────────────────

  readonly books: IRepository<Book, string> = {
    findById: (id) => {
      const row = this.db.prepare('SELECT * FROM books WHERE id = ?').get(id) as Record<string, unknown> | undefined
      return row ? this.rowToBook(row) : null
    },
    findAll: () => {
      const rows = this.db.prepare('SELECT * FROM books ORDER BY imported_at DESC').all() as Record<string, unknown>[]
      return rows.map(r => this.rowToBook(r))
    },
    save: (book) => {
      this.db.prepare(`
        INSERT INTO books (id, title, author, file_path, cover_path, format, epub_cache_path, total_chapters, imported_at)
        VALUES (@id, @title, @author, @filePath, @coverPath, @format, @epubCachePath, @totalChapters, @importedAt)
        ON CONFLICT(id) DO UPDATE SET
          title=excluded.title, author=excluded.author, file_path=excluded.file_path,
          cover_path=excluded.cover_path, format=excluded.format,
          epub_cache_path=excluded.epub_cache_path, total_chapters=excluded.total_chapters
      `).run({
        id: book.id,
        title: book.title,
        author: book.author,
        filePath: book.filePath,
        coverPath: book.coverPath ?? null,
        format: book.format,
        epubCachePath: book.epubCachePath ?? null,
        totalChapters: book.totalChapters,
        importedAt: book.importedAt
      })
    },
    delete: (id) => {
      this.db.prepare('DELETE FROM books WHERE id = ?').run(id)
    }
  }

  // ── Reading positions ──────────────────────────────────

  readonly positions: IRepository<ReadingPosition, string> & {
    findByBookId(bookId: string): ReadingPosition | null
  } = {
    findById: (id) => {
      const row = this.db.prepare('SELECT * FROM reading_positions WHERE id = ?').get(id) as Record<string, unknown> | undefined
      return row ? this.rowToPosition(row) : null
    },
    findAll: () => {
      const rows = this.db.prepare('SELECT * FROM reading_positions').all() as Record<string, unknown>[]
      return rows.map(r => this.rowToPosition(r))
    },
    save: (pos) => {
      this.db.prepare(`
        INSERT INTO reading_positions (id, book_id, chapter_index, char_offset, updated_at)
        VALUES (@id, @bookId, @chapterIndex, @charOffset, @updatedAt)
        ON CONFLICT(id) DO UPDATE SET
          chapter_index=excluded.chapter_index, char_offset=excluded.char_offset, updated_at=excluded.updated_at
      `).run({
        id: pos.id,
        bookId: pos.bookId,
        chapterIndex: pos.chapterIndex,
        charOffset: pos.charOffset,
        updatedAt: pos.updatedAt
      })
    },
    delete: (id) => {
      this.db.prepare('DELETE FROM reading_positions WHERE id = ?').run(id)
    },
    findByBookId: (bookId) => {
      const row = this.db.prepare('SELECT * FROM reading_positions WHERE book_id = ?').get(bookId) as Record<string, unknown> | undefined
      return row ? this.rowToPosition(row) : null
    }
  }

  // ── Settings ───────────────────────────────────────────

  getSetting(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined
    return row?.value ?? null
  }

  setSetting(key: string, value: string): void {
    this.db.prepare(`
      INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value
    `).run(key, value)
  }

  close(): void {
    this.db.close()
  }

  // ── Row mappers ────────────────────────────────────────

  private rowToBook(row: Record<string, unknown>): Book {
    return {
      id: row['id'] as string,
      title: row['title'] as string,
      author: row['author'] as string,
      filePath: row['file_path'] as string,
      coverPath: (row['cover_path'] as string | null) ?? undefined,
      format: row['format'] as Book['format'],
      epubCachePath: (row['epub_cache_path'] as string | null) ?? undefined,
      totalChapters: row['total_chapters'] as number,
      importedAt: row['imported_at'] as string
    }
  }

  private rowToPosition(row: Record<string, unknown>): ReadingPosition {
    return {
      id: row['id'] as string,
      bookId: row['book_id'] as string,
      chapterIndex: row['chapter_index'] as number,
      charOffset: row['char_offset'] as number,
      updatedAt: row['updated_at'] as string
    }
  }
}
