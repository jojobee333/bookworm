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
} from './bookworm.js'

declare global {
  interface Window {
    bookworm: {
      library: {
        import(): Promise<IpcResult<Book | null>>
        list(): Promise<IpcResult<Book[]>>
        getChapterContent(bookId: string, chapterIndex: number): Promise<IpcResult<BookChapterContent>>
        remove(bookId: string): Promise<IpcResult<{ ok: boolean }>>
      }
      tts: {
        warmup(): Promise<IpcResult<{ ok: boolean }>>
        prepare(options: TtsStartOptions, chunkText: string): Promise<IpcResult<{ ok: boolean }>>
        start(options: TtsStartOptions, chunkText: string): Promise<IpcResult<{ ok: boolean }>>
        pause(): Promise<IpcResult<{ ok: boolean }>>
        resume(): Promise<IpcResult<{ ok: boolean }>>
        stop(): Promise<IpcResult<{ ok: boolean }>>
        completeChapterPlayback(chapterIndex: number): Promise<IpcResult<{ ok: boolean }>>
        onWordHighlight(cb: (event: WordHighlightEvent) => void): void
        onAudioReady(cb: (event: TtsAudioEvent) => void): void
        onPreparationProgress(cb: (event: TtsPreparationEvent) => void): void
        onError(cb: (event: TtsErrorEvent) => void): void
        onChapterEnd(cb: (event: ChapterEndEvent) => void): void
        removeAllListeners(): void
      }
      settings: {
        get(): Promise<IpcResult<Settings>>
        set(partial: Partial<Settings>): Promise<IpcResult<{ ok: boolean }>>
      }
      position: {
        save(bookId: string, chapterIndex: number, charOffset: number): Promise<IpcResult<{ ok: boolean }>>
        get(bookId: string): Promise<IpcResult<ReadingPosition | null>>
      }
    }
  }
}

export {}
