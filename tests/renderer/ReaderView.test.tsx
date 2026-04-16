import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { ReaderView } from '../../src/views/ReaderView.js'
import { DEFAULT_SETTINGS } from '../../src/types/bookworm.js'
import { installBookwormApi, sampleBook, sampleChapter, sampleNextChapter } from './bookworm-api.js'
import { failNextAudioPlay, getMockAudioInstances } from './audio-mock.js'

function getLatestPlaybackToken(api: ReturnType<typeof installBookwormApi>): string {
  return String(vi.mocked(api.tts.start).mock.calls.at(-1)?.[0]?.playbackToken ?? '')
}

async function waitForPlaybackStart(api: ReturnType<typeof installBookwormApi>, callCount = 1): Promise<void> {
  await waitFor(() => {
    expect(vi.mocked(api.tts.start)).toHaveBeenCalledTimes(callCount)
  })
}

describe('ReaderView', () => {
  it('warms the TTS engine as soon as the reader opens', async () => {
    const api = installBookwormApi()

    render(<ReaderView book={sampleBook} />)

    await waitFor(() => {
      expect(api.tts.warmup).toHaveBeenCalledTimes(1)
    })
  })

  it('shows a visible narration player with transport controls and a chapter scrubber', async () => {
    installBookwormApi()

    render(<ReaderView book={sampleBook} />)

    expect(await screen.findByLabelText(/narration player/i)).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: /chapter progress/i })).toHaveValue('0')
    expect(screen.getByRole('button', { name: /pause/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /resume/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /stop/i })).toBeDisabled()
  })

  it('loads chapter text and starts playback with the loaded book content', async () => {
    const api = installBookwormApi({
      library: {
        getChapterContent: vi.fn(async (_bookId: string, chapterIndex: number) => chapterIndex === 1 ? sampleNextChapter : sampleChapter)
      },
      settings: {
        get: vi.fn(async () => DEFAULT_SETTINGS)
      }
    })

    render(<ReaderView book={sampleBook} />)

    expect(await screen.findByLabelText(/chapter text/i)).toHaveTextContent(sampleChapter.text)
    await waitFor(() => {
      expect(api.tts.prepare).toHaveBeenCalledWith(
        expect.objectContaining({
          bookId: sampleBook.id,
          chapterIndex: 0,
          charOffset: 0,
          voice: DEFAULT_SETTINGS.voice
        }),
        sampleChapter.text
      )
    })
    await waitFor(() => {
      expect(api.tts.prepare).toHaveBeenCalledWith(
        expect.objectContaining({
          bookId: sampleBook.id,
          chapterIndex: 1,
          charOffset: 0,
          voice: DEFAULT_SETTINGS.voice
        }),
        sampleNextChapter.text
      )
    })

    fireEvent.click(await screen.findByRole('button', { name: /play/i }))

    await waitFor(() => {
      expect(api.tts.start).toHaveBeenCalledWith(
        expect.objectContaining({
          bookId: sampleBook.id,
          chapterIndex: 0,
          charOffset: 0,
          voice: DEFAULT_SETTINGS.voice
        }),
        sampleChapter.text
      )
    })
    expect(api.position.save).toHaveBeenCalledWith(sampleBook.id, sampleChapter.chapterIndex, 0)
  })

  it('lets the reader scrub chapter progress before starting narration', async () => {
    const api = installBookwormApi()
    const scrubbedOffset = sampleChapter.text.indexOf('mind-killer')

    render(<ReaderView book={sampleBook} />)

    const progressSlider = await screen.findByRole('slider', { name: /chapter progress/i })
    fireEvent.change(progressSlider, { target: { value: '50' } })

    await waitFor(() => {
      expect(api.position.save).toHaveBeenCalledWith(sampleBook.id, sampleChapter.chapterIndex, scrubbedOffset)
    })

    fireEvent.click(screen.getByRole('button', { name: /play/i }))

    await waitFor(() => {
      expect(api.tts.start).toHaveBeenCalledWith(
        expect.objectContaining({
          bookId: sampleBook.id,
          chapterIndex: 0,
          charOffset: scrubbedOffset,
          voice: DEFAULT_SETTINGS.voice
        }),
        sampleChapter.text.slice(scrubbedOffset)
      )
    })
  })

  it('resumes playback from the saved mid-chapter offset', async () => {
    const resumeOffset = sampleChapter.text.indexOf('mind-killer')
    const api = installBookwormApi({
      position: {
        get: vi.fn(async () => ({
          id: 'position-1',
          bookId: sampleBook.id,
          chapterIndex: 0,
          charOffset: resumeOffset,
          updatedAt: '2026-04-15T00:00:00.000Z'
        })),
        save: vi.fn(async () => ({ ok: true }))
      }
    })

    render(<ReaderView book={sampleBook} />)

    expect(await screen.findByText(/resume available from about/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /play/i }))

    await waitFor(() => {
      expect(api.tts.start).toHaveBeenCalledWith(
        expect.objectContaining({
          charOffset: resumeOffset,
          chapterIndex: 0
        }),
        sampleChapter.text.slice(resumeOffset)
      )
    })
  })

  it('anchors the active reading cursor to the current audio segment offset', async () => {
    const api = installBookwormApi()
    const segmentOffset = sampleChapter.text.indexOf('mind-killer')

    render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: segmentOffset,
        length: 'mind-killer'.length,
        isLastSegment: false
      })
    })

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(1)
    })

    await waitFor(() => {
      expect(screen.getByText('mind-killer.')).toHaveClass('chapter-word--active')
    })
  })

  it('scrolls the reader pane when the active word moves below the visible reader viewport', async () => {
    const api = installBookwormApi()
    const { container } = render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    const readerBody = container.querySelector('.reader-body') as HTMLDivElement | null
    expect(readerBody).not.toBeNull()

    Object.defineProperty(readerBody, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        x: 0,
        y: 100,
        top: 100,
        right: 600,
        bottom: 420,
        left: 0,
        width: 600,
        height: 320,
        toJSON: () => ({})
      })
    })

    vi.mocked(HTMLElement.prototype.scrollIntoView).mockClear()

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: sampleChapter.text.indexOf('mind-killer'),
        length: 'mind-killer'.length,
        isLastSegment: false
      })
    })

    await waitFor(() => {
      const activeWord = screen.getByText('mind-killer.')
      Object.defineProperty(activeWord, 'getBoundingClientRect', {
        configurable: true,
        value: () => ({
          x: 0,
          y: 430,
          top: 430,
          right: 280,
          bottom: 468,
          left: 120,
          width: 160,
          height: 38,
          toJSON: () => ({})
        })
      })

      expect(activeWord).toHaveClass('chapter-word--active')
      expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalled()
    })
  })

  it('does not fast-forward the cursor when future queued segments emit word-highlight events', async () => {
    const api = installBookwormApi()
    const firstSegmentOffset = sampleChapter.text.indexOf('Fear')
    const futureSegmentOffset = sampleChapter.text.indexOf('mind-killer')

    render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: firstSegmentOffset,
        length: 7,
        isLastSegment: false,
        wordTimings: [
          { startMs: 0, endMs: 400, charOffset: firstSegmentOffset, length: 4 },
          { startMs: 400, endMs: 700, charOffset: sampleChapter.text.indexOf('is'), length: 2 }
        ]
      })
    })

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(1)
    })

    await waitFor(() => {
      expect(screen.getByText('Fear')).toHaveClass('chapter-word--active')
    })

    await act(async () => {
      api.emitWordHighlight({
        charOffset: futureSegmentOffset,
        length: 'mind-killer'.length
      })
    })

    expect(screen.getByText('Fear')).toHaveClass('chapter-word--active')
  })

  it('shows a preparing state while narration audio is being synthesized', async () => {
    let resolveStart!: (value: { ok: boolean }) => void
    const startPromise = new Promise<{ ok: boolean }>((resolve) => {
      resolveStart = resolve
    })

    installBookwormApi({
      tts: {
        start: vi.fn(async () => startPromise)
      }
    })

    render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))

    expect(await screen.findByRole('button', { name: /warming audio/i })).toBeDisabled()

    resolveStart({ ok: true })
  })

  it('shows preparation progress while warming the first narration buffer', async () => {
    const api = installBookwormApi()

    render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    await act(async () => {
      api.emitPreparationProgress({
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        preparedSegments: 1,
        totalSegments: 4,
        bufferedSegments: 1,
        preparedDurationMs: 3200,
        minimumBufferMs: 5000,
        readyToPlay: false
      })
    })

    await waitFor(() => {
      expect(screen.getAllByText(/warming audio 1\/4 chunks with 3.2s of 5.0s buffered/i).length).toBeGreaterThan(0)
    })
    await waitFor(() => {
      expect(screen.getAllByText(/1 more chunk generating ahead/i).length).toBeGreaterThan(0)
    })
  })

  it('lets the user start playback manually when prepared audio is already queued', async () => {
    const api = installBookwormApi()

    render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    await act(async () => {
      api.emitPreparationProgress({
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        preparedSegments: 2,
        totalSegments: 5,
        bufferedSegments: 1,
        preparedDurationMs: 12000,
        minimumBufferMs: 12000,
        readyToPlay: true
      })
      api.emitAudioReady({
        wavData: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 0,
        length: 10,
        isLastSegment: false
      })
    })

    const playNowButton = await screen.findByRole('button', { name: /play now/i })
    fireEvent.click(playNowButton)

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(1)
    })
  })

  it('shows instant-continue messaging when playback catches up to synthesis', async () => {
    const api = installBookwormApi()

    render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 0,
        length: 10,
        isLastSegment: false
      })
    })

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(1)
    })

    await act(async () => {
      getMockAudioInstances()[0]?.finish()
    })

    await waitFor(() => {
      expect(screen.getAllByText(/waiting for the next audio chunk/i).length).toBeGreaterThan(0)
    })
    expect(await screen.findByText(/instant continue is active and resumes as soon as audio is ready/i)).toBeInTheDocument()
  })

  it('resumes as soon as the first queued chunk arrives after an underrun', async () => {
    const api = installBookwormApi()

    render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 0,
        length: 10,
        isLastSegment: false
      })
    })

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(1)
    })

    await act(async () => {
      getMockAudioInstances()[0]?.finish()
      api.emitPreparationProgress({
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        preparedSegments: 2,
        totalSegments: 5,
        bufferedSegments: 1,
        preparedDurationMs: 12000,
        minimumBufferMs: 12000,
        readyToPlay: true
      })
      api.emitAudioReady({
        wavData: new Uint8Array([4, 5, 6]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 10,
        length: 10,
        isLastSegment: false
      })
    })

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(2)
    })
  })

  it('cleans up TTS listeners on unmount', async () => {
    const api = installBookwormApi()
    const { unmount } = render(<ReaderView book={sampleBook} />)

    await screen.findByRole('button', { name: /play/i })
    const stopCallsBeforeUnmount = vi.mocked(api.tts.stop).mock.calls.length
    unmount()

    expect(api.tts.removeAllListeners).toHaveBeenCalledTimes(1)
    expect(vi.mocked(api.tts.stop).mock.calls.length).toBe(stopCallsBeforeUnmount + 1)
  })

  it('loads the saved chapter and can navigate to the next chapter', async () => {
    const api = installBookwormApi({
      library: {
        getChapterContent: vi.fn(async (_bookId: string, chapterIndex: number) => {
          return chapterIndex === 1 ? sampleNextChapter : sampleChapter
        })
      },
      position: {
        get: vi.fn(async () => ({
          id: 'position-1',
          bookId: sampleBook.id,
          chapterIndex: 0,
          charOffset: 0,
          updatedAt: '2026-04-14T00:00:00.000Z'
        })),
        save: vi.fn(async () => ({ ok: true }))
      }
    })

    render(<ReaderView book={sampleBook} />)

    expect(await screen.findByLabelText(/chapter text/i)).toHaveTextContent(sampleChapter.text)
    expect(screen.getAllByText(/chapter 1 \(1 \/ 12\)/i).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /previous chapter/i })).toBeDisabled()
    expect(api.position.save).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(api.tts.prepare).toHaveBeenCalledWith(
        expect.objectContaining({
          chapterIndex: 0,
          charOffset: 0
        }),
        sampleChapter.text
      )
    })

    fireEvent.click(screen.getByRole('button', { name: /next chapter/i }))

    expect(await screen.findByLabelText(/chapter text/i)).toHaveTextContent(sampleNextChapter.text)
    expect(screen.getAllByText(/chapter 2 \(2 \/ 12\)/i).length).toBeGreaterThan(0)
    expect(api.library.getChapterContent).toHaveBeenCalledWith(sampleBook.id, 1)
    expect(screen.getByRole('button', { name: /previous chapter/i })).not.toBeDisabled()
    expect(api.position.save).toHaveBeenCalledWith(sampleBook.id, sampleNextChapter.chapterIndex, 0)
    expect(api.tts.prepare).toHaveBeenCalledWith(
      expect.objectContaining({
        chapterIndex: 1,
        charOffset: 0
      }),
      sampleNextChapter.text
    )
  })

  it('prefetches the next chapter narration in the background', async () => {
    const api = installBookwormApi({
      library: {
        getChapterContent: vi.fn(async (_bookId: string, chapterIndex: number) => chapterIndex === 1 ? sampleNextChapter : sampleChapter)
      }
    })

    render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)

    await waitFor(() => {
      expect(api.library.getChapterContent).toHaveBeenCalledWith(sampleBook.id, 1)
    })

    await waitFor(() => {
      expect(api.tts.prepare).toHaveBeenCalledWith(
        expect.objectContaining({
          chapterIndex: 1,
          charOffset: 0,
          voice: DEFAULT_SETTINGS.voice
        }),
        sampleNextChapter.text
      )
    })
  })

  it('stops active narration and ignores stale audio events when changing chapters', async () => {
    const api = installBookwormApi({
      library: {
        getChapterContent: vi.fn(async (_bookId: string, chapterIndex: number) => chapterIndex === 1 ? sampleNextChapter : sampleChapter)
      }
    })

    render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    const stopCallsBeforePlayback = vi.mocked(api.tts.stop).mock.calls.length

    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 0,
        length: sampleChapter.text.length,
        isLastSegment: false
      })
    })

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(1)
    })

    fireEvent.click(screen.getByRole('button', { name: /next chapter/i }))

    await waitFor(() => {
      expect(screen.getAllByText(/chapter 2 \(2 \/ 12\)/i).length).toBeGreaterThan(0)
    })
    expect(vi.mocked(api.tts.stop).mock.calls.length).toBe(stopCallsBeforePlayback + 1)

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([4, 5, 6]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 0,
        length: sampleChapter.text.length,
        isLastSegment: false
      })
    })

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(1)
    })
  })

  it('ignores stale audio events that arrive during the chapter transition window', async () => {
    let resolveNextChapter!: (chapter: typeof sampleNextChapter) => void
    const nextChapterPromise = new Promise<typeof sampleNextChapter>(resolve => {
      resolveNextChapter = resolve
    })

    const api = installBookwormApi({
      library: {
        getChapterContent: vi.fn(async (_bookId: string, chapterIndex: number) => {
          if (chapterIndex === 1) {
            return nextChapterPromise
          }

          return sampleChapter
        })
      }
    })

    render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 0,
        length: sampleChapter.text.length,
        isLastSegment: false
      })
    })

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(1)
    })

    fireEvent.click(screen.getByRole('button', { name: /next chapter/i }))

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([4, 5, 6]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 0,
        length: sampleChapter.text.length,
        isLastSegment: false
      })
    })

    expect(getMockAudioInstances()).toHaveLength(1)

    resolveNextChapter(sampleNextChapter)

    await waitFor(() => {
      expect(screen.getAllByText(/chapter 2 \(2 \/ 12\)/i).length).toBeGreaterThan(0)
    })
    expect(getMockAudioInstances()).toHaveLength(1)
  })

  it('silences the current audio immediately while chapter navigation is waiting on stop IPC', async () => {
    let resolveStop!: () => void
    const stopPromise = new Promise<{ ok: boolean }>(resolve => {
      resolveStop = () => resolve({ ok: true })
    })
    const stopMock = vi.fn()
      .mockResolvedValueOnce({ ok: true })
      .mockImplementationOnce(async () => stopPromise)

    const api = installBookwormApi({
      library: {
        getChapterContent: vi.fn(async (_bookId: string, chapterIndex: number) => chapterIndex === 1 ? sampleNextChapter : sampleChapter)
      },
      tts: {
        stop: stopMock
      }
    })

    render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 0,
        length: sampleChapter.text.length,
        isLastSegment: false
      })
    })

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(1)
    })

    fireEvent.click(screen.getByRole('button', { name: /next chapter/i }))

    expect(getMockAudioInstances()[0]?.pause).toHaveBeenCalled()

    resolveStop()

    await waitFor(() => {
      expect(screen.getAllByText(/chapter 2 \(2 \/ 12\)/i).length).toBeGreaterThan(0)
    })
  })

  it('recovers from audio playback failures and can start later segments', async () => {
    const api = installBookwormApi()
    render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    failNextAudioPlay()
    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 0,
        length: 10,
        isLastSegment: false
      })
    })

    expect(await screen.findByText(/audio playback failed/i)).toBeInTheDocument()

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([4, 5, 6]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 10,
        length: 10,
        isLastSegment: false
      })
    })

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(2)
    })
    expect(getMockAudioInstances()[1]?.play).toHaveBeenCalledTimes(1)
  })

  it('continues with already queued segments after the current audio fails to play', async () => {
    const api = installBookwormApi()
    render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    failNextAudioPlay()

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 0,
        length: 10,
        isLastSegment: false
      })
      api.emitAudioReady({
        wavData: new Uint8Array([4, 5, 6]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 10,
        length: 10,
        isLastSegment: false
      })
    })

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(2)
    })
    expect(getMockAudioInstances()[1]?.play).toHaveBeenCalledTimes(1)
  })

  it('reports chapter completion only after the final audio segment ends', async () => {
    const finalBook = { ...sampleBook, totalChapters: 1 }
    const finalChapter = {
      chapterIndex: 0,
      title: 'Final Chapter',
      text: 'The final words land here.',
      totalChapters: 1
    }
    const api = installBookwormApi({
      library: {
        getChapterContent: vi.fn(async () => finalChapter)
      }
    })

    render(<ReaderView book={finalBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 0,
        length: finalChapter.text.length,
        isLastSegment: true
      })
    })

    expect(api.tts.completeChapterPlayback).not.toHaveBeenCalled()

    await act(async () => {
      getMockAudioInstances()[0]?.finish()
    })

    await waitFor(() => {
      expect(api.tts.completeChapterPlayback).toHaveBeenCalledWith(0)
    })
  })

  it('recovers from resume playback failures by advancing to queued audio', async () => {
    const api = installBookwormApi()
    render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 0,
        length: 10,
        isLastSegment: false
      })
      api.emitAudioReady({
        wavData: new Uint8Array([4, 5, 6]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 10,
        length: 10,
        isLastSegment: false
      })
    })

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(1)
    })

    fireEvent.click(screen.getByRole('button', { name: /pause/i }))
    failNextAudioPlay()
    fireEvent.click(await screen.findByRole('button', { name: /resume/i }))

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(2)
    })
    expect(getMockAudioInstances()[1]?.play).toHaveBeenCalledTimes(1)
  })

  it('uses resume instead of restarting when Play is pressed while narration is paused', async () => {
    const api = installBookwormApi()
    const { container } = render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 0,
        length: 10,
        isLastSegment: false
      })
    })

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(1)
    })

    fireEvent.click(screen.getByRole('button', { name: /pause/i }))

    const primaryButton = container.querySelector('.player-button--play')
    expect(primaryButton).not.toBeNull()

    await waitFor(() => {
      expect(primaryButton).toHaveTextContent(/resume/i)
    })

    fireEvent.click(primaryButton as HTMLButtonElement)

    await waitFor(() => {
      expect(api.tts.resume).toHaveBeenCalledTimes(1)
    })
    expect(api.tts.start).toHaveBeenCalledTimes(1)
    expect(getMockAudioInstances()[0]?.play).toHaveBeenCalledTimes(2)
  })

  it('ignores stale same-chapter audio after stop but accepts audio after a clean restart', async () => {
    const api = installBookwormApi()
    render(<ReaderView book={sampleBook} />)

    await screen.findByLabelText(/chapter text/i)
    fireEvent.click(screen.getByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api)

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: getLatestPlaybackToken(api),
        charOffset: 0,
        length: 10,
        isLastSegment: false
      })
    })

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(1)
    })

    const stalePlaybackToken = getLatestPlaybackToken(api)
    fireEvent.click(screen.getByRole('button', { name: /stop/i }))

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([4, 5, 6]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: stalePlaybackToken,
        charOffset: 10,
        length: 10,
        isLastSegment: false
      })
    })

    expect(getMockAudioInstances()).toHaveLength(1)

    fireEvent.click(await screen.findByRole('button', { name: /play/i }))
    await waitForPlaybackStart(api, 2)

    const restartedPlaybackToken = getLatestPlaybackToken(api)

    await act(async () => {
      api.emitAudioReady({
        wavData: new Uint8Array([7, 8, 9]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: stalePlaybackToken,
        charOffset: 0,
        length: 10,
        isLastSegment: false
      })
      api.emitAudioReady({
        wavData: new Uint8Array([10, 11, 12]),
        mimeType: 'audio/wav',
        chapterIndex: 0,
        playbackToken: restartedPlaybackToken,
        charOffset: 0,
        length: 10,
        isLastSegment: false
      })
    })

    await waitFor(() => {
      expect(getMockAudioInstances()).toHaveLength(2)
    })
  })
})