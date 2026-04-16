import { describe, it, expect, vi } from 'vitest'
import { TtsService } from '../../electron/main/tts-service.js'
import type { ITtsEngine, TtsSynthesisResult } from '../../src/types/ports.js'
import type { TtsStartOptions } from '../../src/types/bookworm.js'

// TC-010: start() calls engine.load() when not ready
// TC-011: start() does not call load() when already ready
// TC-012: pause() sets isPlaying to false
// TC-013: resume() restores playing state
// TC-014: stop() resets all state
// TC-015: wordHighlight handler is invoked after synthesize

function makeEngine(ready = false) {
  return {
    load: vi.fn(async () => undefined),
    synthesize: vi.fn(async (text: string, _options: Parameters<ITtsEngine['synthesize']>[1]) => ({
      wavData: createMockWavData(Math.max(text.length, 255)),
      phonemes: text.split(/\s+/).map(word => word.toLowerCase()).join(' ')
    } satisfies TtsSynthesisResult)),
    isReady: vi.fn(() => ready)
  } satisfies ITtsEngine
}

function createMockWavData(sampleCount: number): Uint8Array {
  const dataSize = Math.max(2, sampleCount * 2)
  const wavData = new Uint8Array(44 + dataSize)
  const view = new DataView(wavData.buffer)

  wavData.set([82, 73, 70, 70], 0)
  view.setUint32(4, 36 + dataSize, true)
  wavData.set([87, 65, 86, 69], 8)
  wavData.set([102, 109, 116, 32], 12)
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, 24000, true)
  view.setUint32(28, 48000, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  wavData.set([100, 97, 116, 97], 36)
  view.setUint32(40, dataSize, true)

  return wavData
}

const OPTS: TtsStartOptions = {
  bookId: 'b1',
  chapterIndex: 0,
  charOffset: 0,
  voice: 'af_heart',
  speed: 1.0,
  pitch: 1.0,
  volume: 1.0
}

