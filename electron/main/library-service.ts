import path from 'path'
import { stat } from 'fs/promises'
import { randomUUID } from 'crypto'
import type { BookParserStrategy, ParsedBook } from '../../src/types/ports.js'
import type { Book, BookChapterContent, ReadingPosition } from '../../src/types/bookworm.js'
import {
  ForbiddenPathError,
  FileTooLargeError,
  UnsupportedFormatError
} from '../../src/types/bookworm.js'
import type { Repository } from './repository.js'
import { joinChapterChunks } from './adapters/text-formatting.js'

type LibraryRepository = Pick<Repository, 'books' | 'positions'>

const MAX_FILE_BYTES = 500 * 1024 * 1024 // 500 MB

export class LibraryService {
  private readonly parsers: BookParserStrategy[]
  private readonly repository: LibraryRepository
  private readonly allowedDirs: string[]
  private readonly parsedBooks = new Map<string, ParsedBook>()

  constructor(
    parsers: BookParserStrategy[],
    repository: LibraryRepository,
    allowedDirs: string[]
  ) {
    this.parsers = parsers
    this.repository = repository
    this.allowedDirs = allowedDirs.map(d => path.resolve(d))
  }

  async importBook(filePath: string): Promise<Book> {
    return this.importBookInternal(filePath, false)
  }

  async importBookFromDialog(filePath: string): Promise<Book> {
    return this.importBookInternal(filePath, true)
  }

  private async importBookInternal(filePath: string, trustedByDialog: boolean): Promise<Book> {
    const resolved = path.resolve(filePath)

    if (!trustedByDialog) {
      const isAllowed = this.allowedDirs.some(dir => resolved.startsWith(dir + path.sep) || resolved === dir)
      if (!isAllowed) {
        throw new ForbiddenPathError(filePath)
      }
    }

    // T-05: enforce file size limit
    const info = await stat(resolved)
    if (info.size > MAX_FILE_BYTES) {
      throw new FileTooLargeError(filePath, info.size, MAX_FILE_BYTES)
    }

    const parser = this.parsers.find(p => p.canParse(resolved))
    if (!parser) {
      throw new UnsupportedFormatError(path.extname(resolved))
    }

    const parsed = await parser.parse(resolved)

    const book: Book = {
      id: randomUUID(),
      title: parsed.title,
      author: parsed.author,
      filePath: resolved,
      coverPath: parsed.coverPath,
      format: path.extname(resolved).replace('.', '').toLowerCase() as Book['format'],
      epubCachePath: undefined,
      totalChapters: parsed.totalChapters,
      importedAt: new Date().toISOString()
    }

    this.parsedBooks.set(book.id, parsed)
    this.repository.books.save(book)
    return book
  }

  listBooks(): Book[] {
    return this.repository.books.findAll()
  }

  removeBook(bookId: string): void {
    this.repository.books.delete(bookId)
  }

  getBook(bookId: string): Book | null {
    return this.repository.books.findById(bookId)
  }

  async getChapterContent(bookId: string, chapterIndex: number): Promise<BookChapterContent> {
    const book = this.repository.books.findById(bookId)
    if (!book) {
      throw new Error('Book not found')
    }

    const parsed = await this.getParsedBook(book)
    const clampedIndex = Math.max(0, Math.min(chapterIndex, parsed.chapters.length - 1))
    const chapter = parsed.chapters[clampedIndex]

    if (!chapter) {
      throw new Error('Chapter not found')
    }

    return {
      chapterIndex: clampedIndex,
      title: chapter.title,
      text: joinChapterChunks(chapter.chunks),
      totalChapters: parsed.totalChapters
    }
  }

  savePosition(bookId: string, chapterIndex: number, charOffset: number): void {
    const existing = this.repository.positions.findByBookId(bookId)
    const pos: ReadingPosition = {
      id: existing?.id ?? randomUUID(),
      bookId,
      chapterIndex,
      charOffset,
      updatedAt: new Date().toISOString()
    }
    this.repository.positions.save(pos)
  }

  getPosition(bookId: string): ReadingPosition | null {
    return this.repository.positions.findByBookId(bookId)
  }

  private async getParsedBook(book: Book): Promise<ParsedBook> {
    const cached = this.parsedBooks.get(book.id)
    if (cached) {
      return cached
    }

    const parser = this.parsers.find(candidate => candidate.canParse(book.filePath))
    if (!parser) {
      throw new UnsupportedFormatError(path.extname(book.filePath))
    }

    const parsed = await parser.parse(book.filePath)
    this.parsedBooks.set(book.id, parsed)
    return parsed
  }
}
