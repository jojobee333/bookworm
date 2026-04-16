import { describe, it, expect, vi } from 'vitest'
import { LibraryService } from '../../electron/main/library-service.js'
import type { BookParserStrategy } from '../../src/types/ports.js'
import type { Repository } from '../../electron/main/repository.js'
import type { Book, Chapter } from '../../src/types/bookworm.js'
import { ForbiddenPathError, FileTooLargeError, UnsupportedFormatError } from '../../src/types/bookworm.js'
import * as fsPromises from 'fs/promises'
import type { Stats } from 'fs'
import path from 'path'

// TC-001: valid epub path accepted
// TC-002: path outside allowed dirs → ForbiddenPathError
// TC-003: file size > 500MB → FileTooLargeError
// TC-004: no matching parser → UnsupportedFormatError
// TC-005: repo.books.save called after successful parse

vi.mock('fs/promises')

function makeChapters(): Chapter[] {
  return [
    {
      index: 0,
      title: 'Chapter 1',
      chunks: [
        { chapterIndex: 0, offset: 0, text: 'Fear is the mind-killer.' },
        { chapterIndex: 0, offset: 25, text: 'Fear is the little-death.' }
      ]
    },
    {
      index: 1,
      title: 'Chapter 2',
      chunks: [
        { chapterIndex: 1, offset: 0, text: 'A beginning is the time' },
        { chapterIndex: 1, offset: 23, text: 'for taking the most delicate care.' }
      ]
    }
  ]
}

function makeParser(canParse = true, chapters: Chapter[] = makeChapters()): BookParserStrategy {
  return {
    canParse: vi.fn(() => canParse),
    parse: vi.fn(() => Promise.resolve({
      title: 'Test Book',
      author: 'Author',
      chapters,
      coverPath: undefined,
      totalChapters: chapters.length
    }))
  }
}

function makeRepo(initialBook: Book | null = null): Repository {
  let storedBook = initialBook

  return {
    books: {
      findById: vi.fn(() => storedBook),
      findAll: vi.fn(() => (storedBook ? [storedBook] : [])),
      save: vi.fn((book: Book) => {
        storedBook = book
      }),
      delete: vi.fn(() => {
        storedBook = null
      })
    },
    positions: { findById: vi.fn(() => null), findAll: vi.fn(() => []), save: vi.fn(), delete: vi.fn(), findByBookId: vi.fn(() => null) },
    getSetting: vi.fn(() => null),
    setSetting: vi.fn()
  } as unknown as Repository
}

describe('LibraryService', () => {
  it('TC-001: accepts a valid epub in an allowed dir', async () => {
    vi.mocked(fsPromises.stat).mockResolvedValue({ size: 1024 * 1024 } as Stats)
    const svc = new LibraryService([makeParser()], makeRepo(), [path.resolve('/tmp')])
    const book = await svc.importBook(path.resolve('/tmp/book.epub'))
    expect(book.format).toBe('epub')
  })

  it('TC-002: rejects path outside allowed dirs', async () => {
    vi.mocked(fsPromises.stat).mockResolvedValue({ size: 100 } as Stats)
    const svc = new LibraryService([makeParser()], makeRepo(), [path.resolve('/allowed')])
    await expect(svc.importBook('/etc/passwd')).rejects.toBeInstanceOf(ForbiddenPathError)
  })

  it('TC-003: rejects file over 500 MB', async () => {
    vi.mocked(fsPromises.stat).mockResolvedValue({ size: 600 * 1024 * 1024 } as Stats)
    const svc = new LibraryService([makeParser()], makeRepo(), [path.resolve('/tmp')])
    await expect(svc.importBook('/tmp/big.epub')).rejects.toBeInstanceOf(FileTooLargeError)
  })

  it('TC-004: throws UnsupportedFormatError when no parser matches', async () => {
    vi.mocked(fsPromises.stat).mockResolvedValue({ size: 100 } as Stats)
    const svc = new LibraryService([makeParser(false)], makeRepo(), [path.resolve('/tmp')])
    await expect(svc.importBook('/tmp/book.xyz')).rejects.toBeInstanceOf(UnsupportedFormatError)
  })

  it('TC-005: saves book to repository after parse', async () => {
    vi.mocked(fsPromises.stat).mockResolvedValue({ size: 100 } as Stats)
    const repo = makeRepo()
    const svc = new LibraryService([makeParser()], repo, [path.resolve('/tmp')])
    await svc.importBook('/tmp/book.epub')
    expect(repo.books.save).toHaveBeenCalledTimes(1)
  })

  it('TC-006: returns chapter content from a freshly imported book', async () => {
    vi.mocked(fsPromises.stat).mockResolvedValue({ size: 100 } as Stats)
    const parser = makeParser()
    const repo = makeRepo()
    const svc = new LibraryService([parser], repo, [path.resolve('/tmp')])

    const book = await svc.importBook('/tmp/book.epub')
    const chapter = await svc.getChapterContent(book.id, 0)

    expect(chapter).toEqual({
      chapterIndex: 0,
      title: 'Chapter 1',
      text: 'Fear is the mind-killer. Fear is the little-death.',
      totalChapters: 2
    })
    expect(parser.parse).toHaveBeenCalledTimes(1)
  })

  it('TC-007: reparses and caches chapter content for persisted books', async () => {
    vi.mocked(fsPromises.stat).mockResolvedValue({ size: 100 } as Stats)
    const parser = makeParser()
    const persistedBook: Book = {
      id: 'persisted-book',
      title: 'Persisted',
      author: 'Author',
      filePath: '/tmp/persisted.epub',
      coverPath: undefined,
      format: 'epub',
      epubCachePath: undefined,
      totalChapters: 2,
      importedAt: '2026-04-14T00:00:00.000Z'
    }
    const repo = makeRepo(persistedBook)
    const svc = new LibraryService([parser], repo, [path.resolve('/tmp')])

    const first = await svc.getChapterContent(persistedBook.id, 1)
    const second = await svc.getChapterContent(persistedBook.id, 1)

    expect(first.text).toBe('A beginning is the time for taking the most delicate care.')
    expect(second.text).toBe(first.text)
    expect(parser.parse).toHaveBeenCalledTimes(1)
  })
})
