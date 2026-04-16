import React, { useEffect, useRef, useState } from 'react'
import type { Book, BookChapterContent, Settings, TtsAudioEvent, TtsPreparationEvent } from '../types/bookworm.js'
import { isIpcError } from '../types/bookworm.js'
import { PlaybackBar } from '../components/PlaybackBar.js'
import { resolveSegmentProgressOffset } from './reader-progress.js'

interface Props {
  book: Book
}

interface DisplayToken {
  text: string
  wordIndex: number | null
  key: string
  charStart: number
  charEnd: number
}

function buildDisplayParagraphs(text: string): DisplayToken[][] {
  if (!text.trim()) return []

  const paragraphs: DisplayToken[][] = []
  let currentParagraph: DisplayToken[] = []
  let wordIndex = 0

  for (const match of text.matchAll(/\n{2,}|\s+|\S+/g)) {
    const value = match[0]
    const charStart = match.index ?? 0
    const charEnd = charStart + value.length

    if (/^\n{2,}$/.test(value)) {
      if (currentParagraph.length > 0) {
        paragraphs.push(currentParagraph)
        currentParagraph = []
      }
      continue
    }

    if (/^\s+$/.test(value)) {
      currentParagraph.push({
        text: value.replace(/\n+/g, ' '),
        wordIndex: null,
        key: `space-${charStart}`,
        charStart,
        charEnd
      })
      continue
    }

    currentParagraph.push({
      text: value,
      wordIndex,
      key: `word-${wordIndex}`,
      charStart,
      charEnd
    })
    wordIndex += 1
  }

  if (currentParagraph.length > 0) {
    paragraphs.push(currentParagraph)
  }

  return paragraphs
}

function clampCharOffset(text: string, charOffset: number): number {
  return Math.max(0, Math.min(charOffset, text.length))
}

function advancePastWhitespace(text: string, charOffset: number): number {
  let nextOffset = clampCharOffset(text, charOffset)
  while (nextOffset < text.length && /\s/.test(text[nextOffset] ?? '')) {
    nextOffset += 1
  }
  return nextOffset
}

function normalizeSeekOffset(text: string, progressPercent: number): number {
  if (!text.trim()) {
    return 0
  }

  const boundedPercent = Math.max(0, Math.min(100, progressPercent))
  const maxOffset = Math.max(0, text.length - 1)
  let nextOffset = clampCharOffset(text, Math.round((boundedPercent / 100) * maxOffset))

  while (
    nextOffset > 0
    && /\S/.test(text[nextOffset - 1] ?? '')
    && /\S/.test(text[nextOffset] ?? '')
  ) {
    nextOffset -= 1
  }

  return advancePastWhitespace(text, nextOffset)
}

function findWordIndexForCharOffset(paragraphs: DisplayToken[][], charOffset: number): number | null {
  let lastWordIndex: number | null = null

  for (const paragraph of paragraphs) {
    for (const token of paragraph) {
      if (token.wordIndex === null) continue

      lastWordIndex = token.wordIndex
      if (charOffset < token.charEnd) {
        return token.wordIndex
      }
    }
  }

  return lastWordIndex
}

function countDisplayWords(paragraphs: DisplayToken[][]): number {
  return paragraphs.reduce(
    (count, paragraph) => count + paragraph.reduce((paragraphCount, token) => token.wordIndex === null ? paragraphCount : paragraphCount + 1, 0),
    0
  )
}

function formatPreparationCopy(status: TtsPreparationEvent | null): string {
  if (!status) {
    return 'Warming audio. First synthesis can take longer on slower machines.'
  }

  const preparedSeconds = (status.preparedDurationMs / 1000).toFixed(1)
  const targetSeconds = (status.minimumBufferMs / 1000).toFixed(1)
  const chunkLabel = status.totalSegments === 1 ? 'chunk' : 'chunks'

  if (status.readyToPlay) {
    return `Audio ready with ${status.preparedSegments}/${status.totalSegments} ${chunkLabel} synthesized.`
  }

  return `Warming audio ${status.preparedSegments}/${status.totalSegments} ${chunkLabel} with ${preparedSeconds}s of ${targetSeconds}s buffered.`
}

function pluralizeChunks(count: number): string {
  return count === 1 ? 'chunk' : 'chunks'
}

