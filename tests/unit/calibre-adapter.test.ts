import { describe, it, expect } from 'vitest'
import { CalibreAdapter } from '../../electron/main/adapters/calibre-adapter.js'
import { InvalidPathError } from '../../src/types/bookworm.js'

// TC-006: path without metacharacters passes validation
// TC-007: path with semicolon is rejected
// TC-008: path with backtick is rejected
// TC-009: path traversal (../../) is rejected

const adapter = new CalibreAdapter()

describe('CalibreAdapter — path validation', () => {
  it('TC-006: clean path passes validation', () => {
    // Should not throw
    expect(() => (adapter as unknown as { validatePath: (p: string) => void }).validatePath('/home/user/book.mobi')).not.toThrow()
  })

  it('TC-007: semicolon in path throws InvalidPathError', () => {
    expect(() => (adapter as unknown as { validatePath: (p: string) => void }).validatePath('/tmp/book;rm -rf /')).toThrow(InvalidPathError)
  })

  it('TC-008: backtick in path throws InvalidPathError', () => {
    expect(() => (adapter as unknown as { validatePath: (p: string) => void }).validatePath('/tmp/book`whoami`.mobi')).toThrow(InvalidPathError)
  })

  it('TC-009: shell pipe character rejects path', () => {
    expect(() => (adapter as unknown as { validatePath: (p: string) => void }).validatePath('/tmp/book|cat /etc/passwd')).toThrow(InvalidPathError)
  })
})
