import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TtsOptions } from '../../src/types/ports.js'

type MockWorkerLike = {
  messages: unknown[]
  postMessage: (message: unknown) => void
  terminate: () => Promise<number>
  emit: (eventName: string, ...args: unknown[]) => boolean
  listenerCount: (eventName: string) => number
}

const { workerInstances } = vi.hoisted(() => ({
  workerInstances: [] as MockWorkerLike[]
}))

vi.mock('worker_threads', async () => {
  const { EventEmitter } = await import('events')

  return {
    Worker: class MockWorker extends EventEmitter {
      readonly messages: unknown[] = []

      constructor(_filePath: string) {
        super()
        workerInstances.push(this as MockWorkerLike)
      }

      postMessage(message: unknown): void {
        this.messages.push(message)
      }

      async terminate(): Promise<number> {
        return 0
      }
    }
  }
})

import { KokoroAdapter } from '../../electron/main/adapters/kokoro-adapter.js'

const TTS_OPTIONS: TtsOptions = {
  voice: 'af_heart',
  speed: 1,
  pitch: 1,
  volume: 1
}

function getLatestWorker(): MockWorkerLike {
  const worker = workerInstances.at(-1)
  if (!worker) {
    throw new Error('Expected a worker instance to exist')
  }

  return worker
}

describe('KokoroAdapter', () => {
  beforeEach(() => {
    workerInstances.length = 0
  })

  it('reuses the same worker when load is requested concurrently', async () => {
    const adapter = new KokoroAdapter()

    const firstLoadPromise = adapter.load()
    const secondLoadPromise = adapter.load()

    expect(workerInstances).toHaveLength(1)

    const worker = getLatestWorker()
    worker.emit('message', { type: 'ready' })

    await expect(Promise.all([firstLoadPromise, secondLoadPromise])).resolves.toEqual([undefined, undefined])
    expect(adapter.isReady()).toBe(true)
  })

  it('rejects load when the worker exits before becoming ready', async () => {
    const adapter = new KokoroAdapter()
    const loadPromise = adapter.load()
    const worker = getLatestWorker()

    worker.emit('exit', 1)

    await expect(loadPromise).rejects.toThrow('exited with code 1 before load completed')
  })

  it('rejects synthesize when the worker emits an error and cleans up listeners', async () => {
    const adapter = new KokoroAdapter()
    const loadPromise = adapter.load()
    const worker = getLatestWorker()

    worker.emit('message', { type: 'ready' })
    await loadPromise

    const synthPromise = adapter.synthesize('Fear is the mind-killer.', TTS_OPTIONS)

    expect(worker.listenerCount('message')).toBe(1)
    expect(worker.listenerCount('error')).toBe(1)
    expect(worker.listenerCount('exit')).toBe(1)

    worker.emit('error', new Error('worker crashed'))

    await expect(synthPromise).rejects.toThrow('worker crashed')
    expect(worker.listenerCount('message')).toBe(0)
    expect(worker.listenerCount('error')).toBe(0)
    expect(worker.listenerCount('exit')).toBe(0)
  })

  it('rejects synthesize when the worker exits mid-request and cleans up listeners', async () => {
    const adapter = new KokoroAdapter()
    const loadPromise = adapter.load()
    const worker = getLatestWorker()

    worker.emit('message', { type: 'ready' })
    await loadPromise

    const synthPromise = adapter.synthesize('Litany against fear.', TTS_OPTIONS)
    worker.emit('exit', 1)

    await expect(synthPromise).rejects.toThrow('exited with code 1 during synthesis')
    expect(worker.listenerCount('message')).toBe(0)
    expect(worker.listenerCount('error')).toBe(0)
    expect(worker.listenerCount('exit')).toBe(0)
  })
})