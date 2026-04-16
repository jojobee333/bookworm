import React, { useEffect, useRef, useState } from 'react'
import type { Settings } from '../types/bookworm.js'
import { isIpcError } from '../types/bookworm.js'
import { applyThemePreference, dispatchThemePreference } from '../theme.js'
import { findVoiceOption, VOICE_GROUPS, VOICE_PREVIEW_TEXT } from '../voices.js'

export function SettingsView(): React.JSX.Element {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [saved, setSaved] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewPlaying, setPreviewPlaying] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioUrlRef = useRef<string | null>(null)

  useEffect(() => {
    window.bookworm.settings.get().then(r => {
      if (!isIpcError(r)) setSettings(r)
    })

    window.bookworm.tts.onAudioReady(event => {
      void playPreviewAudio(event.wavData, event.mimeType)
    })

    window.bookworm.tts.onError(event => {
      setPreviewLoading(false)
      setPreviewPlaying(false)
      setPreviewError(event.message)
    })

    return () => {
      cleanupPreviewAudio()
      window.bookworm.tts.removeAllListeners()
      void window.bookworm.tts.stop()
    }
  }, [])

  async function handleChange(partial: Partial<Settings>): Promise<void> {
    const result = await window.bookworm.settings.set(partial)
    if (!isIpcError(result)) {
      setSettings(prev => prev ? { ...prev, ...partial } : prev)
      if (partial.theme) {
        applyThemePreference(partial.theme)
        dispatchThemePreference(partial.theme)
      }
      setSaved(true)
      setTimeout(() => setSaved(false), 1500)
    }
  }

  async function handlePreview(): Promise<void> {
    if (!settings || previewLoading || previewPlaying) return

    setPreviewError(null)
    setPreviewLoading(true)

    const result = await window.bookworm.tts.start(
      {
        bookId: 'voice-preview',
        chapterIndex: 0,
        charOffset: 0,
        ...settings
      },
      VOICE_PREVIEW_TEXT
    )

    if (isIpcError(result)) {
      setPreviewLoading(false)
      setPreviewError(result.error)
    }
  }

  async function handleStopPreview(): Promise<void> {
    await window.bookworm.tts.stop()
    cleanupPreviewAudio()
    setPreviewLoading(false)
    setPreviewPlaying(false)
  }

  async function playPreviewAudio(wavData: Uint8Array, mimeType: string): Promise<void> {
    cleanupPreviewAudio()
    setPreviewLoading(false)

    const blob = new Blob([new Uint8Array(wavData)], { type: mimeType })
    const audioUrl = URL.createObjectURL(blob)
    const audio = new Audio(audioUrl)
    audio.volume = settings?.volume ?? 1
    audio.onended = () => {
      setPreviewPlaying(false)
      cleanupPreviewAudio()
    }

    audioRef.current = audio
    audioUrlRef.current = audioUrl

    try {
      await audio.play()
      setPreviewPlaying(true)
    } catch {
      cleanupPreviewAudio()
      setPreviewError('Voice preview failed to play')
    }
  }

  function cleanupPreviewAudio(): void {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.src = ''
      audioRef.current = null
    }

    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = null
    }
  }

  if (!settings) return <div className="page">Loading…</div>

  const selectedVoice = findVoiceOption(settings.voice)

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-copy">Tune voice, speed, and reading ambience for a more deliberate listening flow.</p>
        </div>
      </div>

      <div className="settings-card">
        <div className="settings-grid">
          {saved && (
            <div className="status-banner status-banner--success">
              Saved.
            </div>
          )}

          {previewError && (
            <div className="status-banner status-banner--error">
              {previewError}
            </div>
          )}

          <label className="field">
            Voice
            <select
              value={settings.voice}
              onChange={e => handleChange({ voice: e.target.value })}
            >
              {VOICE_GROUPS.map(group => (
                <optgroup key={group.group} label={group.group}>
                  {group.options.map(option => (
                    <option key={option.id} value={option.id}>{option.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>

          <div className="voice-preview-card">
            <div className="voice-preview-meta">
              <div className="voice-preview-title">
                {selectedVoice ? `${selectedVoice.label} preview` : 'Voice preview'}
              </div>
              <div className="voice-preview-copy">
                {selectedVoice ? `${selectedVoice.locale} • ${selectedVoice.summary}` : settings.voice}
              </div>
              {selectedVoice && <div className="voice-preview-badge">Voice ID: {selectedVoice.id}</div>}
            </div>

            <div className="voice-preview-actions">
              <button
                type="button"
                onClick={() => void handlePreview()}
                className="action-button"
                disabled={previewLoading || previewPlaying}
              >
                {previewLoading ? 'Preparing preview...' : previewPlaying ? 'Preview playing' : 'Preview voice'}
              </button>

              <button
                type="button"
                onClick={() => void handleStopPreview()}
                className="utility-button"
                disabled={!previewLoading && !previewPlaying}
              >
                Stop preview
              </button>
            </div>
          </div>

          <label className="field">
            Speed: {settings.speed.toFixed(1)}×
            <input
              type="range" min="0.5" max="2" step="0.1"
              value={settings.speed}
              onChange={e => handleChange({ speed: parseFloat(e.target.value) })}
            />
          </label>

          <label className="field">
            Pitch: {settings.pitch.toFixed(1)}
            <input
              type="range" min="0.5" max="2" step="0.1"
              value={settings.pitch}
              onChange={e => handleChange({ pitch: parseFloat(e.target.value) })}
            />
          </label>

          <label className="field">
            Volume: {Math.round(settings.volume * 100)}%
            <input
              type="range" min="0" max="1" step="0.05"
              value={settings.volume}
              onChange={e => handleChange({ volume: parseFloat(e.target.value) })}
            />
          </label>

          <label className="field">
            Theme
            <select
              value={settings.theme}
              onChange={e => handleChange({ theme: e.target.value as Settings['theme'] })}
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
        </div>
      </div>
    </div>
  )
}