function formatBufferDetail(queuedSegments: number, status: TtsPreparationEvent | null): string | null {
  const parts: string[] = []

  if (queuedSegments > 0) {
    parts.push(`${queuedSegments} ${pluralizeChunks(queuedSegments)} ready locally`)
  }

  if (status && status.bufferedSegments > 0) {
    parts.push(`${status.bufferedSegments} more ${pluralizeChunks(status.bufferedSegments)} generating ahead`)
  }

  return parts.length > 0 ? parts.join(' • ') : null
}

function getQueueTargetSegments(status: TtsPreparationEvent | null, stallCount: number): number {
  if (stallCount > 0) {
    return 1
  }

  const minimumBufferMs = status?.minimumBufferMs ?? 0
  const baseTarget = minimumBufferMs >= 20_000
    ? 4
    : minimumBufferMs >= 10_000
      ? 3
      : minimumBufferMs >= 5_000
        ? 2
        : 1
  return baseTarget
}

export function ReaderView({ book }: Props): React.JSX.Element {
  const [chunkText, setChunkText] = useState<string>('')
  const [displayParagraphs, setDisplayParagraphs] = useState<DisplayToken[][]>([])
  const [playing, setPlaying] = useState(false)
  const [paused, setPaused] = useState(false)
  const [preparingAudio, setPreparingAudio] = useState(false)
  const [preparationStatus, setPreparationStatus] = useState<TtsPreparationEvent | null>(null)
  const [queuedSegments, setQueuedSegments] = useState(0)
  const [stalledPlayback, setStalledPlayback] = useState(false)
  const [editingText, setEditingText] = useState(false)
  const [activeWordIndex, setActiveWordIndex] = useState<number | null>(null)
  const [currentCharOffset, setCurrentCharOffset] = useState(0)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [currentChapter, setCurrentChapter] = useState<BookChapterContent | null>(null)
  const [loadingChapter, setLoadingChapter] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioUrlRef = useRef<string | null>(null)
  const audioQueueRef = useRef<TtsAudioEvent[]>([])
  const activeAudioSegmentRef = useRef<TtsAudioEvent | null>(null)
  const animationFrameRef = useRef<number | null>(null)
  const wordElementRefs = useRef(new Map<number, HTMLSpanElement>())
  const chunkTextRef = useRef('')
  const settingsRef = useRef<Settings | null>(null)
  const currentChapterRef = useRef<BookChapterContent | null>(null)
  const displayParagraphsRef = useRef<DisplayToken[][]>([])
  const totalWordsRef = useRef(0)
  const currentCharOffsetRef = useRef(0)
  const activeWordIndexRef = useRef<number | null>(null)
  const pausedRef = useRef(false)
  const stalledPlaybackRef = useRef(false)
  const preparationStatusRef = useRef<TtsPreparationEvent | null>(null)
  const stallCountRef = useRef(0)
  const playbackStartOffsetRef = useRef(0)
  const playbackTextLengthRef = useRef(0)
  const lastPersistedOffsetRef = useRef(0)
  const lastPersistedAtRef = useRef(0)
  const lastProgressUiUpdateRef = useRef(0)
  const lastRenderedOffsetRef = useRef(0)
  const lastScrollAtRef = useRef(0)
  const prefetchedNextChapterRef = useRef<BookChapterContent | null>(null)
  const audibleChapterIndexRef = useRef<number | null>(null)
  const activePlaybackTokenRef = useRef<string | null>(null)
  const nextPlaybackTokenRef = useRef(0)
  const readerBodyRef = useRef<HTMLDivElement | null>(null)

  const progressPercent = chunkText.length > 0 ? Math.min(100, Math.round((currentCharOffset / chunkText.length) * 100)) : 0
  const progressLabel = currentChapter
    ? `${progressPercent}% through ${currentChapter.title}`
    : `${progressPercent}% through chapter`
  const canPlayPreparedAudio = preparingAudio && !playing && !paused && queuedSegments > 0
  const bufferDetail = stalledPlayback && queuedSegments > 0 && queuedSegments < getQueueTargetSegments(preparationStatus, stallCountRef.current)
    ? `Holding ${queuedSegments}/${getQueueTargetSegments(preparationStatus, stallCountRef.current)} chunks before resume on this machine.`
    : formatBufferDetail(queuedSegments, preparationStatus)
  const preparingLabel = stalledPlayback
    ? 'Waiting for the next audio chunk...'
    : formatPreparationCopy(preparationStatus)
  const playbackStatusText = stalledPlayback
    ? 'Waiting for the next audio chunk'
    : preparingAudio
      ? formatPreparationCopy(preparationStatus)
      : playing
        ? 'Narration in progress'
        : paused
          ? 'Narration paused'
          : 'Ready to read aloud'
  const playbackStatusDetail = stalledPlayback
    ? bufferDetail ?? 'Instant continue is active and resumes as soon as audio is ready.'
    : preparingAudio
      ? bufferDetail ?? 'Instant start stays on so slower machines resume as soon as the next chunk is ready.'
      : playing
        ? bufferDetail ?? 'Narration is generating ahead in the background.'
        : bufferDetail

  chunkTextRef.current = chunkText
  settingsRef.current = settings
  currentChapterRef.current = currentChapter
  displayParagraphsRef.current = displayParagraphs
  activeWordIndexRef.current = activeWordIndex
  currentCharOffsetRef.current = currentCharOffset
  pausedRef.current = paused
  stalledPlaybackRef.current = stalledPlayback
  preparationStatusRef.current = preparationStatus

  function syncStalledPlayback(nextValue: boolean): void {
    stalledPlaybackRef.current = nextValue
    setStalledPlayback(nextValue)
  }

  function shouldHoldQueuedAudio(): boolean {
    if (pausedRef.current || audioRef.current) {
      return true
    }

    const hasLastQueuedSegment = audioQueueRef.current.some(segment => segment.isLastSegment)
    if (hasLastQueuedSegment) {
      return false
    }

    return audioQueueRef.current.length < getQueueTargetSegments(preparationStatusRef.current, stallCountRef.current)
  }

  function syncDisplayText(text: string, charOffset: number): void {
    const paragraphs = buildDisplayParagraphs(text)
    const nextOffset = clampCharOffset(text, charOffset)
    const nextWordIndex = findWordIndexForCharOffset(paragraphs, nextOffset)

    setChunkText(text)
    chunkTextRef.current = text
    setDisplayParagraphs(paragraphs)
    displayParagraphsRef.current = paragraphs
    totalWordsRef.current = countDisplayWords(paragraphs)
    currentCharOffsetRef.current = nextOffset
    lastRenderedOffsetRef.current = nextOffset
    lastProgressUiUpdateRef.current = Date.now()
    setCurrentCharOffset(nextOffset)
    activeWordIndexRef.current = nextWordIndex
    setActiveWordIndex(nextWordIndex)
  }

  function applyEditedText(text: string): void {
    if (currentChapterRef.current) {
      const updatedChapter = { ...currentChapterRef.current, text }
      currentChapterRef.current = updatedChapter
      setCurrentChapter(updatedChapter)
    }

    syncDisplayText(text, currentCharOffsetRef.current)
  }

  useEffect(() => {
    void initializeReader()

    return () => {
      cleanupAudio()
      resetQueuedAudio()
      stopProgressTracking(true)
      setPreparationStatus(null)
      setQueuedSegments(0)
      syncStalledPlayback(false)
      stallCountRef.current = 0
      window.bookworm.tts.removeAllListeners()
      void window.bookworm.tts.stop()
    }
  }, [])

  useEffect(() => {
    if (activeWordIndex === null) return

    const activeWord = wordElementRefs.current.get(activeWordIndex)
    if (!activeWord) {
      return
    }

    const now = Date.now()
    if (playing && now - lastScrollAtRef.current < 350) {
      return
    }

    const rect = activeWord.getBoundingClientRect()
    const readerBody = readerBodyRef.current
    const readerRect = readerBody?.getBoundingClientRect()
    const viewportHeight = window.innerHeight || 0
    const topThreshold = readerRect
      ? readerRect.top + readerRect.height * 0.18
      : viewportHeight * 0.2
    const bottomThreshold = readerRect
      ? readerRect.bottom - readerRect.height * 0.18
      : viewportHeight * 0.8
    const shouldScroll = rect.height === 0
      || (readerRect
        ? rect.top < topThreshold || rect.bottom > bottomThreshold
        : viewportHeight === 0 || rect.top < topThreshold || rect.bottom > bottomThreshold)

    if (!shouldScroll) {
      return
    }

    lastScrollAtRef.current = now
    activeWord.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'auto' })
  }, [activeWordIndex, playing])

  useEffect(() => {
    if (!settings || !currentChapter || !chunkText.trim() || editingText || playing || paused || preparingAudio) {
      return
    }

    void prepareChapterNarration(currentChapter, currentCharOffset)
  }, [book.id, chunkText, currentChapter, editingText, paused, playing, preparingAudio, settings])

  useEffect(() => {
    if (!settings || !currentChapter || currentChapter.chapterIndex >= currentChapter.totalChapters - 1) {
      prefetchedNextChapterRef.current = null
      return
    }

    let cancelled = false

    void (async () => {
      const nextChapterResult = await window.bookworm.library.getChapterContent(book.id, currentChapter.chapterIndex + 1)
      if (cancelled || isIpcError(nextChapterResult)) {
        return
      }

      prefetchedNextChapterRef.current = nextChapterResult
      await prepareChapterNarration(nextChapterResult, 0)
    })()

    return () => {
      cancelled = true
    }
  }, [book.id, currentChapter, settings])

  async function initializeReader(): Promise<void> {
    setLoadingChapter(true)
    setError(null)

    void window.bookworm.tts.warmup()

    const [settingsResult, positionResult] = await Promise.all([
      window.bookworm.settings.get(),
      window.bookworm.position.get(book.id)
    ])

    if (!isIpcError(settingsResult)) {
      setSettings(settingsResult)
    }

    const chapterIndex = !isIpcError(positionResult) && positionResult ? positionResult.chapterIndex : 0
    const charOffset = !isIpcError(positionResult) && positionResult ? positionResult.charOffset : 0
    await loadChapter(chapterIndex, charOffset, false)

    window.bookworm.tts.onAudioReady(event => {
      if (event.chapterIndex !== audibleChapterIndexRef.current || event.playbackToken !== activePlaybackTokenRef.current) {
        return
      }

      enqueueAudioSegment(event)
    })

    window.bookworm.tts.onPreparationProgress(event => {
      if (event.chapterIndex !== audibleChapterIndexRef.current || event.playbackToken !== activePlaybackTokenRef.current) {
        return
      }

      setPreparationStatus(event)
      preparationStatusRef.current = event

      if (stalledPlaybackRef.current && !shouldHoldQueuedAudio()) {
        void playNextQueuedAudio()
      }
    })

    window.bookworm.tts.onError(event => {
      resetQueuedAudio()
      cleanupAudio()
      setPreparationStatus(null)
      setQueuedSegments(0)
      preparationStatusRef.current = null
      syncStalledPlayback(false)
      stallCountRef.current = 0
      setPreparingAudio(false)
      setPlaying(false)
      setPaused(false)
      setError(event.message)
    })

    window.bookworm.tts.onWordHighlight(() => {
      // TTS emits this when a segment is made available, not when it is actually audible.
      // The reader follows audio time plus wordTimings instead so queued future segments
      // do not pull the cursor forward prematurely.
    })
  }

  async function playAudioSegment(segment: TtsAudioEvent): Promise<void> {
    cleanupAudio()
    stopProgressTracking(true)
    setPreparingAudio(false)
    setStalledPlayback(false)

    const blob = new Blob([new Uint8Array(segment.wavData)], { type: segment.mimeType })
    const audioUrl = URL.createObjectURL(blob)
    const audio = new Audio(audioUrl)
    audio.volume = settingsRef.current?.volume ?? 1
    audio.onplay = () => {
      activeAudioSegmentRef.current = segment
      setPreparationStatus(null)
      preparationStatusRef.current = null
      syncStalledPlayback(false)
      beginProgressTracking(audio)
    }
    audio.onpause = () => {
      stopProgressTracking(false)
    }
    audio.onended = () => {
      stopProgressTracking(false)
      activeAudioSegmentRef.current = null

      const nextOffset = segment.charOffset + segment.length
      updateProgressPosition(nextOffset)
      lastPersistedOffsetRef.current = nextOffset
      lastPersistedAtRef.current = Date.now()

      cleanupAudio()

      if (audioQueueRef.current.length > 0) {
        void playNextQueuedAudio()
        return
      }

      if (segment.isLastSegment) {
        void advanceToNextChapterAfterPlayback()
      } else {
        void persistReadingProgress(nextOffset)
        setPreparingAudio(true)
        setPlaying(false)
        stallCountRef.current += 1
        syncStalledPlayback(true)
      }
    }

    audioRef.current = audio
    audioUrlRef.current = audioUrl

    try {
      await audio.play()
      pausedRef.current = false
      setPlaying(true)
      setPaused(false)
    } catch {
      activeAudioSegmentRef.current = null
      cleanupAudio()
      setPreparingAudio(false)
      syncStalledPlayback(false)
      setPlaying(false)
      pausedRef.current = false
      setPaused(false)
      setError('Audio playback failed')

      if (audioQueueRef.current.length > 0) {
        void playNextQueuedAudio()
      }
    }
  }

  function cleanupAudio(): void {
    stopProgressTracking(true)
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.src = ''
      audioRef.current = null
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = null
    }
  }

  function resetQueuedAudio(): void {
    audioQueueRef.current = []
    activeAudioSegmentRef.current = null
    setQueuedSegments(0)
  }

  function enqueueAudioSegment(segment: TtsAudioEvent): void {
    audioQueueRef.current.push(segment)
    setQueuedSegments(audioQueueRef.current.length)
    const holdingQueuedAudio = shouldHoldQueuedAudio()
    setPreparingAudio(holdingQueuedAudio)

    if (!holdingQueuedAudio) {
      void playNextQueuedAudio()
    }
  }

  async function playNextQueuedAudio(): Promise<void> {
    if (pausedRef.current || audioRef.current) {
      return
    }

    const nextSegment = audioQueueRef.current.shift()
    setQueuedSegments(audioQueueRef.current.length)
    if (!nextSegment) {
      return
    }

    await playAudioSegment(nextSegment)
  }

  function beginProgressTracking(audio: HTMLAudioElement): void {
    stopProgressTracking(false)

    const currentSegment = activeAudioSegmentRef.current
    const segmentStartOffset = currentSegment
      ? advancePastWhitespace(chunkTextRef.current, currentSegment.charOffset)
      : playbackStartOffsetRef.current

    const tick = () => {
      if (audioRef.current !== audio) {
        return
      }

      if (Number.isFinite(audio.duration) && audio.duration > 0 && totalWordsRef.current > 0) {
        const currentSegment = activeAudioSegmentRef.current
        if (!currentSegment) {
          animationFrameRef.current = requestAnimationFrame(tick)
          return
        }

        const nextOffset = resolveSegmentProgressOffset(
          currentSegment,
          audio.currentTime,
          audio.duration,
          chunkTextRef.current.length
        )

        updateProgressPosition(nextOffset)

        const now = Date.now()
        if (now - lastPersistedAtRef.current >= 1500 && Math.abs(nextOffset - lastPersistedOffsetRef.current) >= 24) {
          lastPersistedAtRef.current = now
          lastPersistedOffsetRef.current = nextOffset
          void persistReadingProgress(nextOffset)
        }
      }

      animationFrameRef.current = requestAnimationFrame(tick)
    }

    updateProgressPosition(segmentStartOffset, true)
    animationFrameRef.current = requestAnimationFrame(tick)
  }

  function stopProgressTracking(resetCursor: boolean): void {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current)
      animationFrameRef.current = null
    }

    if (resetCursor) {
      activeWordIndexRef.current = null
      setActiveWordIndex(null)
    }
  }

  function updateProgressPosition(nextOffset: number, force = false): void {
    const clampedOffset = clampCharOffset(chunkTextRef.current, nextOffset)
    currentCharOffsetRef.current = clampedOffset

    const nextWordIndex = findWordIndexForCharOffset(displayParagraphsRef.current, clampedOffset)
    const now = Date.now()
    const offsetChangedEnough = Math.abs(clampedOffset - lastRenderedOffsetRef.current) >= 18
    const wordChanged = nextWordIndex !== activeWordIndexRef.current

    if (!force && !offsetChangedEnough && !wordChanged && now - lastProgressUiUpdateRef.current < 120) {
      return
    }

    lastProgressUiUpdateRef.current = now
    lastRenderedOffsetRef.current = clampedOffset
    setCurrentCharOffset(previous => previous === clampedOffset ? previous : clampedOffset)
    activeWordIndexRef.current = nextWordIndex
    setActiveWordIndex(previous => previous === nextWordIndex ? previous : nextWordIndex)
  }

  async function persistReadingProgress(charOffset: number): Promise<void> {
    const chapterIndex = currentChapterRef.current?.chapterIndex ?? 0
    await window.bookworm.position.save(book.id, chapterIndex, clampCharOffset(chunkTextRef.current, charOffset))
  }

  async function prepareChapterNarration(chapter: BookChapterContent, charOffset: number): Promise<void> {
    if (!settingsRef.current) {
      return
    }

    const preloadOffset = advancePastWhitespace(chapter.text, charOffset)
    const preloadText = chapter.text.slice(preloadOffset)

    if (!preloadText.trim()) {
      return
    }

    await window.bookworm.tts.prepare(
      {
        bookId: book.id,
        chapterIndex: chapter.chapterIndex,
        charOffset: preloadOffset,
        ...settingsRef.current
      },
      preloadText
    )
  }

  async function applyChapterContent(chapter: BookChapterContent, charOffset = 0, persistPosition = true): Promise<void> {
    const nextOffset = clampCharOffset(chapter.text, charOffset)
    setCurrentChapter(chapter)
    currentChapterRef.current = chapter
    audibleChapterIndexRef.current = chapter.chapterIndex
    syncDisplayText(chapter.text, nextOffset)
    playbackStartOffsetRef.current = nextOffset
    playbackTextLengthRef.current = Math.max(0, chapter.text.length - nextOffset)

    if (persistPosition) {
      await window.bookworm.position.save(book.id, chapter.chapterIndex, nextOffset)
      lastPersistedOffsetRef.current = nextOffset
      lastPersistedAtRef.current = Date.now()
    }
  }

  async function getChapterContent(chapterIndex: number): Promise<BookChapterContent | null> {
    const prefetchedChapter = prefetchedNextChapterRef.current
    if (prefetchedChapter && prefetchedChapter.chapterIndex === chapterIndex) {
      return prefetchedChapter
    }

    const result = await window.bookworm.library.getChapterContent(book.id, chapterIndex)
    if (isIpcError(result)) {
      setError(result.error)
      return null
    }

    return result
  }

  async function startNarration(chapter: BookChapterContent, charOffset: number): Promise<void> {
    if (!settingsRef.current) {
      return
    }

    nextPlaybackTokenRef.current += 1
    const playbackToken = `playback-${nextPlaybackTokenRef.current}`
    audibleChapterIndexRef.current = chapter.chapterIndex
    activePlaybackTokenRef.current = playbackToken
    setPreparationStatus(null)
    const playbackOffset = advancePastWhitespace(chapter.text, charOffset)
    const playbackText = chapter.text.slice(playbackOffset) || `${book.title} by ${book.author}. Begin reading.`

    playbackStartOffsetRef.current = playbackOffset
    playbackTextLengthRef.current = playbackText.length
    updateProgressPosition(playbackOffset, true)
    await persistReadingProgress(playbackOffset)

    const result = await window.bookworm.tts.start(
      {
        bookId: book.id,
        chapterIndex: chapter.chapterIndex,
        charOffset: playbackOffset,
        playbackToken,
        ...settingsRef.current
      },
      playbackText
    )
    if (isIpcError(result)) {
      setPreparingAudio(false)
      setError(result.error)
    }
  }

  async function advanceToNextChapterAfterPlayback(): Promise<void> {
    const activeChapter = currentChapterRef.current
    if (!activeChapter || activeChapter.chapterIndex >= activeChapter.totalChapters - 1) {
      await window.bookworm.tts.completeChapterPlayback(activeChapter?.chapterIndex ?? 0)
      setCurrentCharOffset(0)
      currentCharOffsetRef.current = 0
      setActiveWordIndex(null)
      lastPersistedOffsetRef.current = 0
      lastPersistedAtRef.current = Date.now()
      await persistReadingProgress(0)
      setPreparationStatus(null)
      preparationStatusRef.current = null
      syncStalledPlayback(false)
      stallCountRef.current = 0
      setPlaying(false)
      setPaused(false)
      return
    }

    const nextChapter = await getChapterContent(activeChapter.chapterIndex + 1)
    if (!nextChapter) {
      await window.bookworm.tts.completeChapterPlayback(activeChapter.chapterIndex)
      syncStalledPlayback(false)
      stallCountRef.current = 0
      setPlaying(false)
      setPaused(false)
      return
    }

    await window.bookworm.tts.completeChapterPlayback(activeChapter.chapterIndex)
    setPreparingAudio(true)
    setPlaying(false)
    setPaused(false)
    setPreparationStatus(null)
    preparationStatusRef.current = null
    syncStalledPlayback(false)
    stallCountRef.current = 0
    await applyChapterContent(nextChapter, 0, true)
    await startNarration(nextChapter, 0)
  }

  async function loadChapter(chapterIndex: number, charOffset = 0, persistPosition = true): Promise<void> {
    setLoadingChapter(true)
    setError(null)
    setEditingText(false)
    audibleChapterIndexRef.current = null
    activePlaybackTokenRef.current = null
    resetQueuedAudio()
    cleanupAudio()
    setPlaying(false)
    setPaused(false)
    setPreparingAudio(false)
    setPreparationStatus(null)
    preparationStatusRef.current = null
    syncStalledPlayback(false)
    stallCountRef.current = 0
    await window.bookworm.tts.stop()

    const chapter = await getChapterContent(chapterIndex)
    if (chapter) {
      await applyChapterContent(chapter, charOffset, persistPosition)
    }

    setLoadingChapter(false)
  }

  async function handlePlay(): Promise<void> {
    if (!settings || preparingAudio) return
    if (pausedRef.current || paused) {
      await handleResume()
      return
    }

    resetQueuedAudio()
    cleanupAudio()
    setError(null)
    setPreparationStatus(null)
    preparationStatusRef.current = null
    syncStalledPlayback(false)
    stallCountRef.current = 0
    setPreparingAudio(true)
    const chapterText = chunkTextRef.current
    const requestedOffset = currentCharOffsetRef.current >= chapterText.length ? 0 : currentCharOffsetRef.current
    const chapterForPlayback = currentChapterRef.current
      ? { ...currentChapterRef.current, text: chapterText }
      : {
          chapterIndex: currentChapter?.chapterIndex ?? 0,
          title: currentChapter?.title ?? 'Current chapter',
          text: chapterText,
          totalChapters: currentChapter?.totalChapters ?? book.totalChapters
        }
    await startNarration(chapterForPlayback, requestedOffset)
  }

  async function handlePause(): Promise<void> {
    await window.bookworm.tts.pause()
    audioRef.current?.pause()
    setPlaying(false)
    syncStalledPlayback(false)
    pausedRef.current = true
    setPaused(true)
    await persistReadingProgress(currentCharOffsetRef.current)
  }

  async function handleResume(): Promise<void> {
    await window.bookworm.tts.resume()
    if (audioRef.current) {
      try {
        await audioRef.current.play()
        setPlaying(true)
        pausedRef.current = false
        setPaused(false)
      } catch {
        activeAudioSegmentRef.current = null
        cleanupAudio()
        setPlaying(false)
        syncStalledPlayback(false)
        pausedRef.current = false
        setPaused(false)
        setError('Audio playback failed')

        if (audioQueueRef.current.length > 0) {
          void playNextQueuedAudio()
        }
      }
      return
    }

    if (audioQueueRef.current.length > 0) {
      pausedRef.current = false
      setPaused(false)
      syncStalledPlayback(false)
      void playNextQueuedAudio()
    }
  }

  function handlePlayPreparedAudio(): void {
    if (audioRef.current || pausedRef.current || audioQueueRef.current.length === 0) {
      return
    }

    setError(null)
    setPreparingAudio(false)
    syncStalledPlayback(false)
    void playNextQueuedAudio()
  }

  async function handleStop(): Promise<void> {
    audibleChapterIndexRef.current = null
    activePlaybackTokenRef.current = null
    await window.bookworm.tts.stop()
    await persistReadingProgress(currentCharOffsetRef.current)
    resetQueuedAudio()
    cleanupAudio()
    setPreparingAudio(false)
    setPreparationStatus(null)
    preparationStatusRef.current = null
    syncStalledPlayback(false)
    stallCountRef.current = 0
    setPlaying(false)
    pausedRef.current = false
    setPaused(false)
  }

  async function handleSeek(nextPercent: number): Promise<void> {
    if (loadingChapter) {
      return
    }

    const chapter = currentChapterRef.current
    const text = chunkTextRef.current
    if (!chapter || !text.trim()) {
      return
    }

    const nextOffset = normalizeSeekOffset(text, nextPercent)
    const shouldResumePlayback = playing
      || paused
      || preparingAudio
      || audioRef.current !== null
      || audioQueueRef.current.length > 0

    setError(null)
    audibleChapterIndexRef.current = null
    activePlaybackTokenRef.current = null
    resetQueuedAudio()
    cleanupAudio()
    setPreparingAudio(false)
    setPreparationStatus(null)
    preparationStatusRef.current = null
    syncStalledPlayback(false)
    stallCountRef.current = 0
    setPlaying(false)
    pausedRef.current = false
    setPaused(false)

    const stopPromise = window.bookworm.tts.stop()
    await applyChapterContent(chapter, nextOffset, true)
    await stopPromise

    if (shouldResumePlayback) {
      setPreparingAudio(true)
      await startNarration(chapter, nextOffset)
      return
    }

    void prepareChapterNarration(chapter, nextOffset)
  }

  return (
    <div className="reader-shell">
      <div className="reader-header">
        <h2 className="reader-title">{book.title}</h2>
        <div className="reader-author">{book.author}</div>
        {currentChapter && (
          <div className="reader-chapter-label">
            {currentChapter.title} ({currentChapter.chapterIndex + 1} / {currentChapter.totalChapters})
          </div>
        )}
      </div>

      {error && (
        <div className="status-banner status-banner--error" style={{ margin: '18px 28px 0' }}>
          {error}
        </div>
      )}

      <div className="reader-body" ref={readerBodyRef}>
        <div className="chapter-controls">
          <button
            onClick={() => currentChapter && void loadChapter(currentChapter.chapterIndex - 1, 0, true)}
            disabled={!currentChapter || currentChapter.chapterIndex === 0 || loadingChapter || preparingAudio}
            className="utility-button"
          >
            Previous chapter
          </button>
          <button
            onClick={() => currentChapter && void loadChapter(currentChapter.chapterIndex + 1, 0, true)}
            disabled={!currentChapter || currentChapter.chapterIndex >= currentChapter.totalChapters - 1 || loadingChapter || preparingAudio}
            className="utility-button"
          >
            Next chapter
          </button>
          <button
            onClick={() => setEditingText(previous => !previous)}
            className="utility-button"
            disabled={loadingChapter || preparingAudio}
          >
            {editingText ? 'Preview formatting' : 'Edit text'}
          </button>
        </div>

        <div className="chapter-display-toolbar">
          <div className="reader-copy-note">
            {stalledPlayback
              ? 'Waiting for the next audio chunk. Playback resumes instantly when the next chunk lands.'
              : preparingAudio
                ? formatPreparationCopy(preparationStatus)
              : playing
                ? `Following narration around ${progressPercent}% through the chapter.`
                : currentCharOffset > 0
                  ? `Resume available from about ${progressPercent}% through this chapter.`
                  : 'Formatted for on-screen reading.'}
          </div>
          {bufferDetail && (
            <div className="reader-copy-note" aria-live="polite">
              {bufferDetail}
            </div>
          )}
        </div>

        {editingText ? (
          <textarea
            className="chapter-editor"
            aria-label="Chapter editor"
            placeholder={loadingChapter ? 'Loading chapter...' : 'No chapter text available.'}
            value={chunkText}
            onChange={e => applyEditedText(e.target.value)}
          />
        ) : (
          <div className="chapter-prose" aria-label="Chapter text">
            {displayParagraphs.length > 0 ? displayParagraphs.map((paragraph, paragraphIndex) => (
              <p key={`paragraph-${paragraphIndex}`} className="chapter-paragraph">
                {paragraph.map(token => token.wordIndex === null
                  ? token.text
                  : (
                    <span
                      key={token.key}
                      ref={node => {
                        if (token.wordIndex === null) return
                        if (node) {
                          wordElementRefs.current.set(token.wordIndex, node)
                        } else {
                          wordElementRefs.current.delete(token.wordIndex)
                        }
                      }}
                      className={token.wordIndex === activeWordIndex ? 'chapter-word chapter-word--active' : 'chapter-word'}
                    >
                      {token.text}
                    </span>
                  ))}
              </p>
            )) : (
              <p className="chapter-empty">{loadingChapter ? 'Loading chapter...' : 'No chapter text available.'}</p>
            )}
          </div>
        )}
      </div>

      <PlaybackBar
        title={book.title}
        chapterLabel={currentChapter ? `${currentChapter.title} (${currentChapter.chapterIndex + 1} / ${currentChapter.totalChapters})` : 'Loading chapter'}
        compact={!playing && !paused && !preparingAudio}
        playing={playing}
        paused={paused}
        preparing={preparingAudio}
        canPlayPreparedAudio={canPlayPreparedAudio}
        progressPercent={progressPercent}
        progressLabel={progressLabel}
        seekDisabled={loadingChapter || !currentChapter || !chunkText.trim()}
        preparingLabel={preparingLabel}
        statusText={playbackStatusText}
        detailText={playbackStatusDetail}
        onPlay={handlePlay}
        onPlayPreparedAudio={handlePlayPreparedAudio}
        onSeek={handleSeek}
        onPause={handlePause}
        onResume={handleResume}
        onStop={handleStop}
        settings={settings}
        onSettingsChange={async (partial) => {
          const result = await window.bookworm.settings.set(partial)
          if (!isIpcError(result)) {
            setSettings(prev => prev ? { ...prev, ...partial } : prev)
            if (audioRef.current && partial.volume !== undefined) {
              audioRef.current.volume = partial.volume
            }
          }
        }}
      />
    </div>
  )
}
