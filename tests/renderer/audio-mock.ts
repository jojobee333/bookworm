import { vi } from 'vitest'

type AudioHandler = ((event?: Event) => void) | null

let originalAudio: typeof globalThis.Audio | undefined
let originalCreateObjectURL: typeof URL.createObjectURL | undefined
let originalRevokeObjectURL: typeof URL.revokeObjectURL | undefined

const audioInstances: MockAudio[] = []
let nextPlayError: Error | null = null

export class MockAudio {
  static instances = audioInstances

  src = ''
  currentTime = 0
  duration = 1
  volume = 1
  onplay: AudioHandler = null
  onpause: AudioHandler = null
  onended: AudioHandler = null
  readonly play = vi.fn(async () => {
    if (nextPlayError) {
      const error = nextPlayError
      nextPlayError = null
      throw error
    }

    this.onplay?.(new Event('play'))
  })
  readonly pause = vi.fn(() => {
    this.onpause?.(new Event('pause'))
  })

  constructor(src = '') {
    this.src = src
    audioInstances.push(this)
  }

  finish(): void {
    this.currentTime = this.duration
    this.onended?.(new Event('ended'))
  }
}

export function installAudioMock(): void {
  originalAudio = globalThis.Audio
  originalCreateObjectURL = URL.createObjectURL
  originalRevokeObjectURL = URL.revokeObjectURL

  Object.defineProperty(globalThis, 'Audio', {
    configurable: true,
    value: MockAudio
  })

  URL.createObjectURL = vi.fn(() => 'blob:bookworm-audio')
  URL.revokeObjectURL = vi.fn()
}

export function resetAudioMock(): void {
  audioInstances.length = 0
  nextPlayError = null
}

export function restoreAudioMock(): void {
  if (originalAudio) {
    Object.defineProperty(globalThis, 'Audio', {
      configurable: true,
      value: originalAudio
    })
  }

  if (originalCreateObjectURL) {
    URL.createObjectURL = originalCreateObjectURL
  }

  if (originalRevokeObjectURL) {
    URL.revokeObjectURL = originalRevokeObjectURL
  }
}

export function getMockAudioInstances(): MockAudio[] {
  return audioInstances
}

export function failNextAudioPlay(message = 'Audio playback failed'): void {
  nextPlayError = new Error(message)
}