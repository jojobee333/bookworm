import { describe, it, expect, vi, beforeEach } from 'vitest'
import { LibraryService } from '../../electron/main/library-service.js'
import type { BookParserStrategy } from '../../src/types/ports.js'
import type { Repository } from '../../electron/main/repository.js'
import * as fsPromises from 'fs/promises'
import type { Stats } from 'fs'
import path from 'path'

// TC-035: LibraryService + ParserFactory wired together: epub flows end-to-end
// TC-036: Two distinct books get different IDs
// TC-037: listBooks returns saved books from repo

vi.mock('fs/promises')

function makeParser(ext: string): BookParserStrategy {
  return {
    canParse: vi.fn((fp: string) => fp.endsWith(ext)),
    parse: vi.fn((_fp: string) => Promise.resolve({
      title: 'Parsed Title',
      author: 'Parsed Author',
      chapters: [{ index: 0, title: 'Chapter 1', chunks: [{ chapterIndex: 0, offset: 0, text: 'Hello world' }] }],
      coverPath: undefined,
      totalChapters: 1
    }))
  }
}

function makeRepo(): Repository {
  const store: import('../../src/types/bookworm.js').Book[] = []
  return {
    books: {
      findById: vi.fn((id: string) => store.find(b => b.id === id) ?? null),
      findAll: vi.fn(() => [...store]),
      save: vi.fn((b: import('../../src/types/bookworm.js').Book) => { store.push(b) }),
      delete: vi.fn((id: string) => { const i = store.findIndex(b => b.id === id); if (i >= 0) store.splice(i, 1) })
    },
    positions: {
      findById: vi.fn(() => null),
      findAll: vi.fn(() => []),
      save: vi.fn(),
      delete: vi.fn(),
      findByBookId: vi.fn(() => null)
    },
    getSetting: vi.fn(() => null),
    setSetting: vi.fn()
  } as unknown as Repository
}

describe('LibraryService + ParserFactory integration', () => {
  let svc: LibraryService
  let repo: ReturnType<typeof makeRepo>

  beforeEach(() => {
    vi.mocked(fsPromises.stat).mockResolvedValue({ size: 1024 } as Stats)
    repo = makeRepo()
    const parsers = [makeParser('.epub'), makeParser('.pdf')]
    svc = new LibraryService(parsers, repo, [path.resolve('/tmp')])
  })

  it('TC-035: epub flows end-to-end through service and factory', async () => {
    const book = await svc.importBook('/tmp/test.epub')
    expect(book.title).toBe('Parsed Title')
    expect(book.format).toBe('epub')
  })

  it('TC-036: two imports produce distinct IDs', async () => {
    const b1 = await svc.importBook('/tmp/test1.epub')
    const b2 = await svc.importBook('/tmp/test2.epub')
    expect(b1.id).not.toBe(b2.id)
  })

  it('TC-037: listBooks returns all saved books', async () => {
    await svc.importBook('/tmp/test1.epub')
    await svc.importBook('/tmp/test2.epub')
    expect(svc.listBooks()).toHaveLength(2)
  })
})
