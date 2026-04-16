import { describe, expect, it } from 'vitest'
import type { TtsAudioEvent } from '../../src/types/bookworm.js'
import { resolveSegmentProgressOffset } from '../../src/views/reader-progress.js'

function makeSegment(overrides: Partial<TtsAudioEvent> = {}): TtsAudioEvent {
  return {
    wavData: new Uint8Array([1, 2, 3]),
    mimeType: 'audio/wav',
    chapterIndex: 0,
    playbackToken: 'playback-1',
    charOffset: 0,
    length: 24,
    isLastSegment: false,
    ...overrides
  }
}

describe('reader progress timing', () => {
  it('advances by word timings instead of proportional text length when timings exist', () => {
    const segment = makeSegment({
      wordTimings: [
        { startMs: 0, endMs: 250, charOffset: 0, length: 4 },
        { startMs: 250, endMs: 550, charOffset: 5, length: 2 },
        { startMs: 550, endMs: 1100, charOffset: 8, length: 3 }
      ]
    })

    expect(resolveSegmentProgressOffset(segment, 0.10, 1.10, 24)).toBe(0)
    expect(resolveSegmentProgressOffset(segment, 0.30, 1.10, 24)).toBe(5)
    expect(resolveSegmentProgressOffset(segment, 0.80, 1.10, 24)).toBe(8)
  })

  it('holds on the last timed word instead of racing to the segment end', () => {
    const segment = makeSegment({
      wordTimings: [
        { startMs: 0, endMs: 300, charOffset: 10, length: 4 },
        { startMs: 300, endMs: 600, charOffset: 15, length: 6 }
      ]
    })

    expect(resolveSegmentProgressOffset(segment, 0.95, 0.60, 40)).toBe(15)
  })

  it('falls back to proportional progress when word timings are unavailable', () => {
    const segment = makeSegment({
      charOffset: 20,
      length: 10,
      wordTimings: undefined
    })

    expect(resolveSegmentProgressOffset(segment, 0.5, 2, 40)).toBe(22)
    expect(resolveSegmentProgressOffset(segment, 1.5, 2, 40)).toBe(27)
  })

  it('clamps fallback progress to the available text length', () => {
    const segment = makeSegment({
      charOffset: 38,
      length: 10,
      wordTimings: undefined
    })

    expect(resolveSegmentProgressOffset(segment, 1.9, 2, 40)).toBe(40)
  })
})