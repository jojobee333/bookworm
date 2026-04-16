import type { Book, Chapter, TextChunk } from './bookworm.js'

export interface ParsedBook {
  title: string
  author: string
  chapters: Chapter[]
  coverPath: string | undefined
  totalChapters: number
}

/** Port: every format parser must implement this interface */
export interface BookParserStrategy {
  /** Return true if this parser can handle the given file path */
  canParse(filePath: string): boolean
  /** Parse the file and return structured book content */
  parse(filePath: string): Promise<ParsedBook>
}

/** Port: TTS synthesis engine */
export interface TtsSynthesisResult {
  wavData: Uint8Array
  phonemes?: string
}

export interface ITtsEngine {
  /** Load the model. Must be called before synthesize(). */
  load(): Promise<void>
  /** Synthesize text to an audio buffer */
  synthesize(text: string, options: TtsOptions): Promise<TtsSynthesisResult>
  /** Returns true after load() has completed successfully */
  isReady(): boolean
}

export interface TtsOptions {
  voice: string
  speed: number
  pitch: number
  volume: number
}

/** Port: format converter (e.g. Calibre CLI) */
export interface IFormatConverter {
  /** Convert inputPath to outputFormat, returning the output file path */
  convert(inputPath: string, outputFormat: 'epub'): Promise<string>
  /** Returns true if the converter binary is available on the system */
  isAvailable(): Promise<boolean>
}

/** Port: generic repository */
export interface IRepository<T, ID> {
  findById(id: ID): T | null
  findAll(): T[]
  save(entity: T): void
  delete(id: ID): void
}

export type { Book, Chapter, TextChunk }
