import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Channel, ScheduleDoc } from '@couchmayne/schedule'
import { Guide } from './components/Guide'
import { EpgGrid } from './components/EpgGrid'
import { Player } from './components/Player'
import { SearchResults, moveInSearch } from './components/SearchResults'
import { Standby } from './components/Standby'
import { useOsd, usePictureMode } from './hooks/usePictureMode'
import { headerClock } from './clock'
import { isComposing, surf } from './keys'
import { findPrograms } from './lineup'
import { watchSchedule } from './schedule-doc'
import type { ScheduleWatcher } from './schedule-doc'
import { useRemote } from './useRemote'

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
  /** What had focus before the search box, to go back to on Escape. */
  const beforeSearch = useRef<HTMLElement | null>(null)
  const focusTuned = useRef(false)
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
      // The guide is about to go, and the keyboard focus in it.
      if (document.activeElement?.closest('.epg')) focusTuned.current = true
    },
    [selectChannel],
  )

  const channels: Channel[] = useMemo(
    () => (doc ? (showGrey ? doc.channels : doc.channels.filter((c) => c.tier === 'clean')) : []),
    [doc, showGrey],
  )

  // Search and favorites decide which rows are listed, never which channel is
  // on. Hiding the off-air tapes does take their channels off the air.
  const selected = channels.find((c) => c.id === selectedId) ?? channels[0] ?? null

  const q = query.trim().toLowerCase()

  const channelMatches = useMemo(
    () => (q ? channels.filter((c) => c.name.toLowerCase().includes(q)) : []),
    [channels, q],
  )

  const listed = useMemo(() => {
    if (!q && !favOnly) return channels
    return (q ? channelMatches : channels).filter((c) => !favOnly || favorites.has(c.id))
  }, [channels, channelMatches, q, favOnly, favorites])

  const programMatches = doc && q ? findPrograms(channels, doc.epoch, nowSec, q) : []

  const pickResult = (id: string) => {
    tuneTo(id)
    setQuery('')
    focusTuned.current = true
  }

  const title = selected && `${selected.name} (${selected.number}) · CouchMayne`
  useEffect(() => {
    if (title) document.title = title
  }, [title])

  // What was pressed may be gone from the page, so hand focus to the channel
  // it tuned, or to the TV if a filter hides that row.
  useEffect(() => {
    if (!focusTuned.current) return
    focusTuned.current = false
    const row = document.querySelector<HTMLElement>('main [aria-current="true"]')
    ;(row ?? document.getElementById('tv'))?.focus({ preventScroll: true })
  })

  const dial = useRemote({
    numbers: channels.map((c) => c.number),
    onTune: (n) => {
      const channel = channels.find((c) => c.number === n)
      if (channel) tuneTo(channel.id)
    },
    onSurf: (step) => {
      const next = surf(listed, selected, step)
      if (!next) return
      selectChannel(next.id)
      // So that Enter turns on this channel instead of pressing "Guide" again.
      if (view === 'guide') focusTuned.current = true
    },
    onFavorite: () => {
      if (selected) toggleFavorite(selected.id)
    },
    onSearch: () => searchRef.current?.focus(),
    onEscape: () => {
      setQuery('')
      const focused = document.activeElement
      if (focused !== searchRef.current && !focused?.closest('.search-results')) return
      if (beforeSearch.current?.isConnected) beforeSearch.current.focus({ preventScroll: true })
      else (focused as HTMLElement).blur()
    },
    onEnter: () => setView('now'),
  })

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

  const empty = (
    <div className="guide-empty">
      {q !== '' ? (
        <p>No {favOnly ? 'favorites' : 'channels'} match “{query.trim()}”.</p>
      ) : (
        <>
          <p>
            {favorites.size === 0
              ? 'No favorites yet. Press ☆ on a channel.'
              : 'None of your favorites are among the channels shown right now.'}
          </p>
          <button type="button" className="fx-btn" onClick={() => setFavOnly(false)}>
            show all channels
          </button>
        </>
      )}
    </div>
  )

  return (
    <div className="app">
      {view === 'now' && (
        <a
          className="skip"
          href="#tv"
          onClick={(e) => {
            e.preventDefault()
            document.getElementById('tv')?.focus()
          }}
        >
          Skip to the TV
        </a>
      )}
      <div className="colorbar" />
      <header className="topbar">
        <div className="brand">
          <h1 className="brand-mark">CouchMayne</h1>
          <span className="brand-sub">{channels.length} CH</span>
        </div>
        <div className="search-row" role="search">
          <input
            ref={searchRef}
            className="search"
            aria-label="Search channels and programs"
            placeholder="search channels & programs…"
            autoComplete="off"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={(e) => {
              const from = e.relatedTarget as HTMLElement | null
              if (!from?.closest('.search-results')) beforeSearch.current = from
            }}
            onKeyDown={(e) => {
              moveInSearch(e, searchRef.current)
              if (e.key !== 'Enter' || isComposing(e.nativeEvent)) return
              const first = channelMatches[0] ?? programMatches[0]?.channel
              if (first) pickResult(first.id)
            }}
          />
        </div>
        <div className="spacer" />
        <div className="view-toggle" role="group" aria-label="View">
          {(['now', 'guide'] as const).map((v) => (
            <button
              key={v}
              type="button"
              className={'vt' + (view === v ? ' active' : '')}
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              {v === 'now' ? 'Now' : 'Guide'}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={'fav-btn' + (favOnly ? ' on' : '')}
          aria-pressed={favOnly}
          onClick={() => setFavOnly((v) => !v)}
          title="Show favorites only"
        >
          ★ favorites
        </button>
        <label className="tier-toggle" title="Show channels made of off-air home recordings. Rights are unclear.">
          <input type="checkbox" checked={showGrey} onChange={toggleGrey} />
          <span>off-air tapes</span>
        </label>
        <span className="clock">{headerClock(nowSec)}</span>
      </header>

      {q !== '' && (
        <div
          className="search-results"
          role="region"
          aria-label="Search results"
          onKeyDown={(e) => moveInSearch(e, searchRef.current)}
        >
          <SearchResults
            query={query.trim()}
            channels={channelMatches}
            programs={programMatches}
            nowSec={nowSec}
            onPick={pickResult}
          />
        </div>
      )}

      {view === 'guide' ? (
        <main className="layout-wide">
          <EpgGrid channels={listed} epoch={doc.epoch} nowSec={nowSec} selectedId={selected?.id ?? null} empty={empty} onSelect={tuneTo} />
        </main>
      ) : (
        <main className="layout">
          <Guide
            channels={listed}
            epoch={doc.epoch}
            nowSec={nowSec}
            selectedId={selected?.id ?? null}
            favorites={favorites}
            empty={empty}
            onSelect={selectChannel}
            onToggleFavorite={toggleFavorite}
          />
          <span id="tv" className="sr-only" tabIndex={-1}>
            TV
          </span>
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
        </main>
      )}

      {dial && (
        <div className="dial" aria-hidden>
          {dial.text}
          {dial.unknown && <small style={{ fontSize: '0.3em' }}> no such channel</small>}
        </div>
      )}
      <div className="sr-only" role="status">
        {/* With the TV showing, the player says which channel is on. */}
        {dial?.unknown
          ? `No channel ${dial.text}`
          : view === 'guide' && selected && `${selected.number} ${selected.name}`}
      </div>

      <footer className="foot">
        <span>{channels.length} channels</span>
        <span>·</span>
        <span>content streams direct from archive.org</span>
        <span>·</span>
        <span>not affiliated with the Internet Archive</span>
        <span>·</span>
        <a href="https://github.com/william-ricchiuti/couchmayne/issues" target="_blank" rel="noreferrer">
          report a problem or request a removal
        </a>
        <span>·</span>
        <span>keys: 0–9 channel, ↑↓ surf, / search, f favorite, i info</span>
      </footer>
    </div>
  )
}
