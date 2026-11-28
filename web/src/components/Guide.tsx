import type { Channel } from '@retro-tv/schedule'
import { nowPlaying } from '@retro-tv/schedule'

interface GuideProps {
  channels: Channel[]
  epoch: number
  nowSec: number
  selectedId: string | null
  onSelect: (id: string) => void
}

function progressPercent(offsetSec: number, durationSec: number): number {
  if (durationSec <= 0) return 0
  return Math.min(100, Math.max(0, (offsetSec / durationSec) * 100))
}

export function Guide({ channels, epoch, nowSec, selectedId, onSelect }: GuideProps) {
  return (
    <nav className="guide">
      <div className="guide-header">CHANNELS</div>
      {channels.map((channel) => {
        const np = nowPlaying(channel, epoch, nowSec)
        const pct = progressPercent(np.offsetSec, np.item.durationSec)
        return (
          <button
            key={channel.id}
            className={'channel' + (channel.id === selectedId ? ' selected' : '')}
            onClick={() => onSelect(channel.id)}
          >
            <span className="chnum">{String(channel.number).padStart(2, '0')}</span>
            <span className="chbody">
              <span className="chname">
                {channel.name}
                {channel.tier === 'grey' && <span className="tier grey">grey</span>}
              </span>
              <span className="chprog">
                <span className="chnow-label">NOW</span>
                <span className="chnow">
                  {np.item.title}
                  {np.item.year ? ` (${np.item.year})` : ''}
                </span>
              </span>
              <span className="chprog">
                <span className="chnow-label">NEXT</span>
                <span className="chnext">
                  {np.next ? `${np.next.title}${np.next.year ? ` (${np.next.year})` : ''}` : '—'}
                </span>
              </span>
              <span className="progress">
                <span className="progress-fill" style={{ width: `${pct}%` }} />
              </span>
            </span>
          </button>
        )
      })}
    </nav>
  )
}
