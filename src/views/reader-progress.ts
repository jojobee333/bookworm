import type { TtsAudioEvent } from '../types/bookworm.js'

export function resolveSegmentProgressOffset(
  segment: TtsAudioEvent,
  currentTime: number,
  audioDuration: number,
  textLength: number
): number {
  const currentTimeMs = Math.max(0, currentTime * 1000)
  const wordTimings = segment.wordTimings ?? []

  if (wordTimings.length > 0 && Number.isFinite(audioDuration) && audioDuration > 0) {
    const activeWord = wordTimings.find(word => currentTimeMs < word.endMs) ?? wordTimings.at(-1)
    if (activeWord) {
      return activeWord.charOffset
    }
  }

  const progress = Number.isFinite(audioDuration) && audioDuration > 0
    ? Math.max(0, Math.min(0.999, currentTime / audioDuration))
    : 0

  return Math.min(textLength, segment.charOffset + Math.floor(progress * segment.length))
}