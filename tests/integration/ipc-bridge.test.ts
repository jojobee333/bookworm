import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BookChapterContent, Settings } from '../../src/types/bookworm.js'

const handlers = new Map<string, (...args: unknown[]) => unknown>()

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
      handlers.set(channel, handler)
    })
  },
  dialog: {
    showOpenDialog: vi.fn(async () => ({ canceled: true, filePaths: [] }))
  }
}))

import { registerIpcHandlers } from '../../electron/main/ipc-bridge.js'

describe('ipc-bridge integration', () => {
  beforeEach(() => {
    handlers.clear()
  })

  it('registers tts:prepare and forwards requests to the TTS service', async () => {
    const libService = {
      importBookFromDialog: vi.fn(),
      listBooks: vi.fn(() => []),
      getChapterContent: vi.fn(),
      removeBook: vi.fn(),
      savePosition: vi.fn(),
      getPosition: vi.fn(() => null)
    }
    const ttsService = {
      prepare: vi.fn(async () => undefined),
      start: vi.fn(async () => undefined),
      pause: vi.fn(),
      resume: vi.fn(),
      stop: vi.fn(),
      notifyChapterPlaybackEnded: vi.fn(),
      onAudioReady: vi.fn(),
      onError: vi.fn(),
      onWordHighlight: vi.fn(),
      onChapterEnd: vi.fn()
    }
    const settingsService = {
      get: vi.fn((): Settings => ({
        voice: 'af_heart',
        speed: 1,
        pitch: 1,
        volume: 1,
        theme: 'system'
      })),
      set: vi.fn()
    }

    registerIpcHandlers(
      libService as never,
      ttsService as never,
      settingsService as never,
      () => null
    )

    const handler = handlers.get('tts:prepare')
    expect(handler).toBeDefined()

    const result = await handler?.({}, {
      bookId: 'book-1',
      chapterIndex: 1,
      charOffset: 12,
      voice: 'af_heart',
      speed: 1,
      pitch: 1,
      volume: 1
    }, 'Litany against fear.')

    expect(ttsService.prepare).toHaveBeenCalledWith(expect.objectContaining({ chapterIndex: 1, charOffset: 12 }), 'Litany against fear.')
    expect(result).toEqual({ ok: true })
  })

  it('registers library:getChapterContent and returns service chapter data', async () => {
    const chapter: BookChapterContent = {
      chapterIndex: 1,
      title: 'Chapter 2',
      text: 'Litany against fear.',
      totalChapters: 12
    }

    const libService = {
      importBookFromDialog: vi.fn(),
      listBooks: vi.fn(() => []),
      getChapterContent: vi.fn(async () => chapter),
      removeBook: vi.fn(),
      savePosition: vi.fn(),
      getPosition: vi.fn(() => null)
    }
    const ttsService = {
      prepare: vi.fn(async () => undefined),
      start: vi.fn(async () => undefined),
      pause: vi.fn(),
      resume: vi.fn(),
      stop: vi.fn(),
      notifyChapterPlaybackEnded: vi.fn(),
      onAudioReady: vi.fn(),
      onError: vi.fn(),
      onWordHighlight: vi.fn(),
      onChapterEnd: vi.fn()
    }
    const settingsService = {
      get: vi.fn((): Settings => ({
        voice: 'af_heart',
        speed: 1,
        pitch: 1,
        volume: 1,
        theme: 'system'
      })),
      set: vi.fn()
    }

    registerIpcHandlers(
      libService as never,
      ttsService as never,
      settingsService as never,
      () => null
    )

    const handler = handlers.get('library:getChapterContent')
    expect(handler).toBeDefined()

    const result = await handler?.({}, 'book-1', 1)
    expect(libService.getChapterContent).toHaveBeenCalledWith('book-1', 1)
    expect(result).toEqual(chapter)
  })

  it('registers tts:completeChapterPlayback and forwards playback completion to the TTS service', async () => {
    const libService = {
      importBookFromDialog: vi.fn(),
      listBooks: vi.fn(() => []),
      getChapterContent: vi.fn(),
      removeBook: vi.fn(),
      savePosition: vi.fn(),
      getPosition: vi.fn(() => null)
    }
    const ttsService = {
      prepare: vi.fn(async () => undefined),
      start: vi.fn(async () => undefined),
      pause: vi.fn(),
      resume: vi.fn(),
      stop: vi.fn(),
      notifyChapterPlaybackEnded: vi.fn(),
      onAudioReady: vi.fn(),
      onError: vi.fn(),
      onWordHighlight: vi.fn(),
      onChapterEnd: vi.fn()
    }
    const settingsService = {
      get: vi.fn((): Settings => ({
        voice: 'af_heart',
        speed: 1,
        pitch: 1,
        volume: 1,
        theme: 'system'
      })),
      set: vi.fn()
    }

    registerIpcHandlers(
      libService as never,
      ttsService as never,
      settingsService as never,
      () => null
    )

    const handler = handlers.get('tts:completeChapterPlayback')
    expect(handler).toBeDefined()

    const result = await handler?.({}, 3)
    expect(ttsService.notifyChapterPlaybackEnded).toHaveBeenCalledWith(3)
    expect(result).toEqual({ ok: true })
  })
})