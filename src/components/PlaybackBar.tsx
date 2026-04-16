import React, { useEffect, useState } from 'react'
import type { Settings } from '../types/bookworm.js'
import { findVoiceOption, VOICE_GROUPS } from '../voices.js'

interface Props {
  title: string
  chapterLabel: string
  compact: boolean
  playing: boolean
  paused: boolean
  preparing: boolean
  canPlayPreparedAudio: boolean
  progressPercent: number
  progressLabel: string
  seekDisabled: boolean
  preparingLabel: string
  statusText: string
  detailText?: string | null
  onPlay: () => void
  onPlayPreparedAudio: () => void
  onSeek: (nextPercent: number) => void
  onPause: () => void
  onResume: () => void
  onStop: () => void
  settings: Settings | null
  onSettingsChange: (partial: Partial<Settings>) => void
}

export function PlaybackBar({
  title,
  chapterLabel,
  compact,
  playing,
  paused,
  preparing,
  canPlayPreparedAudio,
  progressPercent,
  progressLabel,
  seekDisabled,
  preparingLabel,
  statusText,
  detailText,
  onPlay,
  onPlayPreparedAudio,
  onSeek,
  onPause,
  onResume,
  onStop,
  settings,
  onSettingsChange
}: Props): React.JSX.Element {
  const [settingsExpanded, setSettingsExpanded] = useState(false)
  const selectedVoice = settings ? findVoiceOption(settings.voice) : undefined
  const playLabel = paused
    ? 'Resume'
    : preparing && !canPlayPreparedAudio
      ? preparingLabel
      : canPlayPreparedAudio
        ? 'Play now'
        : 'Play'
  const playAction = paused ? onResume : canPlayPreparedAudio ? onPlayPreparedAudio : onPlay
  const playDisabled = playing || (!paused && preparing && !canPlayPreparedAudio)
  const stopDisabled = !playing && !paused && !preparing

  useEffect(() => {
    if (compact) {
      setSettingsExpanded(false)
    }
  }, [compact])

  return (
    <section className={compact ? 'playback-bar playback-bar--compact' : 'playback-bar'} aria-label="Narration player">
      <div className="playback-bar__summary">
        <div className="playback-bar__eyebrow">Narration player</div>
        <div className="playback-bar__title">{title}</div>
        <div className="playback-bar__chapter">{chapterLabel}</div>
      </div>

      <div className="playback-bar__main">
        <div className="playback-bar__transport" aria-label="Playback controls">
          <button
            type="button"
            onClick={playAction}
            disabled={playDisabled}
            className={preparing && !canPlayPreparedAudio ? 'player-button player-button--loading' : 'player-button player-button--play'}
          >
            ▶ {playLabel}
          </button>
          <button
            type="button"
            onClick={onPause}
            disabled={!playing}
            className="player-button player-button--pause"
          >
            ⏸ Pause
          </button>
          <button
            type="button"
            onClick={onResume}
            disabled={!paused}
            className="player-button player-button--resume"
          >
            ▶ Resume
          </button>
          <button
            type="button"
            onClick={onStop}
            disabled={stopDisabled}
            className="player-button player-button--stop"
          >
            ⏹ Stop
          </button>
        </div>

        <div className="playback-bar__timeline">
          <div className="playback-bar__timeline-meta">
            <div className="playback-status" role="status" aria-live="polite">
              {statusText}
            </div>
            <div className="playback-bar__progress-label">{progressLabel}</div>
          </div>

          <label className="playback-bar__scrubber">
            <span className="playback-bar__scrubber-label">Chapter progress</span>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={progressPercent}
              aria-label="Chapter progress"
              aria-valuetext={progressLabel}
              disabled={seekDisabled}
              onChange={event => onSeek(parseInt(event.target.value, 10))}
            />
          </label>

          {detailText && (
            <div className="playback-status playback-status--detail" aria-live="polite">
              {detailText}
            </div>
          )}
        </div>
      </div>

      {settings && (
        <div className="playback-bar__settings-shell">
          <button
            type="button"
            className="playback-bar__settings-toggle"
            aria-expanded={settingsExpanded}
            onClick={() => setSettingsExpanded(previous => !previous)}
          >
            <span className="playback-bar__settings-toggle-label">Sound settings</span>
            <span className="playback-bar__settings-toggle-value">
              {settings.speed.toFixed(1)}× • {Math.round(settings.volume * 100)}%{selectedVoice ? ` • ${selectedVoice.label}` : ''}
            </span>
          </button>

          {settingsExpanded && (
            <div className="playback-bar__settings">
              <label className="playback-control">
                <span className="playback-control__label">Speed</span>
                <input
                  type="range" min="0.5" max="2" step="0.1"
                  value={settings.speed}
                  onChange={e => onSettingsChange({ speed: parseFloat(e.target.value) })}
                />
                <span className="playback-control__value">{settings.speed.toFixed(1)}×</span>
              </label>

              <label className="playback-control">
                <span className="playback-control__label">Volume</span>
                <input
                  type="range" min="0" max="1" step="0.05"
                  value={settings.volume}
                  onChange={e => onSettingsChange({ volume: parseFloat(e.target.value) })}
                />
                <span className="playback-control__value">{Math.round(settings.volume * 100)}%</span>
              </label>

              <label className="playback-control playback-control--voice">
                <span className="playback-control__label">Voice</span>
                <select
                  value={settings.voice}
                  onChange={e => onSettingsChange({ voice: e.target.value })}
                >
                  {VOICE_GROUPS.map(group => (
                    <optgroup key={group.group} label={group.group}>
                      {group.options.map(option => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {selectedVoice && <span className="playback-control-note">{selectedVoice.label} • {selectedVoice.locale}</span>}
              </label>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
