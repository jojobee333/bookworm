import type { ITtsEngine, TtsOptions } from '../../src/types/ports.js'
import type { TtsStartOptions, WordHighlightEvent, ChapterEndEvent, TtsAudioEvent, TtsPreparationEvent, WordTiming } from '../../src/types/bookworm.js'

type TtsEventHandler<T> = (event: T) => void

interface SynthesisSegment {
  text: string
  charOffset: number
}

interface PreparedAudioSegment extends SynthesisSegment {
  index: number
  wavData: Uint8Array
  audioDurationMs: number
  synthesisTimeMs: number
  isLastSegment: boolean
  wordTimings: WordTiming[]
}

interface PreparationEntry {
  key: string
  chapterIndex: number
  preparedSegments: Array<PreparedAudioSegment | undefined>
  preparedDurationMs: number
  totalEstimatedDurationMs: number
  averageSynthesisRatio: number
  measuredSegments: number
  status: 'preparing' | 'ready' | 'error'
  errorMessage: string | null
  subscribers: Set<() => void>
  lastAccessedAt: number
}

const MAX_PREPARED_ENTRIES = 2
const MIN_START_BUFFER_MS = 2_500
const MAX_START_BUFFER_MS = 45_000
const INITIAL_SEGMENT_TARGET_CHARS = 220
const INITIAL_SEGMENT_MAX_CHARS = 320
const INITIAL_SEGMENT_MIN_CHARS = 120
const TARGET_SEGMENT_CHARS = 720
const MAX_SEGMENT_CHARS = 960
const MIN_SEGMENT_CHARS = 320

export class TtsService {
  private readonly engine: ITtsEngine
  private playing = false
  private paused = false
  private sessionId = 0
  private readonly preparationCache = new Map<string, PreparationEntry>()
  private activePlaybackCleanup: (() => void) | null = null
  private synthesisQueue: Promise<void> = Promise.resolve()

  private wordHighlightHandlers: TtsEventHandler<WordHighlightEvent>[] = []
  private chapterEndHandlers: TtsEventHandler<ChapterEndEvent>[] = []
  private audioHandlers: TtsEventHandler<TtsAudioEvent>[] = []
  private preparationHandlers: TtsEventHandler<TtsPreparationEvent>[] = []
  private errorHandlers: TtsEventHandler<{ message: string }>[] = []

  constructor(engine: ITtsEngine) {
    this.engine = engine
  }

  async warmup(): Promise<void> {
    await this.ensureEngineLoaded()
  }

  async prepare(options: TtsStartOptions, chunkText: string): Promise<void> {
    await this.ensureEngineLoaded()

    const ttsOptions: TtsOptions = {
      voice: options.voice,
      speed: options.speed,
      pitch: options.pitch,
      volume: options.volume
    }

    this.ensurePreparation(options, chunkText, ttsOptions)
  }

  async start(options: TtsStartOptions, chunkText: string): Promise<void> {
    await this.ensureEngineLoaded()

    this.sessionId += 1
    this.detachPlaybackListener()
    this.playing = true
    this.paused = false
    const activeSessionId = this.sessionId

    const ttsOptions: TtsOptions = {
      voice: options.voice,
      speed: options.speed,
      pitch: options.pitch,
      volume: options.volume
    }

    const entry = this.ensurePreparation(options, chunkText, ttsOptions)
    let nextEmitIndex = 0
    let playbackUnlocked = entry.status === 'ready' || entry.preparedDurationMs >= calculateMinimumStartBufferMs(entry)

    const emitReadySegments = () => {
      if (activeSessionId !== this.sessionId) {
        return
      }

      if (entry.status === 'error') {
        this.playing = false
        this.errorHandlers.forEach(handler => handler({ message: entry.errorMessage ?? 'Narration preparation failed' }))
        this.detachPlaybackListener()
        return
      }

      if (!playbackUnlocked && (entry.status === 'ready' || entry.preparedDurationMs >= calculateMinimumStartBufferMs(entry))) {
        playbackUnlocked = true
      }

      this.notifyPreparationProgressHandlers(entry, options.chapterIndex, options.playbackToken ?? '', nextEmitIndex, playbackUnlocked)

      if (!playbackUnlocked) {
        return
      }

      while (nextEmitIndex < entry.preparedSegments.length) {
        const preparedSegment = entry.preparedSegments[nextEmitIndex]
        if (!preparedSegment) {
          break
        }

        this.emitPreparedSegment(preparedSegment, options.chapterIndex, options.playbackToken ?? '')
        nextEmitIndex += 1
      }

      if (entry.status === 'ready' && nextEmitIndex >= entry.preparedSegments.length) {
        this.detachPlaybackListener()
      }
    }

    const subscriber = () => {
      emitReadySegments()
    }

    entry.subscribers.add(subscriber)
    this.activePlaybackCleanup = () => {
      entry.subscribers.delete(subscriber)
      if (this.activePlaybackCleanup) {
        this.activePlaybackCleanup = null
      }
    }

    emitReadySegments()
  }

