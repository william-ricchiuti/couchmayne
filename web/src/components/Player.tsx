import { useRef } from 'react'
import type { Channel, ScheduleItem } from '@couchmayne/schedule'
import { PICTURE_NAMES, type PictureMode } from '../hooks/usePictureMode'
import { useInfoBar } from '../hooks/useInfoBar'
import { usePlayback } from '../hooks/usePlayback'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useNoise, useStaticBurst } from '../effects/useFx'
import { useTunerSound } from '../effects/useTunerSound'
import { channelIdentity } from '../channels'
import { shortTag } from '../lineup'
import { airingAt, announcement, breakTitle, cardFor, lengthLabel, nextUpLine } from '../playback'
import { Osd } from './Osd'

interface PlayerProps {
  channel: Channel | null
  epoch: number
  nowSec: number
  mode: PictureMode
  osd: boolean
  isFavorite: boolean
  onToggleFavorite: () => void
  onCycleMode: () => void
  onToggleOsd: () => void
}

function formatRemaining(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = s % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
  return `${m}:${String(ss).padStart(2, '0')}`
}

/** Credit for the uploader: some of these are CC BY, and people want to find the tape. */
function SourceLink({ item }: { item: ScheduleItem }) {
  return (
    <>
      <a
        className="ib-source"
        href={`https://archive.org/details/${encodeURIComponent(item.id)}`}
        target="_blank"
        rel="noopener"
        title="Open this tape's page on archive.org"
      >
        source: archive.org{item.creator ? ` · ${item.creator}` : ''}
      </a>
      {item.licenseUrl && /^https?:/.test(item.licenseUrl) && (
        <a className="ib-source" href={item.licenseUrl} target="_blank" rel="license noopener">
          license
        </a>
      )}
    </>
  )
}

export function Player({
  channel,
  epoch,
  nowSec,
  mode,
  osd,
  isFavorite,
  onToggleFavorite,
  onCycleMode,
  onToggleOsd,
}: PlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const noiseRef = useRef<HTMLCanvasElement>(null)
  const staticRef = useRef<HTMLCanvasElement>(null)
  const channelId = channel?.id ?? null

  const airing = channel ? airingAt(channel, epoch, nowSec) : null
  const { phase, badge, goLive, startOver } = usePlayback(videoRef, airing)
  const { visible: infoVisible, show: showInfo } = useInfoBar(channelId)
  const { clickOn, toggleClick } = useTunerSound(channelId, videoRef)
  const calm = useReducedMotion()

  const crt = mode === 'crt' || mode === 'crt-vhs'
  const vhs = mode === 'vhs' || mode === 'crt-vhs'
  useNoise(noiseRef, vhs && !calm)
  useStaticBurst(staticRef, channelId, !calm)

  const id = channel && channelIdentity(channel)
  const item = airing?.item
  const card = airing && cardFor(airing, phase)
  const tag = channel && item && shortTag(item, channel.name)
  const upNext = airing ? nextUpLine(airing) : ''
  const progressPct = airing
    ? Math.min(100, Math.max(0, ((nowSec - airing.startSec) / airing.item.durationSec) * 100))
    : 0
  const canStartOver = phase === 'playing' || phase === 'buffering' || phase === 'paused' || phase === 'over'

  return (
    <section className={'player' + (crt ? ' crt-on' : '') + (vhs ? ' vhs-on' : '')}>
      <div className="screen" onPointerMove={showInfo} onPointerDown={showInfo} onFocus={showInfo}>
        {/* Always here, under any card: a new element would forget its volume and full screen. */}
        <video
          ref={videoRef}
          className="video"
          controls
          playsInline
          poster={card === 'break' ? undefined : item?.posterUrl}
          aria-label={channel ? `${channel.name}: ${item?.title}` : 'TV'}
          style={channel ? undefined : { visibility: 'hidden' }}
        />
        {!channel && <div className="player-empty">select a channel</div>}

        {channel && id && item && card === 'break' && (
          <div className="break-card">
            <span className="badge" style={{ background: id.color }}>
              {id.mono}
            </span>
            <div className="break-label">
              {channel.number} {channel.name}
            </div>
            <div className="break-title">
              {breakTitle(item)}. {upNext}
            </div>
          </div>
        )}
        {(card === 'trouble' || card === 'over') && (
          <div className="standby">
            <div className="standby-title">{card === 'trouble' ? 'TECHNICAL DIFFICULTIES' : 'END OF TAPE'}</div>
            <div className="standby-note">
              {card === 'trouble' ? 'Please stand by.' : 'Nothing left on this one.'} {upNext}
            </div>
          </div>
        )}

        <div className="fx scanlines" aria-hidden />
        <div className="fx grille" aria-hidden />
        <div className="fx vignette" aria-hidden />
        <div className="fx flicker" aria-hidden />
        <canvas ref={noiseRef} className="fx noise" width={640} height={360} aria-hidden />
        <canvas ref={staticRef} className="fx static" width={640} height={360} aria-hidden />
        {channel && osd && <Osd nowSec={nowSec} paused={phase === 'paused'} />}

        {card === 'power' && (
          <button className="power" onClick={goLive}>
            PRESS TO TURN ON THE TV
          </button>
        )}

        {(badge === 'live' || card === 'break') && (
          <div className="live">
            <i /> LIVE
          </div>
        )}
        {badge === 'behind' && (
          <button className="live behind" onClick={goLive} title="Jump to what's on right now">
            <i /> GO LIVE
          </button>
        )}

        {channel && id && airing && item && (
          <div className={'infobar' + (infoVisible ? '' : ' off')}>
            <span className="badge" style={{ background: id.color }}>
              {id.mono}
            </span>
            <div className="ib-mid">
              <div className="ib-top">
                {channel.number} {channel.name}
              </div>
              <div className="ib-title">{item.kind === 'break' ? breakTitle(item) : item.title}</div>
              <div className="ib-meta">
                {item.year ? `${item.year} · ` : ''}
                {lengthLabel(item.durationSec)}
                {item.decade ? ` · ${item.decade}` : ''}
                {tag ? ` · ${tag}` : ''}
              </div>
              <div className="ib-prog">
                <i style={{ width: `${progressPct}%` }} />
              </div>
            </div>
            <div className="ib-side">
              <span className="led">{channel.number}</span>
              <br />
              <b>NEXT</b> {airing.next?.item.title ?? '—'}
              <br />
              {formatRemaining(airing.endSec - nowSec)} left
            </div>
          </div>
        )}
      </div>

      <div className="sr-only" role="status">
        {channel && airing ? announcement(channel, airing, card) : ''}
      </div>

      {channel && (
        <div className="ctrl">
          <button className="fav-btn" onClick={onToggleFavorite} aria-pressed={isFavorite}>
            {isFavorite ? '★' : '☆'} favorite
          </button>
          {canStartOver && (
            <button className="start-over" onClick={startOver}>
              ↺ start over
            </button>
          )}
          <button className="fx-btn" onClick={onCycleMode} title="Change the picture">
            picture: {PICTURE_NAMES[mode]}
          </button>
          <button className="fx-btn" onClick={onToggleOsd} aria-pressed={osd}>
            VCR display: {osd ? 'on' : 'off'}
          </button>
          <button className="fx-btn" onClick={toggleClick} aria-pressed={clickOn}>
            tuner click: {clickOn ? 'on' : 'off'}
          </button>
          {airing?.url && item && <SourceLink item={item} />}
          {(phase === 'loading' || phase === 'buffering') && <span className="ctrl-note">buffering…</span>}
        </div>
      )}
    </section>
  )
}
