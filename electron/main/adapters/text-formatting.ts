import type { TextChunk } from '../../../src/types/bookworm.js'

const CHUNK_SIZE = 500
const SENTENCE_REGEX = /[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g

export function htmlToFormattedText(html: string): string {
  const structured = renderTablesAsPlainText(
    html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
  )
    .replace(/<\s*thead\b[^>]*>/gi, '')
    .replace(/<\s*\/\s*thead\s*>/gi, '')
    .replace(/<\s*tbody\b[^>]*>/gi, '')
    .replace(/<\s*\/\s*tbody\s*>/gi, '')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\s*li\b[^>]*>/gi, '\n- ')
    .replace(/<\s*\/\s*(p|div|section|article|blockquote|li|ul|ol|h[1-6]|tr|td|table)\s*>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")

  return paragraphizePlainText(structured)
}

function renderTablesAsPlainText(html: string): string {
  return html.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, (tableHtml) => {
    const rows = Array.from(tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi))
      .map((rowMatch) => extractTableRowCells(rowMatch[1] ?? ''))
      .filter((cells) => cells.length > 0)

    if (rows.length === 0) {
      return tableHtml
    }

    const tableText = rows
      .map((cells) => cells.join(' | '))
      .join('\n\n')

    return `\n\n${tableText}\n\n`
  })
}

function extractTableRowCells(rowHtml: string): string[] {
  return Array.from(rowHtml.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi))
    .map((cellMatch) => htmlFragmentToPlainText(cellMatch[1] ?? ''))
    .filter(Boolean)
}

function htmlFragmentToPlainText(fragment: string): string {
  return fragment
    .replace(/<\s*br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

export function paragraphizePlainText(text: string): string {
  const normalized = normalizeExtractedText(text)
  const paragraphs = normalized
    .split(/\n{2,}/)
    .map(paragraph => paragraph.replace(/\n+/g, ' ').replace(/[ ]{2,}/g, ' ').trim())
    .filter(Boolean)

  return paragraphs.join('\n\n')
}

export function splitIntoChunks(text: string, chapterIndex: number): TextChunk[] {
  const paragraphs = paragraphizePlainText(text)
    .split(/\n{2,}/)
    .map(paragraph => paragraph.trim())
    .filter(Boolean)

  const chunks: TextChunk[] = []
  let offset = 0
  let currentParts: string[] = []
  let currentLength = 0

  const pushChunk = () => {
    const chunkText = currentParts.join('\n\n').trim()
    if (!chunkText) return

    chunks.push({ chapterIndex, offset, text: chunkText })
    offset += chunkText.length + 2
    currentParts = []
    currentLength = 0
  }

  for (const paragraph of paragraphs) {
    const paragraphParts = paragraph.length > CHUNK_SIZE ? splitLongParagraph(paragraph) : [paragraph]

    for (const part of paragraphParts) {
      const separatorLength = currentParts.length > 0 ? 2 : 0
      if (currentLength + separatorLength + part.length > CHUNK_SIZE && currentParts.length > 0) {
        pushChunk()
      }

      currentParts.push(part)
      currentLength += (currentParts.length > 1 ? 2 : 0) + part.length
    }
  }

  pushChunk()
  return chunks
}

export function joinChapterChunks(chunks: TextChunk[]): string {
  return paragraphizePlainText(chunks.map(chunk => chunk.text).join(' '))
}

function normalizeExtractedText(text: string): string {
  return text
    .replace(/\u00ad/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/([A-Za-z])-\s*\n\s*([A-Za-z])/g, '$1$2')
    .replace(/[ ]+\n/g, '\n')
    .replace(/\n[ ]+/g, '\n')
    .replace(/(\p{L})\s*([-'’])\s*(\p{L})/gu, '$1$2$3')
    .replace(/\b(\p{L}+)\s+(n't|['’](?:ll|re|ve|d|m|s))\b/gu, '$1$2')
    .replace(/\s+([,.;:!?%])/g, '$1')
    .replace(/([([{"“‘])\s+/g, '$1')
    .replace(/\s+([)\]}"”’])/g, '$1')
    .replace(/[ ]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function splitLongParagraph(paragraph: string): string[] {
  const sentences = paragraph.match(SENTENCE_REGEX) ?? [paragraph]
  const parts: string[] = []
  let current = ''

  for (const sentence of sentences) {
    const normalizedSentence = sentence.trim()
    if (!normalizedSentence) continue

    if (normalizedSentence.length > CHUNK_SIZE) {
      if (current.trim()) {
        parts.push(current.trim())
        current = ''
      }

      for (let index = 0; index < normalizedSentence.length; index += CHUNK_SIZE) {
        parts.push(normalizedSentence.slice(index, index + CHUNK_SIZE).trim())
      }
      continue
    }

    const next = current ? `${current} ${normalizedSentence}` : normalizedSentence
    if (next.length > CHUNK_SIZE && current) {
      parts.push(current.trim())
      current = normalizedSentence
    } else {
      current = next
    }
  }

  if (current.trim()) {
    parts.push(current.trim())
  }

  return parts
}