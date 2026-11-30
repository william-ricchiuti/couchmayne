import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Channel, ScheduleDoc } from '@couchmayne/schedule'
import { Guide } from './components/Guide'
import { EpgGrid } from './components/EpgGrid'
import { Player } from './components/Player'
import { useOsd, usePictureMode } from './hooks/usePictureMode'

const DATA_URL = '/data/channels.json'
const SHOW_GREY_KEY = 'couchmayne-show-grey'
const FAVORITES_KEY = 'couchmayne-favorites'

function useScheduleDoc() {
  const [doc, setDoc] = useState<ScheduleDoc | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch(DATA_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<ScheduleDoc>
      })
      .then((d) => {
        if (!cancelled) setDoc(d)
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message)
      })
    return () => {
      cancelled = true
    }
  }, [])

  return { doc, error }
}

function useFavorites() {
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_KEY)
      return new Set(raw ? (JSON.parse(raw) as string[]) : [])
    } catch {
      return new Set<string>()
    }
  })

  const persist = (next: Set<string>) => {
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify([...next]))
    } catch {
      /* storage blocked */
    }
  }

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      persist(next)
      return next
    })
  }, [])

  return { favorites, toggleFavorite }
}

export default function App() {
  const { doc, error } = useScheduleDoc()
  const { favorites, toggleFavorite } = useFavorites()
  const [showGrey, setShowGrey] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem(SHOW_GREY_KEY)
      return v === null ? true : v === '1'
    } catch {
      return true
    }
  })
  const [favOnly, setFavOnly] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [view, setView] = useState<'now' | 'guide'>('now')
  const [nowSec, setNowSec] = useState<number>(() => Math.floor(Date.now() / 1000))
  const { mode, cycle } = usePictureMode()
  const { osd, toggle: toggleOsd } = useOsd()

  useEffect(() => {
    const id = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000)
    return () => clearInterval(id)
  }, [])

  const toggleGrey = useCallback(() => {
    setShowGrey((v) => {
      const next = !v
      try {
        localStorage.setItem(SHOW_GREY_KEY, next ? '1' : '0')
      } catch {
        /* storage blocked */
      }
      return next
    })
  }, [])

  const tuneTo = useCallback((id: string) => {
    setSelectedId(id)
    setView('now')
  }, [])

  const channels: Channel[] = useMemo(
    () => (doc ? (showGrey ? doc.channels : doc.channels.filter((c) => c.tier === 'clean')) : []),
    [doc, showGrey],
  )

  const visible = useMemo(
    () => (favOnly ? channels.filter((c) => favorites.has(c.id)) : channels),
    [channels, favOnly, favorites],
  )

  const selected = visible.find((c) => c.id === selectedId) ?? visible[0] ?? null

  useEffect(() => {
    let buf = ''
    let timer: number | undefined
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (!/^\d$/.test(e.key)) return
      buf += e.key
      if (buf.length > 3) buf = buf.slice(1)
      const n = Number.parseInt(buf, 10)
      const ch = channels.find((c) => c.number === n)
      if (ch) {
        tuneTo(ch.id)
        buf = ''
        return
      }
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        buf = ''
      }, 1200)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.clearTimeout(timer)
    }
  }, [channels, tuneTo])

  if (error) {
    return (
      <div className="boot">
        <h1>CouchMayne</h1>
        <p>Could not load the schedule ({error}).</p>
        <p>Run <code>npm run curate</code> to generate <code>web/public/data/channels.json</code>.</p>
      </div>
    )
  }

  if (!doc) {
    return (
      <div className="boot">
        <h1>CouchMayne</h1>
        <p>Loading channels…</p>
      </div>
    )
  }

  const now = new Date(nowSec * 1000)
  const clock = now
    .toLocaleString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .toUpperCase()

  return (
    <div className="app">
      <div className="colorbar" />
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">CouchMayne</span>
          <span className="brand-sub">{channels.length} CH</span>
        </div>
        <div className="search">
          <b>/</b> search programs…
        </div>
        <div className="spacer" />
        <div className="view-toggle">
          <button className={'vt' + (view === 'now' ? ' active' : '')} onClick={() => setView('now')}>
            Now
          </button>
          <button className={'vt' + (view === 'guide' ? ' active' : '')} onClick={() => setView('guide')}>
            Guide
          </button>
        </div>
        <button className={'fav-btn' + (favOnly ? ' on' : '')} onClick={() => setFavOnly((v) => !v)} title="Show favorites only">
          ★ favorites
        </button>
        <label className="tier-toggle" title="Toggle grey content (copyrighted VHS rips)">
          <input type="checkbox" checked={showGrey} onChange={toggleGrey} />
          <span>grey</span>
        </label>
        <span className="clock">{clock}</span>
      </header>

      {view === 'guide' ? (
        <div className="layout-wide">
          <EpgGrid channels={visible} epoch={doc.epoch} nowSec={nowSec} onSelect={tuneTo} />
        </div>
      ) : (
        <div className="layout">
          <Guide
            channels={visible}
            epoch={doc.epoch}
            nowSec={nowSec}
            selectedId={selected?.id ?? null}
            favorites={favorites}
            onSelect={setSelectedId}
            onToggleFavorite={toggleFavorite}
          />
          <Player
            channel={selected}
            epoch={doc.epoch}
            nowSec={nowSec}
            mode={mode}
            osd={osd}
            isFavorite={selected ? favorites.has(selected.id) : false}
            onToggleFavorite={selected ? () => toggleFavorite(selected.id) : undefined}
            onCycleMode={cycle}
            onToggleOsd={toggleOsd}
          />
        </div>
      )}

      <footer className="foot">
        <span>{channels.length} channels</span>
        <span>·</span>
        <span>content streams direct from archive.org</span>
        <span>·</span>
        <span>not affiliated with the Internet Archive</span>
      </footer>
    </div>
  )
}
