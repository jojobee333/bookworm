import { Worker } from 'worker_threads'
import path from 'path'
import { fileURLToPath } from 'url'
import type { ITtsEngine, TtsOptions, TtsSynthesisResult } from '../../../src/types/ports.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

interface WorkerMessage {
  type: 'ready' | 'audio' | 'error'
  wavData?: Uint8Array
  phonemes?: string
  error?: string
}

interface SynthesizeRequest {
  type: 'synthesize'
  text: string
  options: TtsOptions
}

interface LoadRequest {
  type: 'load'
}

type WorkerRequest = LoadRequest | SynthesizeRequest

export class KokoroAdapter implements ITtsEngine {
  private worker: Worker | null = null
  private ready = false

  private getWorkerPath(): string {
    return path.join(__dirname, 'workers/kokoro-worker.js')
  }

  async load(): Promise<void> {
    if (this.ready) return

    this.worker = new Worker(this.getWorkerPath())
    const worker = this.worker

    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        worker.off('message', handleMessage)
        worker.off('error', handleError)
        worker.off('exit', handleExit)
      }

      const handleMessage = (msg: WorkerMessage) => {
        if (msg.type === 'ready') {
          cleanup()
          this.ready = true
          resolve()
        } else if (msg.type === 'error') {
          cleanup()
          reject(new Error(msg.error ?? 'Kokoro worker failed to load'))
        }
      }

      const handleError = (error: Error) => {
        cleanup()
        reject(error)
      }

      const handleExit = (code: number) => {
        cleanup()
        reject(new Error(code === 0
          ? 'Kokoro worker exited before load completed'
          : `Kokoro worker exited with code ${code} before load completed`))
      }

      worker.on('message', handleMessage)
      worker.once('error', handleError)
      worker.once('exit', handleExit)
      worker.postMessage({ type: 'load' } satisfies WorkerRequest)
    })
  }

  async synthesize(text: string, options: TtsOptions): Promise<TtsSynthesisResult> {
    if (!this.worker || !this.ready) {
      throw new Error('KokoroAdapter: call load() before synthesize()')
    }

    const worker = this.worker

    return new Promise<TtsSynthesisResult>((resolve, reject) => {
      const cleanup = () => {
        worker.off('message', handleMessage)
        worker.off('error', handleError)
        worker.off('exit', handleExit)
      }

      const handleMessage = (msg: WorkerMessage) => {
        if (msg.type === 'audio' && msg.wavData) {
          cleanup()
          resolve({ wavData: msg.wavData, phonemes: msg.phonemes })
        } else if (msg.type === 'error') {
          cleanup()
          reject(new Error(msg.error ?? 'Kokoro synthesis failed'))
        }
      }

      const handleError = (error: Error) => {
        cleanup()
        reject(error)
      }

      const handleExit = (code: number) => {
        cleanup()
        reject(new Error(code === 0
          ? 'Kokoro worker exited during synthesis'
          : `Kokoro worker exited with code ${code} during synthesis`))
      }

      worker.on('message', handleMessage)
      worker.once('error', handleError)
      worker.once('exit', handleExit)
      worker.postMessage({ type: 'synthesize', text, options } satisfies WorkerRequest)
    })
  }

  isReady(): boolean {
    return this.ready
  }

  async terminate(): Promise<void> {
    if (this.worker) {
      await this.worker.terminate()
      this.worker = null
      this.ready = false
    }
  }
}
