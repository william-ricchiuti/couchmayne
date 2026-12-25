interface OsdProps {
  nowSec: number
  paused: boolean
}

// Not `hour12: false`: older browsers then write midnight as 24:00.
const VCR_CLOCK = { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' } as const

/** The VCR's on-screen display. */
export function Osd({ nowSec, paused }: OsdProps) {
  return (
    <div className="osd" aria-hidden>
      <div className="osd-rec">{new Date(nowSec * 1000).toLocaleTimeString([], VCR_CLOCK)}</div>
      <div className="osd-play">
        {paused ? 'PAUSE ❚❚' : 'PLAY ▶'} <span className="osd-sp">SP</span>
      </div>
    </div>
  )
}