  pause(): void {
    if (this.playing) {
      this.paused = true
      this.playing = false
    }
  }

  resume(): void {
    if (this.paused) {
      this.paused = false
      this.playing = true
    }
  }

  stop(): void {
    this.sessionId += 1
    this.detachPlaybackListener()
    this.playing = false
    this.paused = false
  }

  isPlaying(): boolean {
    return this.playing
  }

  isPaused(): boolean {
    return this.paused
  }

  onWordHighlight(handler: TtsEventHandler<WordHighlightEvent>): void {
    this.wordHighlightHandlers.push(handler)
  }

  onChapterEnd(handler: TtsEventHandler<ChapterEndEvent>): void {
    this.chapterEndHandlers.push(handler)
  }

  notifyChapterPlaybackEnded(chapterIndex: number): void {
    this.chapterEndHandlers.forEach(handler => handler({ chapterIndex }))
  }

  onAudioReady(handler: TtsEventHandler<TtsAudioEvent>): void {
    this.audioHandlers.push(handler)
  }

  onPreparationProgress(handler: TtsEventHandler<TtsPreparationEvent>): void {
    this.preparationHandlers.push(handler)
  }

  onError(handler: TtsEventHandler<{ message: string }>): void {
    this.errorHandlers.push(handler)
  }

  removeAllListeners(): void {
    this.wordHighlightHandlers = []
    this.chapterEndHandlers = []
    this.audioHandlers = []
    this.preparationHandlers = []
    this.errorHandlers = []
  }

  private async ensureEngineLoaded(): Promise<void> {
    if (!this.engine.isReady()) {
      await this.engine.load()
    }
  }

  private ensurePreparation(
    options: TtsStartOptions,
    chunkText: string,
    ttsOptions: TtsOptions
  ): PreparationEntry {
    const key = createPreparationKey(options, chunkText)
    const existingEntry = this.preparationCache.get(key)
    if (existingEntry) {
      existingEntry.lastAccessedAt = Date.now()
      return existingEntry
    }

    const segments = splitTextForSynthesis(chunkText, options.charOffset)
    const entry: PreparationEntry = {
      key,
      chapterIndex: options.chapterIndex,
      preparedSegments: new Array(segments.length),
      preparedDurationMs: 0,
      totalEstimatedDurationMs: segments.reduce((totalDuration, segment) => totalDuration + estimateSegmentDurationMs(segment.text, ttsOptions.speed), 0),
      averageSynthesisRatio: 1,
      measuredSegments: 0,
      status: 'preparing',
      errorMessage: null,
      subscribers: new Set(),
      lastAccessedAt: Date.now()
    }

    this.preparationCache.set(key, entry)
    this.trimPreparationCache(key)

    void this.populatePreparation(entry, segments, ttsOptions)

    return entry
  }

  private async populatePreparation(
    entry: PreparationEntry,
    segments: SynthesisSegment[],
    ttsOptions: TtsOptions
  ): Promise<void> {
    try {
      for (const [index, segment] of segments.entries()) {
        if (!this.preparationCache.has(entry.key)) {
          return
        }

        const synthesisStartedAt = Date.now()
        const synthesisResult = await this.enqueueSynthesis(() => this.engine.synthesize(segment.text, ttsOptions))
        const synthesisTimeMs = Math.max(1, Date.now() - synthesisStartedAt)

        if (!this.preparationCache.has(entry.key)) {
          return
        }

        const audioDurationMs = getWavDurationMs(synthesisResult.wavData)
          ?? estimateSegmentDurationMs(segment.text, ttsOptions.speed)
        entry.averageSynthesisRatio = (
          (entry.averageSynthesisRatio * entry.measuredSegments)
          + (synthesisTimeMs / Math.max(1, audioDurationMs))
        ) / (entry.measuredSegments + 1)
        entry.measuredSegments += 1

        entry.preparedSegments[index] = {
          ...segment,
          index,
          wavData: synthesisResult.wavData,
          audioDurationMs,
          synthesisTimeMs,
          isLastSegment: index === segments.length - 1,
          wordTimings: buildWordTimings(segment.text, segment.charOffset, synthesisResult.phonemes, audioDurationMs)
        }
        entry.preparedDurationMs += entry.preparedSegments[index]?.audioDurationMs ?? 0
        entry.lastAccessedAt = Date.now()
        this.notifyPreparationSubscribers(entry)
      }

      entry.status = 'ready'
      this.notifyPreparationSubscribers(entry)
    } catch (err) {
      entry.status = 'error'
      entry.errorMessage = String(err)
      this.notifyPreparationSubscribers(entry)
    }
  }

