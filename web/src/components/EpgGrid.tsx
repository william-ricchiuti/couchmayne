import type { Channel } from '@retro-tv/schedule'
import { airingsBetween } from '@retro-tv/schedule'

const BACK_SEC = 30 * 60
const FORWARD_SEC = 2.5 * 3600
const TICK_SEC = 30 * 60

function fmtClock(sec: number): string {
  return new Date(sec * 1000).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function fmtDur(sec: number): string {
  const m = Math.round(sec / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  return `${h}h ${m % 60}m`
}

interface EpgGridProps {
  channels: Channel[]
  epoch: number
  nowSec: number
  onSelect: (id: string) => void
}

export function EpgGrid({ channels, epoch, nowSec, onSelect }: EpgGridProps) {
  const start = nowSec - BACK_SEC
  const end = nowSec + FORWARD_SEC
  const dur = end - start

  const ticks: number[] = []
  for (let t = Math.ceil(start / TICK_SEC) * TICK_SEC; t < end; t += TICK_SEC) ticks.push(t)

  const nowPct = ((nowSec - start) / dur) * 100

  return (
    <div className="epg">
      <div className="epg-inner">
        <div className="epg-header">
          <div className="epg-corner">CHANNEL</div>
          <div className="epg-timeline">
            {ticks.map((t) => (
              <span key={t} className="epg-tick" style={{ left: `${((t - start) / dur) * 100}%` }}>
                {fmtClock(t)}
              </span>
            ))}
          </div>
        </div>

        {channels.map((channel) => (
          <div className="epg-row" key={channel.id}>
            <button className="epg-chan" onClick={() => onSelect(channel.id)}>
              <span className="chnum">{String(channel.number).padStart(2, '0')}</span>
              <span className="epg-chan-name">{channel.name}</span>
            </button>
            <div className="epg-timeline">
              {airingsBetween(channel, epoch, start, end).map((a) => {
                const s = Math.max(a.startSec, start)
                const e = Math.min(a.endSec, end)
                const left = ((s - start) / dur) * 100
                const width = ((e - s) / dur) * 100
                const active = a.startSec <= nowSec && nowSec < a.endSec
                return (
                  <button
                    key={`${a.itemIndex}-${a.startSec}`}
                    className={'epg-prog' + (active ? ' active' : '')}
                    style={{ left: `${left}%`, width: `${width}%` }}
                    title={a.item.title}
                    onClick={() => onSelect(channel.id)}
                  >
                    <span className="epg-prog-title">{a.item.title}</span>
                    <span className="epg-prog-meta">
                      {a.item.year ? `${a.item.year} · ` : ''}
                      {fmtDur(a.endSec - a.startSec)}
                    </span>
                  </button>
                )
              })}
              <span className="epg-now" style={{ left: `${nowPct}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
