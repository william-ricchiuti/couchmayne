interface OsdProps {
  nowSec: number
}

export function Osd({ nowSec }: OsdProps) {
  const time = new Date(nowSec * 1000).toLocaleTimeString([], { hour12: false })
  return (
    <div className="osd">
      <div className="osd-rec">
        <span className="rec-dot">●</span> REC {time}
      </div>
      <div className="osd-play">
        PLAY ▶ <span className="osd-sp">SP</span>
      </div>
    </div>
  )
}
