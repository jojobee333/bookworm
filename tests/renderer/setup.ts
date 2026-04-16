import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, vi } from 'vitest'
import { installAudioMock, resetAudioMock, restoreAudioMock } from './audio-mock.js'

let originalScrollIntoView: typeof HTMLElement.prototype.scrollIntoView | undefined
let originalMatchMedia: typeof window.matchMedia | undefined

beforeAll(() => {
  installAudioMock()

  if (typeof HTMLElement !== 'undefined') {
    originalScrollIntoView = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = vi.fn()
  }

  if (typeof window !== 'undefined') {
    originalMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn()
    }))
  }
})

afterEach(() => {
  resetAudioMock()
  cleanup()
})

afterAll(() => {
  restoreAudioMock()

  if (typeof HTMLElement !== 'undefined' && originalScrollIntoView) {
    HTMLElement.prototype.scrollIntoView = originalScrollIntoView
  }

  if (typeof window !== 'undefined' && originalMatchMedia) {
    window.matchMedia = originalMatchMedia
  }
})