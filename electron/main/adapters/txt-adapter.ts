import path from 'path'
import { readFile } from 'fs/promises'
import type { BookParserStrategy, ParsedBook } from '../../../src/types/ports.js'
import type { Chapter } from '../../../src/types/bookworm.js'
import { paragraphizePlainText, splitIntoChunks } from './text-formatting.js'

const TXT_EXTENSIONS = new Set(['.txt', '.text', '.md'])

export class TxtAdapter implements BookParserStrategy {
  canParse(filePath: string): boolean {
    return TXT_EXTENSIONS.has(path.extname(filePath).toLowerCase())
  }

  async parse(filePath: string): Promise<ParsedBook> {
    const rawText = await readFile(filePath, 'utf-8')
    const text = paragraphizePlainText(rawText)

    const chunks = splitIntoChunks(text, 0)

    const chapters: Chapter[] = [
      {
        index: 0,
        title: path.basename(filePath, path.extname(filePath)),
        chunks
      }
    ]

    return {
      title: path.basename(filePath, path.extname(filePath)),
      author: 'Unknown Author',
      chapters,
      coverPath: undefined,
      totalChapters: 1
    }
  }
}
