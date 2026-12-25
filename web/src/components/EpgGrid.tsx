import { memo, useRef } from 'react'
import type { ReactNode } from 'react'
import type { Airing, Channel } from '@couchmayne/schedule'
import { nowPlaying } from '@couchmayne/schedule'
import { channelIdentity } from '../channels'
import { timeOfDay } from '../clock'
import { useFollowTuned } from '../follow'
import { lineup, shortTag } from '../lineup'

interface EpgGridProps {
  channels: Channel[]
  epoch: number
  nowSec: number
  selectedId: string | null
  /** Shown in place of the rows when there are none. */
  empty?: ReactNode
  onSelect: (id: string) => void
}

interface RowProps {
  channel: Channel
  epoch: number
  /** When the programme on now began. */
  startedSec: number
  tuned: boolean
  onSelect: (id: string) => void
}

const COLUMNS = ['NOW', 'NEXT', 'LATER']

function Cell({ airing, channelName }: { airing: Airing | undefined; channelName: string }) {
  if (!airing) return <span className="t">—</span>
  const genre = (shortTag(airing.item, channelName) ?? airing.item.decade ?? '').toUpperCase()
  return (
    <>
      <div className="t">{airing.item.title}</div>
      <div className="m">
        {timeOfDay(airing.startSec)}–{timeOfDay(airing.endSec)}
      </div>
      {genre && <div className="g">{genre}</div>}
    </>
  )
}

// Keyed on the start of the current programme, so the clock ticking every
// second doesn't redraw 40 rows that haven't changed.
const Row = memo(function Row({ channel, epoch, startedSec, tuned, onSelect }: RowProps) {
  const id = channelIdentity(channel)
  const { now, upcoming } = lineup(channel, epoch, startedSec)
  return (
    <div className={'erow' + (tuned ? ' cur' : '')}>
      <button
        type="button"
        className="chan"
        aria-current={tuned ? 'true' : undefined}
        aria-label={`Watch ${channel.number} ${channel.name}`}
        onClick={() => onSelect(channel.id)}
      >
        <span className="badge" style={{ background: id.color }} aria-hidden>
          {id.mono}
        </span>
        <span className="num">{String(channel.number).padStart(2, '0')}</span>
        <span className="nm">{channel.name.toUpperCase()}</span>
      </button>
      {[now, ...upcoming].concat([undefined, undefined]).slice(0, 3).map((airing, i) => (
        // One Tab stop per channel: these do the same as the channel button.
        <button
          type="button"
          className="ecell"
          key={i}
          tabIndex={-1}
          aria-label={`${COLUMNS[i]}: ${airing ? `${airing.item.title}, ${timeOfDay(airing.startSec)}` : 'nothing listed'}`}
          onClick={() => onSelect(channel.id)}
        >
          <Cell airing={airing} channelName={channel.name} />
        </button>
      ))}
    </div>
  )
})

export function EpgGrid({ channels, epoch, nowSec, selectedId, empty, onSelect }: EpgGridProps) {
  const gridRef = useRef<HTMLDivElement>(null)
  useFollowTuned(gridRef, '.erow', selectedId, channels)
  return (
    <div className="epg" ref={gridRef}>
      <div className="epg-inner">
        <div className="epg-colhead" aria-hidden>
          <div className="gap">&nbsp;</div>
          {COLUMNS.map((name) => (
            <div className="c" key={name}>
              {name}
            </div>
          ))}
        </div>
        {channels.length === 0 && empty}
        {channels.map((channel) => (
          <Row
            key={channel.id}
            channel={channel}
            epoch={epoch}
            startedSec={nowSec - nowPlaying(channel, epoch, nowSec).offsetSec}
            tuned={channel.id === selectedId}
            onSelect={onSelect}
          />
        ))}
      </div>
    </div>
  )
}
