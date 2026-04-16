export interface KokoroRawAudioLike {
  audio: Float32Array
  sampling_rate: number
}

export interface KokoroStreamChunkLike {
  audio: KokoroRawAudioLike
  phonemes?: string
}

export interface MergedKokoroStreamAudio {
  wavData: Uint8Array
  phonemes?: string
}

export function mergeKokoroStreamChunks(
  chunks: KokoroStreamChunkLike[]
): MergedKokoroStreamAudio {
  if (chunks.length === 0) {
    throw new Error('Kokoro stream produced no audio')
  }

  const samplingRate = chunks[0]!.audio.sampling_rate
  let totalSamples = 0
  const phonemeGroups: string[] = []

  for (const chunk of chunks) {
    if (chunk.audio.sampling_rate !== samplingRate) {
      throw new Error('Kokoro stream produced inconsistent sample rates')
    }

    totalSamples += chunk.audio.audio.length

    const phonemes = chunk.phonemes?.trim()
    if (phonemes) {
      phonemeGroups.push(phonemes)
    }
  }

  const mergedAudio = new Float32Array(totalSamples)
  let offset = 0

  for (const chunk of chunks) {
    mergedAudio.set(chunk.audio.audio, offset)
    offset += chunk.audio.audio.length
  }

  return {
    wavData: createWavData(mergedAudio, samplingRate),
    phonemes: phonemeGroups.length > 0 ? phonemeGroups.join(' ') : undefined
  }
}

function createWavData(audio: Float32Array, samplingRate: number): Uint8Array {
  const headerSize = 44
  const wavBuffer = new ArrayBuffer(headerSize + (audio.length * 4))
  const view = new DataView(wavBuffer)

  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + (audio.length * 4), true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 3, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, samplingRate, true)
  view.setUint32(28, samplingRate * 4, true)
  view.setUint16(32, 4, true)
  view.setUint16(34, 32, true)
  writeAscii(view, 36, 'data')
  view.setUint32(40, audio.length * 4, true)

  let writeOffset = headerSize
  for (const sample of audio) {
    view.setFloat32(writeOffset, sample, true)
    writeOffset += 4
  }

  return new Uint8Array(wavBuffer)
}

function writeAscii(view: DataView, offset: number, value: string): void {
  for (let index = 0; index < value.length; index += 1) {
    view.setUint8(offset + index, value.charCodeAt(index))
  }
}