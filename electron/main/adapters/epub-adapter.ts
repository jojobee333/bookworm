import path from 'path'
import { EPub } from 'epub2'
import type { BookParserStrategy, ParsedBook } from '../../../src/types/ports.js'
import type { Chapter } from '../../../src/types/bookworm.js'
import { ParseError } from '../../../src/types/bookworm.js'
import { htmlToFormattedText, splitIntoChunks } from './text-formatting.js'

const EPUB_EXTENSIONS = new Set(['.epub'])

export class EpubAdapter implements BookParserStrategy {
  canParse(filePath: string): boolean {
    return EPUB_EXTENSIONS.has(path.extname(filePath).toLowerCase())
  }

  async parse(filePath: string): Promise<ParsedBook> {
    const epub = new EPub(filePath)

    await new Promise<void>((resolve, reject) => {
      epub.on('end', resolve)
      epub.on('error', reject)
      epub.parse()
    })

    const title = epub.metadata?.title ?? 'Unknown Title'
    const author = epub.metadata?.creator ?? 'Unknown Author'
    const coverPath = epub.metadata?.cover ? await this.extractCover(epub) : undefined

    const chapters: Chapter[] = []
    const flow = epub.flow ?? []

    for (let i = 0; i < flow.length; i++) {
      const item = flow[i]
      const itemId = item?.id
      if (!itemId) continue

      const rawHtml = await new Promise<string>((resolve, reject) => {
        epub.getChapter(itemId, (err, text) => {
          if (err) reject(new ParseError('epub', err.message))
          else resolve(text ?? '')
        })
      })

      const text = htmlToFormattedText(rawHtml)
      if (!text.trim()) continue

      const chunks = splitIntoChunks(text, i)
      chapters.push({ index: i, title: item.title ?? `Chapter ${i + 1}`, chunks })
    }

    return { title, author, chapters, coverPath, totalChapters: chapters.length }
  }

  private async extractCover(epub: EPub): Promise<string | undefined> {
    const coverId = epub.metadata?.cover
    if (!coverId) return undefined
    const item = epub.manifest?.[coverId]
    return item?.href ?? undefined
  }
}
