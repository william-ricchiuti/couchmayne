import type { Channel } from '@couchmayne/schedule'
import { airingsBetween, type ScheduleItem } from '@couchmayne/schedule'
import { channelIdentity } from '../channels'

interface EpgGridProps {
  channels: Channel[]
  epoch: number
  nowSec: number
  onSelect: (id: string) => void
}

function fmtClock(sec: number): string {
  return new Date(sec * 1000).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function genreOf(item: ScheduleItem): string {
  if (item.tags?.[0]) return item.tags[0].toUpperCase()
  if (item.decade) return item.decade.toUpperCase()
  return ''
}

export function EpgGrid({ channels, epoch, nowSec, onSelect }: EpgGridProps) {
  return (
    <div className="epg">
      <div className="epg-inner">
        <div className="epg-colhead">
          <div className="gap">&nbsp;</div>
          <div className="c">NOW</div>
          <div className="c">NEXT</div>
          <div className="c">LATER</div>
        </div>
        {channels.map((channel, index) => {
          const id = channelIdentity(channel, index)
          const airings = airingsBetween(channel, epoch, nowSec, nowSec + 6 * 3600)
          const slots = [airings[0], airings[1], airings[2]]
          return (
            <div className="erow" key={channel.id}>
              <div className="chan" onClick={() => onSelect(channel.id)}>
                <span className="badge" style={{ background: id.color }}>
                  {id.mono}
                </span>
                <span className="nm">{channel.name.toUpperCase()}</span>
              </div>
              {slots.map((a, i) => {
                const g = a ? genreOf(a.item) : ''
                return (
                  <div className="ecell" key={i} onClick={() => onSelect(channel.id)}>
                    {a ? (
                      <>
                        <div className="t">{a.item.title}</div>
                        <div className="m">
                          {fmtClock(a.startSec)}–{fmtClock(a.endSec)}
                        </div>
                        {g && <div className="g">{g}</div>}
                      </>
                    ) : (
                      <div className="t">—</div>
                    )}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}
