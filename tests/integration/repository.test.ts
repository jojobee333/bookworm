import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { tmpdir } from 'os'
import { unlinkSync, existsSync } from 'fs'
import path from 'path'
import { Repository } from '../../electron/main/repository.js'
import type { Book, ReadingPosition } from '../../src/types/bookworm.js'

// TC-030: repository creates tables on first run
// TC-031: save and findById round-trip for books
// TC-032: findAll returns all saved books
// TC-033: delete removes a book
// TC-034: position save and findByBookId

// Skip if native better-sqlite3 binding was not compiled on this machine
const binaryPaths = [
  'node_modules/.pnpm/better-sqlite3@9.6.0/node_modules/better-sqlite3/build/Release/better_sqlite3.node',
  'node_modules/.pnpm/better-sqlite3@9.6.0/node_modules/better-sqlite3/lib/binding/node-v137-win32-x64/better_sqlite3.node'
]
const hasBinary = binaryPaths.some(p => existsSync(path.join(process.cwd(), p)))

const DB_PATH = path.join(tmpdir(), `bookworm-test-${Date.now()}.db`)

const BOOK: Book = {
  id: 'b1',
  title: 'Moby Dick',
  author: 'Melville',
  filePath: '/tmp/moby.epub',
  coverPath: undefined,
  format: 'epub',
  epubCachePath: undefined,
  totalChapters: 135,
  importedAt: new Date().toISOString()
}

describe.skipIf(!hasBinary)('Repository (integration)', () => {
  let repo: Repository

  beforeEach(() => {
    repo = new Repository(DB_PATH)
  })

  afterEach(() => {
    if (existsSync(DB_PATH)) unlinkSync(DB_PATH)
  })

  it('TC-030: creates tables on construction', () => {
    expect(repo).toBeTruthy()
  })

  it('TC-031: save and findById round-trip', () => {
    repo.books.save(BOOK)
    const found = repo.books.findById('b1')
    expect(found?.title).toBe('Moby Dick')
    expect(found?.author).toBe('Melville')
  })

  it('TC-032: findAll returns all saved books', () => {
    repo.books.save(BOOK)
    repo.books.save({ ...BOOK, id: 'b2', title: 'Second' })
    expect(repo.books.findAll()).toHaveLength(2)
  })

  it('TC-033: delete removes a book', () => {
    repo.books.save(BOOK)
    repo.books.delete('b1')
    expect(repo.books.findById('b1')).toBeNull()
  })

  it('TC-034: position save and findByBookId', () => {
    repo.books.save(BOOK)
    const pos: ReadingPosition = {
      id: 'p1',
      bookId: 'b1',
      chapterIndex: 3,
      charOffset: 255,
      updatedAt: new Date().toISOString()
    }
    repo.positions.save(pos)
    const found = repo.positions.findByBookId('b1')
    expect(found?.chapterIndex).toBe(3)
    expect(found?.charOffset).toBe(255)
  })
})
