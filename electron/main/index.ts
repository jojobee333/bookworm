import { app, BrowserWindow } from 'electron'
import path from 'path'
import { fileURLToPath } from 'url'
import { Repository } from './repository.js'
import { InMemoryRepository } from './in-memory-repository.js'
import { LibraryService } from './library-service.js'
import { SettingsService } from './settings-service.js'
import { TtsService } from './tts-service.js'
import { KokoroAdapter } from './adapters/kokoro-adapter.js'
import { EpubAdapter } from './adapters/epub-adapter.js'
import { PdfAdapter } from './adapters/pdf-adapter.js'
import { TxtAdapter } from './adapters/txt-adapter.js'
import { CalibreAdapter } from './adapters/calibre-adapter.js'
import { MobiAdapter } from './adapters/mobi-adapter.js'
import { registerIpcHandlers } from './ipc-bridge.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,         // Security: isolate renderer from main
      nodeIntegration: false,         // Security: no Node.js in renderer
      webSecurity: true,              // Security: enforce same-origin
      allowRunningInsecureContent: false,
      sandbox: true                   // Security: sandbox renderer process
    }
  })

  // Security T-07: block navigation to external URLs (allow localhost in dev)
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const parsed = new URL(url)
    const isLocalDev = process.env['NODE_ENV'] === 'development' && parsed.hostname === 'localhost'
    if (!isLocalDev && !['app:', 'file:'].includes(parsed.protocol)) {
      event.preventDefault()
    }
  })

  // Security T-07: open external links in system browser, not Electron
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const parsed = new URL(url)
    if (!['app:', 'file:'].includes(parsed.protocol)) {
      import('electron').then(({ shell }) => shell.openExternal(url))
      return { action: 'deny' }
    }
    return { action: 'allow' }
  })

  if (process.env['NODE_ENV'] === 'development') {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'] ?? 'http://localhost:5173')
    if (process.env['BOOKWORM_OPEN_DEVTOOLS'] === '1') {
      mainWindow.webContents.openDevTools()
    }
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../index.html'))
  }
}

app.whenReady().then(async () => {
  const dbPath = path.join(app.getPath('userData'), 'bookworm.db')
  const downloadDir = app.getPath('downloads')
  const documentsDir = app.getPath('documents')

  let repo: Repository | InMemoryRepository
  try {
    repo = new Repository(dbPath)
  } catch (err) {
    // better-sqlite3 native bindings not compiled — log warning and use in-memory fallback
    console.warn('[Bookworm] SQLite native bindings unavailable — library will not persist between restarts.\n  To enable: run `pnpm exec electron-rebuild -f -w better-sqlite3` after installing VS C++ Build Tools.')
    repo = new InMemoryRepository()
  }

  const calibreAdapter = new CalibreAdapter()
  const parsers = [
    new EpubAdapter(),
    new PdfAdapter(),
    new TxtAdapter(),
    new MobiAdapter(calibreAdapter)
  ]
  const libService = new LibraryService(parsers, repo, [downloadDir, documentsDir])
  const settingsService = new SettingsService(repo)
  const kokoroAdapter = new KokoroAdapter()
  const ttsService = new TtsService(kokoroAdapter)

  // Eagerly load Kokoro WASM in background — don't block app startup
  kokoroAdapter.load().catch(err => console.error('Kokoro load error:', err))

  registerIpcHandlers(libService, ttsService, settingsService, () => mainWindow)
  createWindow()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