  private detachPlaybackListener(): void {
    if (this.activePlaybackCleanup) {
      this.activePlaybackCleanup()
      this.activePlaybackCleanup = null
    }
  }

  private notifyPreparationSubscribers(entry: PreparationEntry): void {
    entry.subscribers.forEach(subscriber => subscriber())
  }

  private notifyPreparationProgressHandlers(
    entry: PreparationEntry,
    chapterIndex: number,
    playbackToken: string,
    emittedSegments: number,
    playbackUnlocked: boolean
  ): void {
    const preparedSegments = countPreparedSegments(entry)

    this.preparationHandlers.forEach(handler => handler({
      chapterIndex,
      playbackToken,
      preparedSegments,
      totalSegments: entry.preparedSegments.length,
      bufferedSegments: Math.max(0, preparedSegments - emittedSegments),
      preparedDurationMs: entry.preparedDurationMs,
      minimumBufferMs: calculateMinimumStartBufferMs(entry),
      readyToPlay: playbackUnlocked || entry.status === 'ready'
    }))
  }

  private trimPreparationCache(activeKey: string): void {
    while (this.preparationCache.size > MAX_PREPARED_ENTRIES) {
      const evictableEntries = Array.from(this.preparationCache.values())
        .filter(entry => entry.key !== activeKey)
        .sort((left, right) => left.lastAccessedAt - right.lastAccessedAt)

      const entryToRemove = evictableEntries[0]
      if (!entryToRemove) {
        return
      }

      this.preparationCache.delete(entryToRemove.key)
    }
  }

  private enqueueSynthesis<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.synthesisQueue = this.synthesisQueue
        .then(async () => {
          try {
            resolve(await task())
          } catch (err) {
            reject(err)
          }
        })
        .catch(() => undefined)
    })
  }

  private emitPreparedSegment(segment: PreparedAudioSegment, chapterIndex: number, playbackToken: string): void {
    this.audioHandlers.forEach(handler => handler({
      wavData: segment.wavData,
      mimeType: 'audio/wav',
      chapterIndex,
      playbackToken,
      charOffset: segment.charOffset,
      length: segment.text.length,
      isLastSegment: segment.isLastSegment,
      wordTimings: segment.wordTimings
    }))
    this.wordHighlightHandlers.forEach(handler =>
      handler({ charOffset: segment.charOffset, length: segment.text.length })
    )
  }
}

function createPreparationKey(options: TtsStartOptions, chunkText: string): string {
  return [
    options.bookId,
    options.chapterIndex,
    options.charOffset,
    options.voice,
    options.speed,
    options.pitch,
    chunkText
  ].join('::')
}

function estimateSegmentDurationMs(text: string, speed: number): number {
  const words = Math.max(1, text.trim().split(/\s+/).length)
  const wordsPerMinute = Math.max(90, 170 * Math.max(speed, 0.5))
  return Math.round((words / wordsPerMinute) * 60_000)
}

function countPreparedSegments(entry: PreparationEntry): number {
  return entry.preparedSegments.reduce((count, segment) => segment ? count + 1 : count, 0)
}

function calculateMinimumStartBufferMs(entry: PreparationEntry): number {
  const firstPreparedSegment = entry.preparedSegments.find(segment => segment !== undefined)
  if (!firstPreparedSegment) {
    return MIN_START_BUFFER_MS
  }

  const baseBufferMs = Math.max(MIN_START_BUFFER_MS, firstPreparedSegment.audioDurationMs * 2)
  if (entry.measuredSegments === 0) {
    return Math.min(entry.totalEstimatedDurationMs, Math.min(MAX_START_BUFFER_MS, baseBufferMs))
  }

  const synthesisRatio = entry.averageSynthesisRatio
  const multiplier = synthesisRatio > 1.6
    ? 5
    : synthesisRatio > 1.3
      ? 4
      : synthesisRatio > 1.1
        ? 3
        : synthesisRatio > 0.95
          ? 2
          : 1

  return Math.min(
    entry.totalEstimatedDurationMs,
    Math.min(MAX_START_BUFFER_MS, Math.max(baseBufferMs, Math.round(baseBufferMs * multiplier)))
  )
}

