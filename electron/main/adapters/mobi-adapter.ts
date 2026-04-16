import path from 'path'
import type { BookParserStrategy, ParsedBook, IFormatConverter } from '../../../src/types/ports.js'
import { EpubAdapter } from './epub-adapter.js'

const MOBI_EXTENSIONS = new Set(['.mobi', '.azw', '.azw3'])

export class MobiAdapter implements BookParserStrategy {
  private readonly converter: IFormatConverter
  private readonly epubAdapter: EpubAdapter

  constructor(converter: IFormatConverter) {
    this.converter = converter
    this.epubAdapter = new EpubAdapter()
  }

  canParse(filePath: string): boolean {
    return MOBI_EXTENSIONS.has(path.extname(filePath).toLowerCase())
  }

  async parse(filePath: string): Promise<ParsedBook> {
    const epubPath = await this.converter.convert(filePath, 'epub')
    return this.epubAdapter.parse(epubPath)
  }
}
