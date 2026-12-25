import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Channel, ScheduleDoc } from '@couchmayne/schedule'
import { Guide } from './components/Guide'
import { EpgGrid } from './components/EpgGrid'
import { Player } from './components/Player'
import { Standby } from './components/Standby'
import { useOsd, usePictureMode } from './hooks/usePictureMode'
import { channelIdentity } from './channels'
import { headerClock } from './clock'
import { watchSchedule } from './schedule-doc'
import type { ScheduleWatcher } from './schedule-doc'

const SHOW_GREY_KEY = 'couchmayne-show-grey'
const FAVORITES_KEY = 'couchmayne-favorites'
const LAST_CHANNEL_KEY = 'couchmayne-last-channel'

function useScheduleDoc() {
  const [doc, setDoc] = useState<ScheduleDoc | null>(null)
  const [error, setError] = useState<string | null>(null)
  const watcher = useRef<ScheduleWatcher>()

  useEffect(() => {
    const w = watchSchedule({
      onDoc: (d) => {
        setDoc(d)
        setError(null)
      },
      onError: setError,
    })
    watcher.current = w
    const onVisible = () => {
      if (!document.hidden) w.wake()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      w.stop()
    }
  }, [])

  const retry = useCallback(() => {
    setError(null)
    watcher.current?.retry()
  }, [])

  return { doc, error, retry }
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

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify([...next]))
      } catch {
        /* storage blocked */
      }
      return next
    })
  }, [])

  return { favorites, toggleFavorite }
}

export default function App() {
  const { doc, error, retry } = useScheduleDoc()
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
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_CHANNEL_KEY)
    } catch {
      return null
    }
  })
  const [query, setQuery] = useState('')
  const [view, setView] = useState<'now' | 'guide'>('now')
  const [nowSec, setNowSec] = useState<number>(() => Math.floor(Date.now() / 1000))
  const searchRef = useRef<HTMLInputElement>(null)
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

  const selectChannel = useCallback((id: string) => {
    setSelectedId(id)
    try {
      localStorage.setItem(LAST_CHANNEL_KEY, id)
    } catch {
      /* storage blocked */
    }
  }, [])

  const tuneTo = useCallback(
    (id: string) => {
      selectChannel(id)
      setView('now')
    },
    [selectChannel],
  )

  const channels: Channel[] = useMemo(
    () => (doc ? (showGrey ? doc.channels : doc.channels.filter((c) => c.tier === 'clean')) : []),
    [doc, showGrey],
  )

  const baseChannels = useMemo(
    () => (favOnly ? channels.filter((c) => favorites.has(c.id)) : channels),
    [channels, favOnly, favorites],
  )

  const q = query.trim().toLowerCase()

  const channelMatches = useMemo(
    () => (q ? baseChannels.filter((c) => c.name.toLowerCase().includes(q)) : []),
    [baseChannels, q],
  )

  const programMatches = useMemo(() => {
    if (!q) return []
    const out: { channel: Channel; title: string }[] = []
    for (const c of baseChannels) {
      for (const item of c.items) {
        if (item.title.toLowerCase().includes(q)) {
          out.push({ channel: c, title: item.title })
          if (out.length >= 15) return out
        }
      }
    }
    return out
  }, [baseChannels, q])

  const visible = q ? channelMatches : baseChannels
  const selected = visible.find((c) => c.id === selectedId) ?? visible[0] ?? null

  useEffect(() => {
    let buf = ''
    let timer: number | undefined
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === '/') {
        e.preventDefault()
        searchRef.current?.focus()
        return
      }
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQuery('')
        searchRef.current?.blur()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (error !== null) {
    return (
      <div className="boot">
        <Standby note="We can't get the channel guide right now." action="try again" onAction={retry} />
        {import.meta.env.DEV && (
          <p>
            {error}. Run <code>npm run curate</code> to generate <code>web/public/data/channels.json</code>.
          </p>
        )}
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

  return (
    <div className="app">
      <div className="colorbar" />
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">CouchMayne</span>
          <span className="brand-sub">{channels.length} CH</span>
        </div>
        <input
          ref={searchRef}
          className="search"
          placeholder="search channels & programs…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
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
        <span className="clock">{headerClock(nowSec)}</span>
      </header>

      {q !== '' && (
        <div className="search-results">
          {channelMatches.length > 0 && (
            <>
              <div className="sr-h">CHANNELS</div>
              {channelMatches.map((c) => {
                const id = channelIdentity(c)
                return (
                  <button key={c.id} className="sr-item" onClick={() => { selectChannel(c.id); setQuery('') }}>
                    <span className="badge" style={{ background: id.color }}>{id.mono}</span>
                    <span>{c.name}</span>
                  </button>
                )
              })}
            </>
          )}
          {programMatches.length > 0 && (
            <>
              <div className="sr-h">PROGRAMS</div>
              {programMatches.map((m, i) => {
                const id = channelIdentity(m.channel)
                return (
                  <button key={i} className="sr-item" onClick={() => { selectChannel(m.channel.id); setQuery('') }}>
                    <span className="badge" style={{ background: id.color }}>{id.mono}</span>
                    <span className="sr-title">{m.title}</span>
                    <span className="sr-chan">{m.channel.name}</span>
                  </button>
                )
              })}
            </>
          )}
          {channelMatches.length === 0 && programMatches.length === 0 && (
            <div className="sr-empty">no results for “{query}”</div>
          )}
        </div>
      )}

      {view === 'guide' ? (
        <div className="layout-wide">
          <EpgGrid channels={visible} epoch={doc.epoch} nowSec={nowSec} selectedId={selected?.id ?? null} onSelect={tuneTo} />
        </div>
      ) : (
        <div className="layout">
          <Guide
            channels={visible}
            epoch={doc.epoch}
            nowSec={nowSec}
            selectedId={selected?.id ?? null}
            favorites={favorites}
            onSelect={selectChannel}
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
