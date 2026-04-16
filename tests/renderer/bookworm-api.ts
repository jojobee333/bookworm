import { vi } from 'vitest'
import { DEFAULT_SETTINGS, type Book, type BookChapterContent, type ChapterEndEvent, type TtsAudioEvent, type TtsErrorEvent, type TtsPreparationEvent, type WordHighlightEvent } from '../../src/types/bookworm.js'

type RendererBookwormApi = Window['bookworm']

type BookwormOverrides = Partial<{
  library: Partial<Window['bookworm']['library']>
  tts: Partial<Window['bookworm']['tts']>
  settings: Partial<Window['bookworm']['settings']>
  position: Partial<Window['bookworm']['position']>
}>

export const sampleBook: Book = {
  id: 'book-1',
  title: 'Dune',
  author: 'Frank Herbert',
  filePath: 'C:/Books/dune.epub',
  coverPath: undefined,
  format: 'epub',
  epubCachePath: undefined,
  totalChapters: 12,
  importedAt: '2026-04-14T00:00:00.000Z'
}

export const sampleChapter: BookChapterContent = {
  chapterIndex: 0,
  title: 'Chapter 1',
  text: 'Fear is the mind-killer.',
  totalChapters: sampleBook.totalChapters
}

export const sampleNextChapter: BookChapterContent = {
  chapterIndex: 1,
  title: 'Chapter 2',
  text: 'Muad\'Dib learned rapidly because his first training was in how to learn.',
  totalChapters: sampleBook.totalChapters
}

export type TestBookwormApi = RendererBookwormApi & {
  emitAudioReady(event: TtsAudioEvent): void
  emitPreparationProgress(event: TtsPreparationEvent): void
  emitError(event: TtsErrorEvent): void
  emitWordHighlight(event: WordHighlightEvent): void
  emitChapterEnd(event: ChapterEndEvent): void
}

export function installBookwormApi(overrides: BookwormOverrides = {}): TestBookwormApi {
  const audioReadyListeners: Array<(event: TtsAudioEvent) => void> = []
  const preparationProgressListeners: Array<(event: TtsPreparationEvent) => void> = []
  const errorListeners: Array<(event: TtsErrorEvent) => void> = []
  const wordHighlightListeners: Array<(event: WordHighlightEvent) => void> = []
  const chapterEndListeners: Array<(event: ChapterEndEvent) => void> = []

  const api = {
    library: {
      import: vi.fn(async () => null),
      list: vi.fn(async () => []),
      getChapterContent: vi.fn(async () => sampleChapter),
      remove: vi.fn(async () => ({ ok: true }))
    },
    tts: {
      warmup: vi.fn(async () => ({ ok: true })),
      prepare: vi.fn(async () => ({ ok: true })),
      start: vi.fn(async () => ({ ok: true })),
      pause: vi.fn(async () => ({ ok: true })),
      resume: vi.fn(async () => ({ ok: true })),
      stop: vi.fn(async () => ({ ok: true })),
      completeChapterPlayback: vi.fn(async () => ({ ok: true })),
      onWordHighlight: vi.fn((cb: (event: WordHighlightEvent) => void) => {
        wordHighlightListeners.push(cb)
      }),
      onAudioReady: vi.fn((cb: (event: TtsAudioEvent) => void) => {
        audioReadyListeners.push(cb)
      }),
      onPreparationProgress: vi.fn((cb: (event: TtsPreparationEvent) => void) => {
        preparationProgressListeners.push(cb)
      }),
      onError: vi.fn((cb: (event: TtsErrorEvent) => void) => {
        errorListeners.push(cb)
      }),
      onChapterEnd: vi.fn((cb: (event: ChapterEndEvent) => void) => {
        chapterEndListeners.push(cb)
      }),
      removeAllListeners: vi.fn(() => {
        audioReadyListeners.length = 0
        preparationProgressListeners.length = 0
        errorListeners.length = 0
        wordHighlightListeners.length = 0
        chapterEndListeners.length = 0
      })
    },
    settings: {
      get: vi.fn(async () => DEFAULT_SETTINGS),
      set: vi.fn(async () => ({ ok: true }))
    },
    position: {
      save: vi.fn(async () => ({ ok: true })),
      get: vi.fn(async () => null)
    }
  } satisfies RendererBookwormApi

  const mergedApi = {
    library: { ...api.library, ...overrides.library },
    tts: { ...api.tts, ...overrides.tts },
    settings: { ...api.settings, ...overrides.settings },
    position: { ...api.position, ...overrides.position }
  } satisfies RendererBookwormApi

  const merged: TestBookwormApi = {
    ...mergedApi,
    emitAudioReady(event: TtsAudioEvent) {
      audioReadyListeners.forEach(listener => listener(event))
    },
    emitPreparationProgress(event: TtsPreparationEvent) {
      preparationProgressListeners.forEach(listener => listener(event))
    },
    emitError(event: TtsErrorEvent) {
      errorListeners.forEach(listener => listener(event))
    },
    emitWordHighlight(event: WordHighlightEvent) {
      wordHighlightListeners.forEach(listener => listener(event))
    },
    emitChapterEnd(event: ChapterEndEvent) {
      chapterEndListeners.forEach(listener => listener(event))
    }
  }

  Object.defineProperty(window, 'bookworm', {
    configurable: true,
    value: merged
  })

  return merged
}