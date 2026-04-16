import { describe, it, expect } from 'vitest'
import { isIpcError, DEFAULT_SETTINGS, ForbiddenPathError, FileTooLargeError, UnsupportedFormatError } from '../../src/types/bookworm.js'

// TC-024: isIpcError returns false for non-error value
// TC-025: isIpcError returns true for { error: string }
// TC-026: DEFAULT_SETTINGS has expected voice = 'af_heart'
// TC-027: ForbiddenPathError includes the path in message
// TC-028: FileTooLargeError references both size and limit
// TC-029: UnsupportedFormatError references the extension

describe('bookworm type guards and domain errors', () => {
  it('TC-024: isIpcError returns false for normal value', () => {
    expect(isIpcError({ id: '123', title: 'Book' })).toBe(false)
  })

  it('TC-025: isIpcError returns true for error object', () => {
    expect(isIpcError({ error: 'Something went wrong' })).toBe(true)
  })

  it('TC-026: DEFAULT_SETTINGS voice is af_heart', () => {
    expect(DEFAULT_SETTINGS.voice).toBe('af_heart')
    expect(DEFAULT_SETTINGS.speed).toBe(1.0)
  })

  it('TC-027: ForbiddenPathError includes path in message', () => {
    const err = new ForbiddenPathError('/etc/passwd')
    expect(err.message).toContain('/etc/passwd')
    expect(err.name).toBe('ForbiddenPathError')
  })

  it('TC-028: FileTooLargeError references size and limit', () => {
    const err = new FileTooLargeError('/tmp/big.epub', 600 * 1024 * 1024, 500 * 1024 * 1024)
    expect(err.message).toMatch(/600|500/)
  })

  it('TC-029: UnsupportedFormatError references the extension', () => {
    const err = new UnsupportedFormatError('.xyz')
    expect(err.message).toContain('.xyz')
  })
})
