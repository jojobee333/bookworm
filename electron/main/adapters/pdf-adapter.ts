import path from 'path'
import { readFile } from 'fs/promises'
import type { BookParserStrategy, ParsedBook } from '../../../src/types/ports.js'
import type { Chapter } from '../../../src/types/bookworm.js'
import { ParseError } from '../../../src/types/bookworm.js'
import { paragraphizePlainText, splitIntoChunks } from './text-formatting.js'

const PDF_EXTENSIONS = new Set(['.pdf'])

export class PdfAdapter implements BookParserStrategy {
  canParse(filePath: string): boolean {
    return PDF_EXTENSIONS.has(path.extname(filePath).toLowerCase())
  }

  async parse(filePath: string): Promise<ParsedBook> {
    // pdfjs-dist works in Node with a canvas-less worker
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const data = await readFile(filePath)

    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(data) })
    const pdf = await loadingTask.promise.catch((err: unknown) => {
      throw new ParseError('pdf', String(err))
    })

    const chapters: Chapter[] = []

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum)
      const textContent = await page.getTextContent()
      const pageText = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
      const formattedText = paragraphizePlainText(pageText)

      if (!formattedText) continue

      const chapterIndex = pageNum - 1
      const chunks = splitIntoChunks(formattedText, chapterIndex)
      chapters.push({ index: chapterIndex, title: `Page ${pageNum}`, chunks })
    }

    return {
      title: 'Unknown Title',
      author: 'Unknown Author',
      chapters,
      coverPath: undefined,
      totalChapters: chapters.length
    }
  }

}
