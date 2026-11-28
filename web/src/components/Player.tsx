import { useEffect, useRef, useState } from 'react'
import type { Channel } from '@retro-tv/schedule'
import { nowPlaying } from '@retro-tv/schedule'
import type { PictureMode } from '../hooks/usePictureMode'
import { useNoise, useStaticBurst } from '../effects/useFx'
import { useTunerSound } from '../effects/useTunerSound'
import { Osd } from './Osd'

interface PlayerProps {
  channel: Channel | null
  epoch: number
  nowSec: number
  mode: PictureMode
  osd: boolean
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
  onCycleMode,
  onToggleOsd,
}: PlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const noiseRef = useRef<HTMLCanvasElement>(null)
  const staticRef = useRef<HTMLCanvasElement>(null)
  const loadedIdRef = useRef<string | null>(null)
  const firstChannelRef = useRef(true)
  const playClick = useTunerSound()
  const [status, setStatus] = useState<'loading' | 'playing' | 'idle'>('idle')

  const np = channel ? nowPlaying(channel, epoch, nowSec) : null
  const crt = mode === 'crt' || mode === 'crt-vhs'
  const vhs = mode === 'vhs' || mode === 'crt-vhs'

  useNoise(noiseRef, vhs)
  useStaticBurst(staticRef, channel?.id ?? null)

  useEffect(() => {
    if (firstChannelRef.current) {
      firstChannelRef.current = false
      return
    }
    playClick()
  }, [channel?.id, playClick])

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

  const playerClass = 'player' + (crt ? ' crt-on' : '') + (vhs ? ' vhs-on' : '')

  return (
    <section className={playerClass}>
      <div className="screen">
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
        {osd && <Osd nowSec={nowSec} />}
      </div>

      <div className="now-banner">
        <span className="live-dot" aria-hidden>
          ●
        </span>
        <span className="live-text">LIVE</span>
        <span className="now-title">{np?.item.title}</span>
        {np?.item.year && <span className="now-year">{np.item.year}</span>}
        {np?.item.kind === 'video' && (
          <button className="start-over" onClick={startOver}>
            ↺ start over
          </button>
        )}
      </div>
      <div className="now-meta">
        <span>{np?.channel.name}</span>
        {np?.item.decade && (
          <>
            <span>·</span>
            <span>{np.item.decade}</span>
          </>
        )}
        {np?.item.tags?.[0] && (
          <>
            <span>·</span>
            <span>{np.item.tags[0]}</span>
          </>
        )}
        <span>·</span>
        <span>{np ? `up next: ${np.next?.title ?? '—'}` : ''}</span>
        <span>·</span>
        <span>{np ? formatRemaining(np.remainingSec) : ''} left</span>
        {status === 'loading' && <span className="loading-tag">buffering…</span>}
      </div>
      <div className="fx-controls">
        <button className="fx-btn" onClick={onCycleMode} title="Cycle picture mode">
          picture: {mode}
        </button>
        <button className="fx-btn" onClick={onToggleOsd} title="Toggle VCR on-screen display">
          osd: {osd ? 'on' : 'off'}
        </button>
      </div>
    </section>
  )
}
