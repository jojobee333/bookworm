// Shared domain types used by both the main process and the renderer
// via the preload contextBridge. These are the IPC contract.

export interface Book {
  id: string
  title: string
  author: string
  filePath: string
  coverPath: string | undefined
  format: BookFormat
  epubCachePath: string | undefined
  totalChapters: number
  importedAt: string // ISO date string
}

export type BookFormat = 'epub' | 'pdf' | 'txt' | 'mobi' | 'azw' | 'azw3'

export interface Chapter {
  index: number
  title: string
  chunks: TextChunk[]
}

export interface TextChunk {
  chapterIndex: number
  offset: number
  text: string
}

export interface ReadingPosition {
  id: string
  bookId: string
  chapterIndex: number
  charOffset: number
  updatedAt: string
}

export interface Bookmark {
  id: string
  bookId: string
  chapterIndex: number
  charOffset: number
  label: string
  createdAt: string
}

export interface Settings {
  voice: string
  speed: number  // 0.5 – 2.0
  pitch: number  // 0.5 – 2.0
  volume: number // 0.0 – 1.0
  theme: 'light' | 'dark' | 'system'
}

export const DEFAULT_SETTINGS: Settings = {
  voice: 'af_heart',
  speed: 1.0,
  pitch: 1.0,
  volume: 1.0,
  theme: 'system'
}

export interface TtsStartOptions {
  bookId: string
  chapterIndex: number
  charOffset: number
  playbackToken?: string
  voice: string
  speed: number
  pitch: number
  volume: number
}

export interface WordHighlightEvent {
  charOffset: number
  length: number
}

export interface WordTiming {
  startMs: number
  endMs: number
  charOffset: number
  length: number
}

export interface ChapterEndEvent {
  chapterIndex: number
}

export interface TtsAudioEvent {
  wavData: Uint8Array
  mimeType: 'audio/wav'
  chapterIndex: number
  playbackToken: string
  charOffset: number
  length: number
  isLastSegment: boolean
  wordTimings?: WordTiming[]
}

export interface TtsPreparationEvent {
  chapterIndex: number
  playbackToken: string
  preparedSegments: number
  totalSegments: number
  bufferedSegments: number
  preparedDurationMs: number
  minimumBufferMs: number
  readyToPlay: boolean
}

export interface TtsErrorEvent {
  message: string
}

export interface BookChapterContent {
  chapterIndex: number
  title: string
  text: string
  totalChapters: number
}

// Tagged result type — every IPC handler returns one of these
export type IpcResult<T> = T | { error: string }

export function isIpcError(result: IpcResult<unknown>): result is { error: string } {
  return typeof result === 'object' && result !== null && 'error' in result
}

// Domain error types
export class ForbiddenPathError extends Error {
  constructor(path: string) {
    super(`Access denied: path is outside the allowed import directories: ${path}`)
    this.name = 'ForbiddenPathError'
  }
}

export class FileTooLargeError extends Error {
  constructor(path: string, sizeBytes: number, limitBytes: number) {
    super(`File too large: ${path} is ${sizeBytes} bytes (limit: ${limitBytes} bytes)`)
    this.name = 'FileTooLargeError'
  }
}

export class UnsupportedFormatError extends Error {
  constructor(ext: string) {
    super(`Unsupported file format: ${ext}`)
    this.name = 'UnsupportedFormatError'
  }
}

export class ConversionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConversionError'
  }
}

export class InvalidPathError extends Error {
  constructor(path: string) {
    super(`Invalid or unsafe path: ${path}`)
    this.name = 'InvalidPathError'
  }
}

export class ParseError extends Error {
  constructor(format: string, cause: string) {
    super(`Failed to parse ${format} file: ${cause}`)
    this.name = 'ParseError'
  }
}
