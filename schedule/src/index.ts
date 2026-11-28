// Portable schedule engine.
//
// The single idea behind a "synchronized channel": a channel is a loop of
// items, each with a known duration. Given a shared epoch (unix seconds) and
// the current time, every client independently computes the same playback
// position, so everyone watching a channel sees the same thing at the same
// time. No server-side streaming is required.
//
// This module is intentionally dependency-free and framework-free so the same
// logic can be re-implemented in BrightScript (Roku), Swift, Kotlin, etc.

export type Tier = 'clean' | 'grey'

export type ScheduleItemKind = 'video' | 'break'

export interface ScheduleItem {
  kind: ScheduleItemKind
  /** archive.org identifier for `video`; arbitrary slug for `break`. */
  id: string
  title: string
  /** Duration in whole seconds. */
  durationSec: number
  /** Direct progressive MP4 URL (archive.org derivative). */
  mp4Url?: string
  /** Direct HLS playlist URL, when available. */
  hlsUrl?: string
  posterUrl?: string
  description?: string
  tier: Tier
}

export interface Channel {
  id: string
  name: string
  /** Cable-style channel number. */
  number: number
  tier: Tier
  description?: string
  items: ScheduleItem[]
  /** archive.org search query used to source this channel (for re-curation). */
  sourceQuery?: string
  /** archive.org search sort used when sourcing this channel. */
  sourceSort?: string
}

export interface ScheduleDoc {
  schema: 1
  generatedAt: string
  /** Unix-seconds anchor shared by every channel. */
  epoch: number
  channels: Channel[]
}

export interface NowPlaying {
  channel: Channel
  item: ScheduleItem
  itemIndex: number
  /** Seconds into the current item. */
  offsetSec: number
  /** Seconds remaining in the current item. */
  remainingSec: number
  next: ScheduleItem | null
  loopLengthSec: number
}

const DEFAULT_IDLE_SEC = 3600

/** Total duration of one full loop of a channel. */
export function loopLengthSec(channel: Channel): number {
  let total = 0
  for (const item of channel.items) total += item.durationSec
  return total
}

/** Position within the loop (seconds) at `nowSec`. Always in [0, loopLength). */
export function loopOffsetSec(epoch: number, loopLength: number, nowSec: number): number {
  if (loopLength <= 0) return 0
  const delta = nowSec - epoch
  return ((delta % loopLength) + loopLength) % loopLength
}

/** Resolve what is playing on `channel` at `nowSec`. */
export function nowPlaying(channel: Channel, epoch: number, nowSec: number): NowPlaying {
  const loop = loopLengthSec(channel)

  if (loop <= 0 || channel.items.length === 0) {
    const idle: ScheduleItem = {
      kind: 'video',
      id: 'idle',
      title: channel.name,
      durationSec: DEFAULT_IDLE_SEC,
      tier: channel.tier,
    }
    return {
      channel,
      item: idle,
      itemIndex: 0,
      offsetSec: 0,
      remainingSec: DEFAULT_IDLE_SEC,
      next: null,
      loopLengthSec: DEFAULT_IDLE_SEC,
    }
  }

  const offset = loopOffsetSec(epoch, loop, nowSec)
  let acc = 0
  for (let i = 0; i < channel.items.length; i++) {
    const item = channel.items[i]
    const start = acc
    const end = acc + item.durationSec
    if (offset < end) {
      return {
        channel,
        item,
        itemIndex: i,
        offsetSec: offset - start,
        remainingSec: end - offset,
        next: channel.items[(i + 1) % channel.items.length],
        loopLengthSec: loop,
      }
    }
    acc = end
  }

  // Defensive: only reachable if an item has a non-positive duration.
  const last = channel.items[channel.items.length - 1]
  return {
    channel,
    item: last,
    itemIndex: channel.items.length - 1,
    offsetSec: 0,
    remainingSec: last.durationSec,
    next: channel.items[0] ?? null,
    loopLengthSec: loop,
  }
}

/** Compute the wall-clock unix second an item starts playing, given its index. */
export function itemStartSec(channel: Channel, itemIndex: number): number {
  let acc = 0
  for (let i = 0; i < itemIndex && i < channel.items.length; i++) {
    acc += channel.items[i].durationSec
  }
  return acc
}

export function isScheduleDoc(value: unknown): value is ScheduleDoc {
  const doc = value as ScheduleDoc
  return (
    !!doc &&
    doc.schema === 1 &&
    typeof doc.epoch === 'number' &&
    Array.isArray(doc.channels) &&
    doc.channels.every((c) => Array.isArray(c.items))
  )
}
