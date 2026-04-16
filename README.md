# Bookworm

Desktop e-book reader with local AI text-to-speech powered by Kokoro WASM. Read your EPUB, PDF, TXT, MOBI, AZW, and AZW3 files aloud in a custom voice with precise speed and pitch control — entirely offline.

## Features

- **Kokoro TTS** (WASM, local, free) — 82M-parameter neural TTS running in a Node.js worker thread; no cloud calls, no API keys
- **Formats** — EPUB, PDF, TXT, MOBI, AZW, AZW3 (MOBI/AZW converted via Calibre, must be installed separately)
- **Playback controls** — play, pause, resume, stop; speed (0.5×–2.0×), pitch, volume
- **Library** — persistent SQLite library with reading position saved per book
- **Settings** — voice, speed, pitch, volume, and theme (light / dark / system) persisted locally

## Requirements

| Dependency | Version |
|---|---|
| Node.js | 20+ |
| pnpm | 9+ |
| Electron | 30 |
| Calibre | Latest (optional, for MOBI/AZW) |

## Quick Start

```bash
# Install dependencies
pnpm install

# Start in development mode
pnpm dev

# Run unit + integration tests
pnpm test

# Run e2e tests (requires built app)
pnpm build
pnpm test:e2e

# Package app for distribution
pnpm package
```

## Architecture

Hexagonal (Ports & Adapters):

```
src/types/ports.ts         ← domain interfaces (ports)
electron/main/adapters/    ← format parsers + Calibre + Kokoro (adapters)
electron/main/             ← domain services (LibraryService, TtsService, SettingsService)
electron/main/ipc-bridge.ts← IPC channel registrations
electron/preload/          ← contextBridge typed API
src/                       ← React 18 renderer
```

Key ADRs:
- **ADR-01** Hexagonal architecture — all external deps behind interfaces
- **ADR-03** Calibre via `execFile` with `shell: false` — no shell injection
- **ADR-04** Kokoro in `worker_threads.Worker` — main process stays responsive
- **ADR-05** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` in BrowserWindow

## Security Controls

| Threat | Control | File |
|---|---|---|
| T-01 XSS from EPUB HTML | DOMPurify sanitization | epub-adapter.ts |
| T-02 Path traversal | allowedDirs check | library-service.ts |
| T-03 Command injection | `execFile` + UNSAFE_PATH_CHARS | calibre-adapter.ts |
| T-04 XSS in metadata | React text node rendering | BookCard.tsx |
| T-05 DoS large file | 500 MB size limit | library-service.ts |
| T-06 IPC stack traces | try/catch sanitization | ipc-bridge.ts |
| T-07 External navigation | `will-navigate` guard | index.ts |

## License

MIT
