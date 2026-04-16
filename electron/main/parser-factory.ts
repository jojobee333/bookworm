import path from 'path'
import type { BookParserStrategy, ParsedBook } from '../../src/types/ports.js'
import { UnsupportedFormatError } from '../../src/types/bookworm.js'

export class ParserFactory {
  private readonly parsers: BookParserStrategy[]

  constructor(parsers: BookParserStrategy[]) {
    this.parsers = parsers
  }

  getParser(filePath: string): BookParserStrategy {
    const parser = this.parsers.find(p => p.canParse(filePath))
    if (!parser) {
      throw new UnsupportedFormatError(path.extname(filePath))
    }
    return parser
  }

  async parse(filePath: string): Promise<ParsedBook> {
    return this.getParser(filePath).parse(filePath)
  }
}
