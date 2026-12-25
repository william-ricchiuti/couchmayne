import { useCallback, useEffect, useRef, useState } from 'react'
import type { Channel } from '@couchmayne/schedule'
import { nowPlaying } from '@couchmayne/schedule'
import type { PictureMode } from '../hooks/usePictureMode'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useNoise, useStaticBurst } from '../effects/useFx'
import { useTunerSound } from '../effects/useTunerSound'
import { channelIdentity } from '../channels'

interface PlayerProps {
  channel: Channel | null
  epoch: number
  nowSec: number
  mode: PictureMode
  osd: boolean
  isFavorite: boolean
  onToggleFavorite?: () => void
  onCycleMode: () => void
  onToggleOsd: () => void
}

function formatRemaining(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = s % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
  return `${m}:${String(ss).padStart(2, '0')}`
}

export function Player({
  channel,
  epoch,
  nowSec,
  mode,
  osd,
  isFavorite,
  onToggleFavorite,
  onCycleMode,
  onToggleOsd,
}: PlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const noiseRef = useRef<HTMLCanvasElement>(null)
  const staticRef = useRef<HTMLCanvasElement>(null)
  const loadedIdRef = useRef<string | null>(null)
  const { clickOn, toggleClick } = useTunerSound(channel?.id ?? null, videoRef)
  const calm = useReducedMotion()
  const [status, setStatus] = useState<'loading' | 'playing' | 'idle'>('idle')
  const [infoVisible, setInfoVisible] = useState(true)
  const hideTimer = useRef<number | undefined>(undefined)

  const showInfo = useCallback(() => {
    setInfoVisible(true)
    window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => setInfoVisible(false), 4000)
  }, [])

  useEffect(() => {
    showInfo()
    return () => window.clearTimeout(hideTimer.current)
  }, [channel?.id, showInfo])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'i' || e.key === 'I') setInfoVisible((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const np = channel ? nowPlaying(channel, epoch, nowSec) : null
  const crt = mode === 'crt' || mode === 'crt-vhs'
  const vhs = mode === 'vhs' || mode === 'crt-vhs'

  useNoise(noiseRef, vhs && !calm)
  useStaticBurst(staticRef, channel?.id ?? null, !calm)

  useEffect(() => {
    if (!channel) {
      loadedIdRef.current = null
      setStatus('idle')
      return
    }

    const v = videoRef.current
    if (!v) return

    if (np && np.item.kind === 'break') {
      if (loadedIdRef.current !== np.item.id) {
        loadedIdRef.current = np.item.id
        v.removeAttribute('src')
        v.load()
        setStatus('idle')
      }
      return
    }

    if (!np || !np.item.mp4Url) {
      setStatus('idle')
      return
    }

    if (loadedIdRef.current === np.item.id) return

    loadedIdRef.current = np.item.id
    setStatus('loading')
    v.src = np.item.mp4Url
    v.load()

    const seekAndPlay = () => {
      try {
        v.currentTime = np.offsetSec
      } catch {
        /* some files disallow seeks until ready */
      }
      void v.play().catch(() => {
        /* autoplay may be blocked until interaction */
      })
      setStatus('playing')
    }

    v.addEventListener('loadedmetadata', seekAndPlay, { once: true })
    v.addEventListener('canplay', seekAndPlay, { once: true })
    return () => {
      v.removeEventListener('loadedmetadata', seekAndPlay)
      v.removeEventListener('canplay', seekAndPlay)
    }
  }, [channel, np?.item.id, np?.item.mp4Url, np?.item.kind, np?.offsetSec])

  const startOver = () => {
    const v = videoRef.current
    if (!v || !np || np.item.kind !== 'video') return
    try {
      v.currentTime = 0
      void v.play().catch(() => {
        /* ignore */
      })
    } catch {
      /* ignore */
    }
  }

  if (!channel) {
    return (
      <section className="player">
        <div className="player-empty">select a channel</div>
      </section>
    )
  }

  const id = channelIdentity(channel)
  const progressPct = np ? Math.min(100, Math.max(0, (np.offsetSec / np.item.durationSec) * 100)) : 0
  const playerClass = 'player' + (crt ? ' crt-on' : '') + (vhs ? ' vhs-on' : '')

  return (
    <section className={playerClass}>
      <div className="screen" onMouseMove={showInfo}>
        {np?.item.kind === 'break' ? (
          <div className="break-card">
            <div className="break-label">SHORT BREAK</div>
            <div className="break-title">{np.item.title}</div>
          </div>
        ) : (
          <video
            ref={videoRef}
            className="video"
            controls
            playsInline
            poster={np?.item.posterUrl}
          />
        )}

        <div className="fx scanlines" aria-hidden />
        <div className="fx grille" aria-hidden />
        <div className="fx vignette" aria-hidden />
        <div className="fx flicker" aria-hidden />
        <canvas ref={noiseRef} className="fx noise" width={640} height={360} aria-hidden />
        <canvas ref={staticRef} className="fx static" width={640} height={360} aria-hidden />
        {osd && (
          <div className="osd">
            <div className="osd-rec">
              <span className="rec-dot">●</span> REC {new Date(nowSec * 1000).toLocaleTimeString([], { hour12: false })}
            </div>
            <div className="osd-play">
              PLAY ▶ <span className="osd-sp">SP</span>
            </div>
          </div>
        )}

        <div className="live">
          <i /> LIVE
        </div>

        <div className={'infobar' + (infoVisible ? '' : ' off')}>
          <span className="badge" style={{ background: id.color }}>
            {id.mono}
          </span>
          <div className="ib-mid">
            <div className="ib-top">
              {channel.number} {channel.name}
            </div>
            <div className="ib-title">{np?.item.title}</div>
            <div className="ib-meta">
              {np?.item.year ? `${np.item.year} · ` : ''}
              {Math.round((np?.item.durationSec ?? 0) / 60)} min
              {np?.item.decade ? ` · ${np.item.decade}` : ''}
              {np?.item.tags?.[0] ? ` · ${np.item.tags[0]}` : ''}
            </div>
            <div className="ib-prog">
              <i style={{ width: `${progressPct}%` }} />
            </div>
          </div>
          <div className="ib-side">
            <span className="led">{channel.number}</span>
            <br />
            <b>NEXT</b> {np?.next?.title ?? '—'}
            <br />
            {np ? formatRemaining(np.remainingSec) : ''} left
          </div>
        </div>
      </div>

      <div className="ctrl">
        {onToggleFavorite && (
          <button className="fav-btn" onClick={onToggleFavorite}>
            {isFavorite ? '★' : '☆'} favorite
          </button>
        )}
        {np?.item.kind === 'video' && (
          <button className="start-over" onClick={startOver}>
            ↺ start over
          </button>
        )}
        <button className="fx-btn" onClick={onCycleMode} title="Cycle picture mode">
          picture: {mode}
        </button>
        <button className="fx-btn" onClick={onToggleOsd} title="Toggle VCR on-screen display">
          osd: {osd ? 'on' : 'off'}
        </button>
        <button className="fx-btn" onClick={toggleClick} aria-pressed={clickOn}>
          tuner click: {clickOn ? 'on' : 'off'}
        </button>
        {status === 'loading' && <span className="ctrl-note">buffering…</span>}
      </div>
    </section>
  )
}
