import type { Channel, ScheduleItem } from '@couchmayne/schedule'
import { nowPlaying } from '@couchmayne/schedule'
import { timeOfDay } from './clock'

// The decisions behind the player, with no DOM and no React, so they can be
// tested on their own. player-control.ts carries them out on the <video>.

/** One showing of one item: the same film an hour later is a different airing. */
export interface Airing {
  key: string
  channelId: string
  item: ScheduleItem
  /** What to stream. Undefined for breaks and for items with no video file. */
  url?: string
  startSec: number
  endSec: number
  /** The next programme (breaks skipped) and when it starts. */
  next: { item: ScheduleItem; startSec: number } | null
}

export type Phase =
  | 'idle' // nothing to stream: a break, or an empty channel
  | 'loading'
  | 'playing'
  | 'buffering'
  | 'paused' // by the viewer
  | 'blocked' // the browser refused to start without a press
  | 'trouble' // the file is dead or the stream gave out
  | 'over' // the file ended before its slot did

export type Badge = 'live' | 'behind' | 'none'
export type Card = 'break' | 'trouble' | 'over' | 'power'

/** Further than this from the live spot and the badge stops saying LIVE. */
export const OFF_LIVE_SEC = 8
/** A gap this short at the end of a slot isn't worth a card. */
export const SHORT_GAP_SEC = 5
/** After a stall mid-show, reload. */
export const STALL_LIMIT_MS = 18_000
/** Starting a file is slower than carrying on with one: archive.org can take half a minute. */
export const START_LIMIT_MS = 45_000
/** Carrying on this long clears earlier trouble. */
export const HEALTHY_MS = 60_000

const SLOW_MS = 2_000
const CLOCK_JUMP_MS = 5_000
const RETRY_DELAYS_MS = [5_000, 30_000, 120_000]

export function airingAt(channel: Channel, epoch: number, nowSec: number): Airing {
  const np = nowPlaying(channel, epoch, nowSec)
  // Rounded so a fractional epoch can't make the start wobble from tick to tick.
  const startSec = Math.round((nowSec - np.offsetSec) * 1000) / 1000
  const endSec = startSec + np.item.durationSec
  return {
    key: [channel.id, np.item.id, np.item.mp4Url ?? '', channel.items.length ? startSec : ''].join('|'),
    channelId: channel.id,
    item: np.item,
    url: np.item.kind === 'video' ? np.item.mp4Url : undefined,
    startSec,
    endSec,
    next: nextProgramme(channel, np.itemIndex, endSec),
  }
}

function nextProgramme(channel: Channel, index: number, endSec: number): Airing['next'] {
  const n = channel.items.length
  let startSec = endSec
  for (let step = 1; step <= n; step++) {
    const item = channel.items[(index + step) % n]
    if (item.kind === 'video') return { item, startSec }
    startSec += item.durationSec
  }
  return null
}

/** Where a live viewer is in the programme at a wall-clock moment. */
export function liveOffsetSec(startSec: number, nowMs: number): number {
  return Math.max(0, nowMs / 1000 - startSec)
}

/** Drift is live offset minus position: positive is behind, negative is ahead. */
export function isOffLive(driftSec: number): boolean {
  return Math.abs(driftSec) > OFF_LIVE_SEC
}

/** The spot lies past the end of the actual file (its length can be unknown). */
export function isPastEnd(positionSec: number, fileSec: number): boolean {
  return Number.isFinite(fileSec) && positionSec >= fileSec - 1
}

/** How long to wait before the next try, or null to wait for the next programme. */
export function retryDelayMs(tries: number): number | null {
  return RETRY_DELAYS_MS[tries] ?? null
}

export function badgeFor(phase: Phase, driftSec: number, fileCoversLive: boolean): Badge {
  switch (phase) {
    case 'paused':
      return 'behind'
    case 'playing':
    case 'buffering':
      return isOffLive(driftSec) ? 'behind' : 'live'
    case 'over':
      return fileCoversLive ? 'behind' : 'none'
    default:
      return 'none'
  }
}

export function cardFor(airing: Airing, phase: Phase): Card | null {
  if (airing.item.kind === 'break') return 'break'
  if (!airing.url || phase === 'trouble') return 'trouble'
  if (phase === 'over') return 'over'
  if (phase === 'blocked') return 'power'
  return null
}

export interface Watch {
  position: number
  /** When the picture last moved. */
  movedMs: number
  checkedMs: number
}

export type Verdict = 'moving' | 'slow' | 'stuck' | 'jumped'

export function startWatch(position: number, nowMs: number): Watch {
  return { position, movedMs: nowMs, checkedMs: nowMs }
}

/** Compare the picture with the last check, about a second ago. */
export function stepWatch(
  watch: Watch,
  now: { ms: number; position: number; shouldMove: boolean; limitMs: number },
): { watch: Watch; verdict: Verdict } {
  // The computer slept, or the tab was throttled: that gap says nothing about the stream.
  if (now.ms - watch.checkedMs > CLOCK_JUMP_MS) {
    return { watch: startWatch(now.position, now.ms), verdict: 'jumped' }
  }
  if (!now.shouldMove || now.position !== watch.position) {
    return { watch: startWatch(now.position, now.ms), verdict: 'moving' }
  }
  const still = now.ms - watch.movedMs
  return {
    watch: { ...watch, checkedMs: now.ms },
    verdict: still >= now.limitMs ? 'stuck' : still >= SLOW_MS ? 'slow' : 'moving',
  }
}

export function nextUpLine(airing: Airing): string {
  return airing.next ? `Next up at ${timeOfDay(airing.next.startSec)}: ${airing.next.item.title}` : ''
}

export function lengthLabel(sec: number): string {
  return sec < 60 ? `${Math.round(sec)} sec` : `${Math.round(sec / 60)} min`
}

/** "SHORT BREAK" in the data, "Short break" on the card. */
export function breakTitle(item: ScheduleItem): string {
  return item.title.charAt(0).toUpperCase() + item.title.slice(1).toLowerCase()
}

/** What a screen reader hears on tuning in, and when something goes wrong. */
export function announcement(channel: Channel, airing: Airing, card: Card | null): string {
  const where = `Channel ${channel.number}, ${channel.name}.`
  const next = nextUpLine(airing)
  switch (card) {
    case 'break':
      return `${where} ${breakTitle(airing.item)}. ${next}`
    case 'trouble':
      return `${where} Technical difficulties, please stand by. ${next}`
    case 'over':
      return `${where} End of tape. ${next}`
    case 'power':
      return `${where} The TV is off. Press the button on the screen to turn it on.`
    default:
      return `${where} Now showing: ${airing.item.title}`
  }
}
