interface OsdProps {
  nowSec: number
  paused: boolean
}

/** The VCR's on-screen display. */
export function Osd({ nowSec, paused }: OsdProps) {
  return (
    <div className="osd" aria-hidden>
      <div className="osd-rec">{new Date(nowSec * 1000).toLocaleTimeString([], { hour12: false })}</div>
      <div className="osd-play">
        {paused ? 'PAUSE ❚❚' : 'PLAY ▶'} <span className="osd-sp">SP</span>
      </div>
    </div>
  )
}
