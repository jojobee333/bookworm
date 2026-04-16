import { describe, it, expect } from 'vitest'
import { ParserFactory } from '../../electron/main/parser-factory.js'
import type { BookParserStrategy } from '../../src/types/ports.js'
import { UnsupportedFormatError } from '../../src/types/bookworm.js'
import { vi } from 'vitest'

// TC-020: getParser returns correct parser for .epub
// TC-021: getParser returns correct parser for .pdf
// TC-022: getParser throws UnsupportedFormatError for .xyz
// TC-023: parse() delegates to matching parser's parse()

function makeParser(ext: string): BookParserStrategy {
  return {
    canParse: vi.fn((fp: string) => fp.endsWith(ext)),
    parse: vi.fn(() => Promise.resolve({ title: 'T', author: 'A', chapters: [], coverPath: undefined, totalChapters: 0 }))
  }
}

describe('ParserFactory', () => {
  it('TC-020: returns epub parser for .epub file', () => {
    const epub = makeParser('.epub')
    const factory = new ParserFactory([epub, makeParser('.pdf')])
    const parser = factory.getParser('/books/test.epub')
    expect(parser).toBe(epub)
  })

  it('TC-021: returns pdf parser for .pdf file', () => {
    const pdf = makeParser('.pdf')
    const factory = new ParserFactory([makeParser('.epub'), pdf])
    const parser = factory.getParser('/books/test.pdf')
    expect(parser).toBe(pdf)
  })

  it('TC-022: throws UnsupportedFormatError for unknown extension', () => {
    const factory = new ParserFactory([makeParser('.epub')])
    expect(() => factory.getParser('/books/test.xyz')).toThrow(UnsupportedFormatError)
  })

  it('TC-023: parse() calls matching parser.parse()', async () => {
    const epub = makeParser('.epub')
    const factory = new ParserFactory([epub])
    await factory.parse('/books/test.epub')
    expect(epub.parse).toHaveBeenCalledWith('/books/test.epub')
  })
})
