import { memo, useRef } from 'react'
import type { ReactNode } from 'react'
import type { Channel, ScheduleItem } from '@couchmayne/schedule'
import { channelIdentity } from '../channels'
import { useFollowTuned } from '../follow'
import { shortTag } from '../lineup'
import { airingAt } from '../playback'

interface GuideProps {
  channels: Channel[]
  epoch: number
  nowSec: number
  selectedId: string | null
  favorites: Set<string>
  /** Shown in place of the rows when there are none. */
  empty?: ReactNode
  onSelect: (id: string) => void
  onToggleFavorite: (id: string) => void
}

interface RowProps {
  channel: Channel
  item: ScheduleItem
  nextTitle: string
  tuned: boolean
  favorite: boolean
  onSelect: (id: string) => void
  onToggleFavorite: (id: string) => void
}

function metaOf(item: ScheduleItem, channelName: string): string {
  if (item.kind === 'break') return 'back in a moment'
  return [item.year, `${Math.max(1, Math.round(item.durationSec / 60))}m`, shortTag(item, channelName)].filter(Boolean).join(' · ')
}

// The clock ticks every second; a row only redraws when its programme changes.
const Row = memo(function Row({ channel, item, nextTitle, tuned, favorite, onSelect, onToggleFavorite }: RowProps) {
  const id = channelIdentity(channel)
  return (
    <div className="guide-row">
      <button
        type="button"
        className={'channel' + (tuned ? ' selected' : '')}
        aria-current={tuned ? 'true' : undefined}
        onClick={() => onSelect(channel.id)}
      >
        <span className="badge" style={{ background: id.color }} aria-hidden>
          {id.mono}
        </span>
        <span className="ch-body">
          <span className="ch-name">
            <span className="ch-num">{String(channel.number).padStart(2, '0')}</span>
            {channel.name}
            {channel.tier === 'grey' && (
              <span className="tier" title="Made of off-air home recordings. Rights are unclear.">
                off-air
              </span>
            )}
          </span>
          <span className="ch-now">{item.title}</span>
          <span className="ch-meta">{metaOf(item, channel.name)}</span>
          <span className="ch-next">
            <b>NEXT</b> {nextTitle}
          </span>
        </span>
      </button>
      <button
        type="button"
        className="star"
        aria-pressed={favorite}
        aria-label={`Favorite ${channel.name}`}
        title={favorite ? 'Remove from favorites' : 'Add to favorites'}
        onClick={() => onToggleFavorite(channel.id)}
      >
        {favorite ? '★' : '☆'}
      </button>
    </div>
  )
})

export function Guide({ channels, epoch, nowSec, selectedId, favorites, empty, onSelect, onToggleFavorite }: GuideProps) {
  const listRef = useRef<HTMLElement>(null)
  useFollowTuned(listRef, '.guide-row', selectedId, channels)
  return (
    <nav className="guide" aria-label="Channels" ref={listRef}>
      <div className="guide-header">
        <span>CHANNELS</span>
        <span>↑↓ surf · ★ fav</span>
      </div>
      {channels.length === 0 && empty}
      {channels.map((channel) => {
        const { item, next } = airingAt(channel, epoch, nowSec)
        return (
          <Row
            key={channel.id}
            channel={channel}
            item={item}
            nextTitle={next?.item.title ?? '—'}
            tuned={channel.id === selectedId}
            favorite={favorites.has(channel.id)}
            onSelect={onSelect}
            onToggleFavorite={onToggleFavorite}
          />
        )
      })}
    </nav>
  )
}
