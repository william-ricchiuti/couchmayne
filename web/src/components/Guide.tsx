import type { Channel } from '@couchmayne/schedule'
import { nowPlaying } from '@couchmayne/schedule'
import { channelIdentity } from '../channels'

interface GuideProps {
  channels: Channel[]
  epoch: number
  nowSec: number
  selectedId: string | null
  favorites: Set<string>
  onSelect: (id: string) => void
  onToggleFavorite: (id: string) => void
}

function progressPercent(offsetSec: number, durationSec: number): number {
  if (durationSec <= 0) return 0
  return Math.min(100, Math.max(0, (offsetSec / durationSec) * 100))
}

export function Guide({ channels, epoch, nowSec, selectedId, favorites, onSelect, onToggleFavorite }: GuideProps) {
  return (
    <nav className="guide">
      <div className="guide-header">
        <span>CHANNELS</span>
        <span>↑↓ surf · ★ fav</span>
      </div>
      {channels.map((channel, index) => {
        const np = nowPlaying(channel, epoch, nowSec)
        const id = channelIdentity(channel, index)
        const fav = favorites.has(channel.id)
        return (
          <button
            key={channel.id}
            className={'channel' + (channel.id === selectedId ? ' selected' : '')}
            onClick={() => onSelect(channel.id)}
          >
            <span className="badge" style={{ background: id.color }}>
              {id.mono}
            </span>
            <span className="ch-body">
              <span className="ch-name">
                <span className="ch-num">{String(channel.number).padStart(2, '0')}</span>
                {channel.name}
                {channel.tier === 'grey' && <span className="tier">grey</span>}
                {fav && (
                  <span
                    className="ch-star"
                    onClick={(e) => {
                      e.stopPropagation()
                      onToggleFavorite(channel.id)
                    }}
                  >
                    ★
                  </span>
                )}
              </span>
              <span className="ch-now">{np.item.title}</span>
              <span className="ch-meta">
                {np.item.year ? `${np.item.year} · ` : ''}
                {Math.round(np.item.durationSec / 60)}m
                {np.item.tags?.[0] ? ` · ${np.item.tags[0]}` : ''}
              </span>
              <span className="ch-next">
                <b>NEXT</b> {np.next ? `${np.next.title}` : '—'}
              </span>
            </span>
          </button>
        )
      })}
    </nav>
  )
}
