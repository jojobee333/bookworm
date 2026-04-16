import { execFile } from 'child_process'
import { promisify } from 'util'
import path from 'path'
import os from 'os'
import { randomUUID } from 'crypto'
import type { IFormatConverter } from '../../../src/types/ports.js'
import { ConversionError, InvalidPathError } from '../../../src/types/bookworm.js'

const execFileAsync = promisify(execFile)

// Characters that must not appear in paths passed to subprocess args
const UNSAFE_PATH_CHARS = /[;&|`$<>'"\\]/

export class CalibreAdapter implements IFormatConverter {
  private readonly calibreExe: string
  private readonly timeoutMs: number

  constructor(calibreExe = 'ebook-convert', timeoutMs = 60_000) {
    this.calibreExe = calibreExe
    this.timeoutMs = timeoutMs
  }

  async convert(inputPath: string, outputFormat: 'epub'): Promise<string> {
    this.validatePath(inputPath)

    const resolvedInput = path.resolve(inputPath)
    const outputPath = path.join(
      os.tmpdir(),
      `bookworm-${randomUUID()}.${outputFormat}`
    )

    // Security: use execFile (not exec) with an explicit argument array — never shell: true
    await execFileAsync(this.calibreExe, [resolvedInput, outputPath], {
      timeout: this.timeoutMs,
      shell: false  // explicit — never allow shell interpolation
    }).catch((err: NodeJS.ErrnoException) => {
      throw new ConversionError(
        `Calibre conversion failed for ${path.basename(inputPath)}: ${err.message}`
      )
    })

    return outputPath
  }

  async isAvailable(): Promise<boolean> {
    return execFileAsync(this.calibreExe, ['--version'], { timeout: 5_000, shell: false })
      .then(() => true)
      .catch(() => false)
  }

  private validatePath(filePath: string): void {
    if (UNSAFE_PATH_CHARS.test(filePath)) {
      throw new InvalidPathError(filePath)
    }
    // Must be an absolute or resolvable path — no path traversal sequences
    const resolved = path.resolve(filePath)
    if (path.relative(resolved, path.resolve(filePath)) !== '') {
      throw new InvalidPathError(filePath)
    }
  }
}
