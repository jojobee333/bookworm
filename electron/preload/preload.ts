import { contextBridge, ipcRenderer } from 'electron'
import type {
  Book,
  BookChapterContent,
  ReadingPosition,
  Settings,
  TtsAudioEvent,
  TtsErrorEvent,
  TtsPreparationEvent,
  TtsStartOptions,
  WordHighlightEvent,
  ChapterEndEvent,
  IpcResult
} from '../../src/types/bookworm.js'

// Typed window.bookworm API exposed to the renderer via contextBridge
// Security ADR-05: renderer has NO direct Node.js access — every operation is an IPC call
const bookwormApi = {
  library: {
    import: (): Promise<IpcResult<Book | null>> =>
      ipcRenderer.invoke('library:import'),
    list: (): Promise<IpcResult<Book[]>> =>
      ipcRenderer.invoke('library:list'),
    getChapterContent: (bookId: string, chapterIndex: number): Promise<IpcResult<BookChapterContent>> =>
      ipcRenderer.invoke('library:getChapterContent', bookId, chapterIndex),
    remove: (bookId: string): Promise<IpcResult<{ ok: boolean }>> =>
      ipcRenderer.invoke('library:remove', bookId)
  },

  tts: {
    warmup: (): Promise<IpcResult<{ ok: boolean }>> =>
      ipcRenderer.invoke('tts:warmup'),
    prepare: (options: TtsStartOptions, chunkText: string): Promise<IpcResult<{ ok: boolean }>> =>
      ipcRenderer.invoke('tts:prepare', options, chunkText),
    start: (options: TtsStartOptions, chunkText: string): Promise<IpcResult<{ ok: boolean }>> =>
      ipcRenderer.invoke('tts:start', options, chunkText),
    pause: (): Promise<IpcResult<{ ok: boolean }>> =>
      ipcRenderer.invoke('tts:pause'),
    resume: (): Promise<IpcResult<{ ok: boolean }>> =>
      ipcRenderer.invoke('tts:resume'),
    stop: (): Promise<IpcResult<{ ok: boolean }>> =>
      ipcRenderer.invoke('tts:stop'),
    completeChapterPlayback: (chapterIndex: number): Promise<IpcResult<{ ok: boolean }>> =>
      ipcRenderer.invoke('tts:completeChapterPlayback', chapterIndex),
    onWordHighlight: (cb: (event: WordHighlightEvent) => void) => {
      ipcRenderer.on('tts:wordHighlight', (_e, event: WordHighlightEvent) => cb(event))
    },
    onAudioReady: (cb: (event: TtsAudioEvent) => void) => {
      ipcRenderer.on('tts:audioReady', (_e, event: TtsAudioEvent) => cb(event))
    },
    onPreparationProgress: (cb: (event: TtsPreparationEvent) => void) => {
      ipcRenderer.on('tts:preparationProgress', (_e, event: TtsPreparationEvent) => cb(event))
    },
    onError: (cb: (event: TtsErrorEvent) => void) => {
      ipcRenderer.on('tts:error', (_e, event: TtsErrorEvent) => cb(event))
    },
    onChapterEnd: (cb: (event: ChapterEndEvent) => void) => {
      ipcRenderer.on('tts:chapterEnd', (_e, event: ChapterEndEvent) => cb(event))
    },
    removeAllListeners: () => {
      ipcRenderer.removeAllListeners('tts:wordHighlight')
      ipcRenderer.removeAllListeners('tts:audioReady')
      ipcRenderer.removeAllListeners('tts:preparationProgress')
      ipcRenderer.removeAllListeners('tts:error')
      ipcRenderer.removeAllListeners('tts:chapterEnd')
    }
  },

  settings: {
    get: (): Promise<IpcResult<Settings>> =>
      ipcRenderer.invoke('settings:get'),
    set: (partial: Partial<Settings>): Promise<IpcResult<{ ok: boolean }>> =>
      ipcRenderer.invoke('settings:set', partial)
  },

  position: {
    save: (bookId: string, chapterIndex: number, charOffset: number): Promise<IpcResult<{ ok: boolean }>> =>
      ipcRenderer.invoke('position:save', bookId, chapterIndex, charOffset),
    get: (bookId: string): Promise<IpcResult<ReadingPosition | null>> =>
      ipcRenderer.invoke('position:get', bookId)
  }
}

contextBridge.exposeInMainWorld('bookworm', bookwormApi)

// Type augmentation so TypeScript knows about window.bookworm in the renderer
export type BookwormApi = typeof bookwormApi