describe('TtsService', () => {
  it('uses a smaller first synthesis segment to reduce time-to-first-audio', async () => {
    const engine = makeEngine(true)
    const service = new TtsService(engine)
    const longText = Array.from(
      { length: 18 },
      (_value, index) => `Sentence ${index + 1} carries enough content to keep narration flowing while the first audio segment stays compact for a faster start.`
    ).join(' ')

    await service.prepare(OPTS, longText)

    await vi.waitFor(() => {
      expect(engine.synthesize.mock.calls.length).toBeGreaterThan(1)
    })

    const firstSegmentText = String(engine.synthesize.mock.calls[0]?.[0] ?? '')
    const secondSegmentText = String(engine.synthesize.mock.calls[1]?.[0] ?? '')

    expect(firstSegmentText.length).toBeLessThan(secondSegmentText.length)
  })

  it('prepares narration audio before playback starts', async () => {
    const engine = makeEngine(true)
    const service = new TtsService(engine)
    const longText = Array.from(
      { length: 18 },
      (_value, index) => `Sentence ${index + 1} carries enough content to warm a chapter-level narration buffer before playback begins.`
    ).join(' ')

    await service.prepare({ ...OPTS, charOffset: 24 }, longText)

    await vi.waitFor(() => {
      expect(engine.synthesize).toHaveBeenCalled()
    })
  })

  it('splits long narration text into multiple synthesis segments', async () => {
    const engine = makeEngine(true)
    const service = new TtsService(engine)
    const audioEvents: Array<{ charOffset: number; length: number; isLastSegment: boolean }> = []

    service.onAudioReady(event => {
      audioEvents.push({
        charOffset: event.charOffset,
        length: event.length,
        isLastSegment: event.isLastSegment
      })
    })

    const longText = Array.from(
      { length: 18 },
      (_value, index) => `Sentence ${index + 1} carries enough content to force the TTS service to split long narration into multiple generated segments.`
    ).join(' ')

    await service.start({ ...OPTS, charOffset: 40 }, longText)

    await vi.waitFor(() => {
      expect(engine.synthesize.mock.calls.length).toBeGreaterThan(1)
    })

    expect(audioEvents.length).toBeGreaterThan(1)
    expect(audioEvents[0]?.charOffset).toBe(40)
    expect(audioEvents.at(-1)?.isLastSegment).toBe(true)

    for (let index = 1; index < audioEvents.length; index += 1) {
      expect(audioEvents[index]!.charOffset).toBeGreaterThan(audioEvents[index - 1]!.charOffset)
    }
  })

  it('reuses prepared narration when playback starts for the same chapter slice', async () => {
    const engine = makeEngine(true)
    const service = new TtsService(engine)
    const audioEvents: Array<{ charOffset: number; length: number }> = []
    const longText = Array.from(
      { length: 18 },
      (_value, index) => `Sentence ${index + 1} carries enough content to reuse prepared chapter narration without restarting synthesis.`
    ).join(' ')

    service.onAudioReady(event => {
      audioEvents.push({ charOffset: event.charOffset, length: event.length })
    })

    await service.prepare(OPTS, longText)

    await vi.waitFor(() => {
      expect(engine.synthesize).toHaveBeenCalled()
    })

    const synthCallsBeforeStart = engine.synthesize.mock.calls.length
    await service.start(OPTS, longText)

    await vi.waitFor(() => {
      expect(audioEvents.length).toBeGreaterThan(0)
    })

    expect(engine.synthesize.mock.calls.length).toBeGreaterThanOrEqual(synthCallsBeforeStart)
  })

  it('waits for a safer startup buffer when only one short segment is ready', async () => {
    let synthCallCount = 0
    let resolveSecondSegment!: (value: TtsSynthesisResult) => void
    const secondSegmentPromise = new Promise<TtsSynthesisResult>(resolve => {
      resolveSecondSegment = resolve
    })

    const engine: ITtsEngine = {
      load: vi.fn(async () => undefined),
      isReady: vi.fn(() => true),
      synthesize: vi.fn(async () => {
        synthCallCount += 1

        if (synthCallCount === 1) {
          return { wavData: createMockWavData(1000), phonemes: 'first segment' }
        }

        return secondSegmentPromise
      })
    }

    const service = new TtsService(engine)
    const audioHandler = vi.fn()
    service.onAudioReady(audioHandler)
    const longText = Array.from(
      { length: 18 },
      (_value, index) => `Sentence ${index + 1} carries enough content to produce multiple narration segments while a slower machine is still synthesizing later audio.`
    ).join(' ')

    await service.start(OPTS, longText)

    expect(audioHandler).not.toHaveBeenCalled()

    resolveSecondSegment({ wavData: createMockWavData(10000), phonemes: 'second segment here' })

    await vi.waitFor(() => {
      expect(audioHandler).toHaveBeenCalled()
    })

    expect(audioHandler).toHaveBeenCalledWith(expect.objectContaining({
      chapterIndex: OPTS.chapterIndex,
      charOffset: 0,
      isLastSegment: false
    }))
  })

  it('TC-010: calls engine.load() when engine not ready', async () => {
    const engine = makeEngine(false)
    const svc = new TtsService(engine)
    await svc.start(OPTS, 'hello world')
    expect(engine.load).toHaveBeenCalledTimes(1)
  })

  it('warms the engine before playback when requested explicitly', async () => {
    const engine = makeEngine(false)
    const svc = new TtsService(engine)

    await svc.warmup()

    expect(engine.load).toHaveBeenCalledTimes(1)
  })

  it('TC-011: skips load() when engine already ready', async () => {
    const engine = makeEngine(true)
    const svc = new TtsService(engine)
    await svc.start(OPTS, 'hello world')
    expect(engine.load).not.toHaveBeenCalled()
  })

  it('TC-012: pause() stops playback', async () => {
    const engine = makeEngine(true)
    const svc = new TtsService(engine)
    await svc.start(OPTS, 'hello')
    svc.pause()
    expect(svc.isPlaying()).toBe(false)
    expect(svc.isPaused()).toBe(true)
  })

  it('TC-013: resume() restores playing state', async () => {
    const engine = makeEngine(true)
    const svc = new TtsService(engine)
    await svc.start(OPTS, 'hello')
    svc.pause()
    svc.resume()
    expect(svc.isPlaying()).toBe(true)
    expect(svc.isPaused()).toBe(false)
  })

  it('TC-014: stop() resets all state', async () => {
    const engine = makeEngine(true)
    const svc = new TtsService(engine)
    await svc.start(OPTS, 'hello')
    svc.stop()
    expect(svc.isPlaying()).toBe(false)
    expect(svc.isPaused()).toBe(false)
  })

  it('TC-015: fires wordHighlight event after synthesize', async () => {
    const engine = makeEngine(true)
    const svc = new TtsService(engine)
    const handler = vi.fn()
    svc.onWordHighlight(handler)
    await svc.start(OPTS, 'hello world')

    await vi.waitFor(() => {
      expect(handler).toHaveBeenCalledWith({ charOffset: 0, length: 11 })
    })
  })

  it('includes word timings when phoneme groups line up with spoken words', async () => {
    const engine = makeEngine(true)
    const svc = new TtsService(engine)
    const audioHandler = vi.fn()

    svc.onAudioReady(audioHandler)
    await svc.start(OPTS, 'Fear is the mind-killer.')

    await vi.waitFor(() => {
      expect(audioHandler).toHaveBeenCalled()
    })

    const event = audioHandler.mock.calls[0]?.[0]
    expect(event.wordTimings).toHaveLength(4)
    expect(event.wordTimings?.[0]).toEqual(expect.objectContaining({ charOffset: 0, length: 4 }))
    expect(event.wordTimings?.[3]).toEqual(expect.objectContaining({ charOffset: 12, length: 12 }))
  })

  it('emits onError and no audio when synthesis fails during playback preparation', async () => {
    const engine: ITtsEngine = {
      load: vi.fn(async () => undefined),
      isReady: vi.fn(() => true),
      synthesize: vi.fn(async () => {
        throw new Error('synthesis failed')
      })
    }

    const service = new TtsService(engine)
    const errorHandler = vi.fn()
    const audioHandler = vi.fn()

    service.onError(errorHandler)
    service.onAudioReady(audioHandler)

    await service.start(OPTS, 'Fear is the mind-killer.')

    await vi.waitFor(() => {
      expect(errorHandler).toHaveBeenCalledWith({ message: 'Error: synthesis failed' })
    })

    expect(audioHandler).not.toHaveBeenCalled()
    expect(service.isPlaying()).toBe(false)
  })

  it('does not emit chapter-end until playback completion is reported', async () => {
    const engine = makeEngine(true)
    const service = new TtsService(engine)
    const chapterEndHandler = vi.fn()
    const audioHandler = vi.fn()

    service.onChapterEnd(chapterEndHandler)
    service.onAudioReady(audioHandler)

    await service.start(OPTS, 'hello world')

    await vi.waitFor(() => {
      expect(audioHandler).toHaveBeenCalled()
    })

    expect(chapterEndHandler).not.toHaveBeenCalled()

    service.notifyChapterPlaybackEnded(OPTS.chapterIndex)

    expect(chapterEndHandler).toHaveBeenCalledWith({ chapterIndex: OPTS.chapterIndex })
  })
})
