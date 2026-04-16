import { describe, it, expect, vi } from 'vitest'

vi.mock('epub2', async () => {
  const { EventEmitter } = await import('events')

  class MockEPub extends EventEmitter {
    metadata = {
      title: 'Mock EPUB',
      creator: 'Test Author'
    }

    flow = [{ id: 'chapter-1', title: 'Chapter 1' }]

    manifest = {}

    constructor(public readonly filePath: string) {
      super()
    }

    parse(): void {
      queueMicrotask(() => this.emit('end'))
    }

    getChapter(_chapterId: string, callback: (err: Error | null, text: string) => void): void {
      callback(null, '<p>Hello from EPUB.</p>')
    }
  }

  return {
    EPub: MockEPub,
    default: MockEPub
  }
})

import { EpubAdapter } from '../../electron/main/adapters/epub-adapter.js'

describe('EpubAdapter', () => {
  it('parses EPUB files using the exported EPub constructor', async () => {
    const adapter = new EpubAdapter()

    const parsed = await adapter.parse('C:/Books/mock.epub')

    expect(parsed.title).toBe('Mock EPUB')
    expect(parsed.author).toBe('Test Author')
    expect(parsed.chapters).toHaveLength(1)
    expect(parsed.chapters[0]?.chunks[0]?.text).toContain('Hello from EPUB.')
  })
})