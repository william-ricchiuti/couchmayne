import type { KeyboardEvent, ReactNode } from 'react'
import type { Channel } from '@couchmayne/schedule'
import { channelIdentity } from '../channels'
import { airsAt } from '../clock'
import { isComposing } from '../keys'
import type { ProgramMatch } from '../lineup'

interface SearchResultsProps {
  query: string
  channels: Channel[]
  programs: ProgramMatch[]
  nowSec: number
  onPick: (channelId: string) => void
}

/** Up and down move between the search box and its results. */
export function moveInSearch(e: KeyboardEvent, input: HTMLElement | null): void {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || isComposing(e.nativeEvent)) return
  const stops = [input, ...document.querySelectorAll<HTMLElement>('.sr-item')]
  const to = stops[stops.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)]
  e.preventDefault()
  // Not a channel change while the results have focus.
  e.stopPropagation()
  to?.focus()
}

function Result({ channel, onPick, children }: { channel: Channel; onPick: (id: string) => void; children: ReactNode }) {
  const id = channelIdentity(channel)
  return (
    <button type="button" className="sr-item" onClick={() => onPick(channel.id)}>
      <span className="badge" style={{ background: id.color }} aria-hidden>
        {id.mono}
      </span>
      {children}
    </button>
  )
}

export function SearchResults({ query, channels, programs, nowSec, onPick }: SearchResultsProps) {
  return (
    <>
      {channels.length > 0 && (
        <div role="group" aria-labelledby="sr-channels">
          <div className="sr-h" id="sr-channels">
            CHANNELS
          </div>
          {channels.map((c) => (
            <Result key={c.id} channel={c} onPick={onPick}>
              <span>{c.name}</span>
            </Result>
          ))}
        </div>
      )}
      {programs.length > 0 && (
        <div role="group" aria-labelledby="sr-programs">
          <div className="sr-h" id="sr-programs">
            PROGRAMS
          </div>
          {programs.map(({ channel, airing }) => (
            <Result key={`${channel.id}-${airing.itemIndex}`} channel={channel} onPick={onPick}>
              <span className="sr-title">{airing.item.title}</span>
              <span className="sr-chan">
                {channel.name} · {airsAt(airing.startSec, nowSec)}
              </span>
            </Result>
          ))}
        </div>
      )}
      {channels.length === 0 && programs.length === 0 && <div className="sr-empty">no results for “{query}”</div>}
    </>
  )
}
