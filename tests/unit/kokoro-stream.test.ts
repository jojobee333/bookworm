import { describe, expect, it } from 'vitest'
import { mergeKokoroStreamChunks } from '../../electron/workers/kokoro-stream.js'

function makeChunk(samples: number[], phonemes?: string) {
  return {
    audio: {
      audio: Float32Array.from(samples),
      sampling_rate: 24000
    },
    phonemes
  }
}

describe('kokoro stream merging', () => {
  it('merges all streamed chunks so later paragraphs are not dropped', () => {
    const merged = mergeKokoroStreamChunks([
      makeChunk([0.1, 0.2], 'first para'),
      makeChunk([0.3, 0.4, 0.5], 'second para')
    ])

    expect(merged.phonemes).toBe('first para second para')

    const view = new DataView(merged.wavData.buffer, merged.wavData.byteOffset, merged.wavData.byteLength)
    expect(view.getUint32(40, true)).toBe(20)
    expect(view.getFloat32(44, true)).toBeCloseTo(0.1)
    expect(view.getFloat32(48, true)).toBeCloseTo(0.2)
    expect(view.getFloat32(52, true)).toBeCloseTo(0.3)
    expect(view.getFloat32(56, true)).toBeCloseTo(0.4)
    expect(view.getFloat32(60, true)).toBeCloseTo(0.5)
  })

  it('rejects inconsistent sample rates across streamed chunks', () => {
    expect(() => mergeKokoroStreamChunks([
      makeChunk([0.1], 'first'),
      {
        audio: {
          audio: Float32Array.from([0.2]),
          sampling_rate: 22050
        },
        phonemes: 'second'
      }
    ])).toThrow('inconsistent sample rates')
  })
})