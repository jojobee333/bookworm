import { ipcMain, BrowserWindow, dialog, type OpenDialogOptions } from 'electron'
import type { LibraryService } from './library-service.js'
import type { TtsService } from './tts-service.js'
import type { SettingsService } from './settings-service.js'
import type { Settings, TtsAudioEvent, TtsErrorEvent, TtsPreparationEvent, TtsStartOptions } from '../../src/types/bookworm.js'

/**
 * Registers all ipcMain.handle channels.
 * Security T-06: all handlers are wrapped in try/catch — only sanitized
 * { error: string } objects are returned to the renderer; never raw stack traces.
 */
export function registerIpcHandlers(
  libService: LibraryService,
  ttsService: TtsService,
  settingsService: SettingsService,
  getWindow: () => BrowserWindow | null
): void {

  const safe = <T>(fn: () => Promise<T> | T) =>
    async (): Promise<T | { error: string }> => {
      try {
        return await fn()
      } catch (err) {
        // Log full details internally; return only a user-safe message
        console.error('[ipc error]', err)
        const message = err instanceof Error ? err.message : 'An unexpected error occurred'
        return { error: message }
      }
    }

  // ── Library ────────────────────────────────────────────
  ipcMain.handle('library:import', () =>
    safe(async () => {
      const dialogOptions: OpenDialogOptions = {
        properties: ['openFile'],
        filters: [
          { name: 'E-books', extensions: ['epub', 'pdf', 'txt', 'mobi', 'azw', 'azw3'] }
        ]
      }
      const window = getWindow()
      const result = window
        ? await dialog.showOpenDialog(window, dialogOptions)
        : await dialog.showOpenDialog(dialogOptions)

      if (result.canceled || result.filePaths.length === 0) {
        return null
      }

      return libService.importBookFromDialog(result.filePaths[0])
    })()
  )

  ipcMain.handle('library:list', safe(() => libService.listBooks()))

  ipcMain.handle('library:getChapterContent', (_e, bookId: string, chapterIndex: number) =>
    safe(() => libService.getChapterContent(bookId, chapterIndex))()
  )

  ipcMain.handle('library:remove', (_e, bookId: string) =>
    safe(() => { libService.removeBook(bookId); return { ok: true } })()
  )

  // ── TTS ────────────────────────────────────────────────
  ipcMain.handle('tts:warmup', safe(() => ttsService.warmup().then(() => ({ ok: true }))))

  ipcMain.handle('tts:prepare', (_e, options: TtsStartOptions, chunkText: string) =>
    safe(() => ttsService.prepare(options, chunkText).then(() => ({ ok: true })))()
  )

  ipcMain.handle('tts:start', (_e, options: TtsStartOptions, chunkText: string) =>
    safe(() => ttsService.start(options, chunkText).then(() => ({ ok: true })))()
  )

  ipcMain.handle('tts:pause', safe(() => { ttsService.pause(); return { ok: true } }))

  ipcMain.handle('tts:resume', safe(() => { ttsService.resume(); return { ok: true } }))

  ipcMain.handle('tts:stop', safe(() => { ttsService.stop(); return { ok: true } }))

  ipcMain.handle('tts:completeChapterPlayback', (_e, chapterIndex: number) =>
    safe(() => { ttsService.notifyChapterPlaybackEnded(chapterIndex); return { ok: true } })()
  )

  // Forward TTS events to renderer
  ttsService.onWordHighlight((event) => {
    getWindow()?.webContents.send('tts:wordHighlight', event)
  })

  ttsService.onChapterEnd((event) => {
    getWindow()?.webContents.send('tts:chapterEnd', event)
  })

  ttsService.onAudioReady((event: TtsAudioEvent) => {
    getWindow()?.webContents.send('tts:audioReady', event)
  })

  ttsService.onPreparationProgress((event: TtsPreparationEvent) => {
    getWindow()?.webContents.send('tts:preparationProgress', event)
  })

  ttsService.onError((event: TtsErrorEvent) => {
    getWindow()?.webContents.send('tts:error', event)
  })

  // ── Settings ───────────────────────────────────────────
  ipcMain.handle('settings:get', safe(() => settingsService.get()))

  ipcMain.handle('settings:set', (_e, partial: Partial<Settings>) =>
    safe(() => { settingsService.set(partial); return { ok: true } })()
  )

  // ── Reading position ───────────────────────────────────
  ipcMain.handle('position:save', (_e, bookId: string, chapterIndex: number, charOffset: number) =>
    safe(() => { libService.savePosition(bookId, chapterIndex, charOffset); return { ok: true } })()
  )

  ipcMain.handle('position:get', (_e, bookId: string) =>
    safe(() => libService.getPosition(bookId))()
  )
}
