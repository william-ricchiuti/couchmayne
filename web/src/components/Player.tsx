import { useEffect, useRef, useState } from 'react'
import type { Channel } from '@retro-tv/schedule'
import { nowPlaying } from '@retro-tv/schedule'

interface PlayerProps {
  channel: Channel | null
  epoch: number
  nowSec: number
}

function formatRemaining(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = s % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
  return `${m}:${String(ss).padStart(2, '0')}`
}

export function Player({ channel, epoch, nowSec }: PlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const loadedIdRef = useRef<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'playing' | 'idle'>('idle')

  const np = channel ? nowPlaying(channel, epoch, nowSec) : null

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

    // Only (re)load when the program changes; otherwise let it play on.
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

  return (
    <section className="player">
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
    </section>
  )
}