function getWavDurationMs(wavData: Uint8Array): number | null {
  if (wavData.byteLength < 44) {
    return null
  }

  const view = new DataView(wavData.buffer, wavData.byteOffset, wavData.byteLength)
  const riffHeader = String.fromCharCode(...wavData.slice(0, 4))
  const waveHeader = String.fromCharCode(...wavData.slice(8, 12))
  if (riffHeader !== 'RIFF' || waveHeader !== 'WAVE') {
    return null
  }

  const byteRate = view.getUint32(28, true)
  const dataSize = view.getUint32(40, true)
  if (byteRate <= 0 || dataSize <= 0) {
    return null
  }

  return Math.round((dataSize / byteRate) * 1000)
}

function buildWordTimings(
  text: string,
  baseCharOffset: number,
  phonemes: string | undefined,
  audioDurationMs: number
): WordTiming[] {
  const words = Array.from(text.matchAll(/\S+/g)).map(match => ({
    text: match[0],
    charOffset: baseCharOffset + (match.index ?? 0),
    length: match[0].length
  }))

  if (words.length === 0 || audioDurationMs <= 0) {
    return []
  }

  const phonemeGroups = phonemes?.trim().split(/\s+/).filter(Boolean) ?? []
  const weights = phonemeGroups.length === words.length
    ? phonemeGroups.map((group, index) => measureTimingWeight(words[index]?.text ?? '', group))
    : words.map(word => measureTimingWeight(word.text))

  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0)
  if (totalWeight <= 0) {
    return []
  }

  let cursorMs = 0
  return words.map((word, index) => {
    const weight = weights[index] ?? 1
    const durationMs = index === words.length - 1
      ? Math.max(1, audioDurationMs - cursorMs)
      : Math.max(1, Math.round((weight / totalWeight) * audioDurationMs))

    const startMs = cursorMs
    const endMs = Math.min(audioDurationMs, startMs + durationMs)
    cursorMs = endMs

    return {
      startMs,
      endMs,
      charOffset: word.charOffset,
      length: word.length
    }
  })
}

function measureTimingWeight(word: string, phonemeGroup?: string): number {
  if (phonemeGroup) {
    return Math.max(1, phonemeGroup.replace(/[.ˈˌ‖|]/g, '').length)
  }

  const normalizedWord = word.replace(/[^\p{L}\p{N}'’-]+/gu, '')
  const punctuationPause = /[,:;!?]/.test(word) ? 2 : /[.]/.test(word) ? 3 : 0
  return Math.max(1, normalizedWord.length + punctuationPause)
}

function splitTextForSynthesis(text: string, baseCharOffset: number): SynthesisSegment[] {
  const segments: SynthesisSegment[] = []
  const trimmedText = text.trim()

  if (!trimmedText) {
    return [{ text: '', charOffset: baseCharOffset }]
  }

  let index = 0
  let segmentIndex = 0
  while (index < text.length) {
    while (index < text.length && /\s/.test(text[index] ?? '')) {
      index += 1
    }

    if (index >= text.length) {
      break
    }

    const segmentEnd = findSegmentEnd(text, index, segmentIndex)
    const rawSegment = text.slice(index, segmentEnd)
    const segmentText = rawSegment.trim()

    if (segmentText) {
      segments.push({
        text: segmentText,
        charOffset: baseCharOffset + index
      })
      segmentIndex += 1
    }

    index = segmentEnd
  }

  return segments.length > 0 ? segments : [{ text: trimmedText, charOffset: baseCharOffset }]
}

function findSegmentEnd(text: string, startIndex: number, segmentIndex: number): number {
  const targetChars = segmentIndex === 0 ? INITIAL_SEGMENT_TARGET_CHARS : TARGET_SEGMENT_CHARS
  const maxChars = segmentIndex === 0 ? INITIAL_SEGMENT_MAX_CHARS : MAX_SEGMENT_CHARS
  const minChars = segmentIndex === 0 ? INITIAL_SEGMENT_MIN_CHARS : MIN_SEGMENT_CHARS
  const hardLimit = Math.min(text.length, startIndex + maxChars)
  const targetLimit = Math.min(text.length, startIndex + targetChars)

  if (hardLimit >= text.length) {
    return text.length
  }

  const sentenceBoundary = findLastSentenceBoundary(text, startIndex, hardLimit)
  if (sentenceBoundary !== null && sentenceBoundary - startIndex >= minChars) {
    return sentenceBoundary
  }

  const whitespaceBoundary = text.lastIndexOf(' ', targetLimit)
  if (whitespaceBoundary > startIndex + minChars) {
    return whitespaceBoundary + 1
  }

  return hardLimit
}

function findLastSentenceBoundary(text: string, startIndex: number, endIndex: number): number | null {
  const windowText = text.slice(startIndex, endIndex)
  let boundary: number | null = null

  for (const match of windowText.matchAll(/[.!?]["')\]]?\s+/g)) {
    const matchIndex = match.index ?? 0
    boundary = startIndex + matchIndex + match[0].length
  }

  return boundary
}
