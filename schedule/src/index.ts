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
  tier: Tier
  /** Original year, when known (from archive.org metadata). */
  year?: number
  /** Decade label derived from `year`, e.g. "1970s". */
  decade?: string
  /** Subject/tags from archive.org metadata. */
  tags?: string[]
  /** Licence or rights-statement URL the uploader declared, when there is one. */
  licenseUrl?: string
  /** Who made it, as credited on archive.org. */
  creator?: string
}

export interface Channel {
  id: string
  name: string
  /** Cable-style channel number. */
  number: number
  tier: Tier
  description?: string
  /**
   * This channel's own anchor (unix seconds). When present it is used instead
   * of the document's epoch, so one channel can change its line-up without
   * its viewers being thrown to a different programme. See `reanchor`.
   */
  epoch?: number
  items: ScheduleItem[]
  /** archive.org search query used to source this channel (for re-curation). */
  sourceQuery?: string
  /** archive.org search sort used when sourcing this channel. */
  sourceSort?: string
}

export interface ScheduleDoc {
  schema: 1
  generatedAt: string
  /** Unix-seconds anchor for every channel that doesn't carry its own. */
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

/** The anchor in force for a channel: its own if it has one, else the document's. */
export function channelEpoch(channel: Channel, docEpoch: number): number {
  return channel.epoch ?? docEpoch
}

/**
 * Resolve what is playing on `channel` at `nowSec`. Pass the document's epoch;
 * a channel's own epoch wins over it.
 */
export function nowPlaying(channel: Channel, docEpoch: number, nowSec: number): NowPlaying {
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

  const offset = loopOffsetSec(channelEpoch(channel, docEpoch), loop, nowSec)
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

/**
 * How far into the loop (seconds) an item starts, given its index. This is not
 * a wall-clock time: use `airingsBetween` for that.
 */
export function itemStartSec(channel: Channel, itemIndex: number): number {
  let acc = 0
  for (let i = 0; i < itemIndex && i < channel.items.length; i++) {
    acc += channel.items[i].durationSec
  }
  return acc
}

export interface Airing {
  item: ScheduleItem
  itemIndex: number
  /** Absolute unix second this airing starts. */
  startSec: number
  /** Absolute unix second this airing ends. */
  endSec: number
}

/**
 * All airings of `channel` overlapping the window from `fromSec` up to but not
 * including `toSec`, in chronological order. An airing that ends exactly at
 * `fromSec`, or starts exactly at `toSec`, is left out. The channel loops
 * forever, so this walks loop iterations. Deterministic and pure — safe to use
 * for EPG rendering. As with `nowPlaying`, a channel's own epoch wins.
 */
export function airingsBetween(
  channel: Channel,
  docEpoch: number,
  fromSec: number,
  toSec: number,
  maxResults = 500,
): Airing[] {
  const loop = loopLengthSec(channel)
  if (loop <= 0 || channel.items.length === 0) return []

  const epoch = channelEpoch(channel, docEpoch)
  const results: Airing[] = []
  const firstLoop = Math.floor((fromSec - epoch) / loop) - 1
  const lastLoop = Math.floor((toSec - epoch) / loop) + 1

  for (let k = firstLoop; k <= lastLoop; k++) {
    const loopStart = epoch + k * loop
    let acc = 0
    for (let i = 0; i < channel.items.length; i++) {
      const item = channel.items[i]
      const start = loopStart + acc
      const end = start + item.durationSec
      if (end > fromSec && start < toSec) {
        results.push({ item, itemIndex: i, startSec: start, endSec: end })
        if (results.length >= maxResults) return results
      }
      acc += item.durationSec
    }
  }
  return results
}

/**
 * The epoch that keeps a channel steady when its line-up changes: whatever is
 * on air at `nowSec` stays on air at the same point.
 *
 * Without this, adding or removing a single item moves the whole channel. The
 * loop gets a different length, and that difference is multiplied by every
 * loop played since the epoch.
 *
 * If the programme on air is gone from `newItems`, the one that took its place
 * (or, failing that, the one that followed it) starts from the top at `nowSec`.
 */
export function reanchor(
  oldChannel: Channel,
  newItems: ScheduleItem[],
  docEpoch: number,
  nowSec: number,
): number {
  const now = Math.floor(nowSec)
  const oldEpoch = channelEpoch(oldChannel, docEpoch)
  const newLoop = loopLengthSec({ ...oldChannel, items: newItems })
  if (newLoop <= 0) return oldEpoch
  if (loopLengthSec(oldChannel) <= 0) return now

  const playing = nowPlaying(oldChannel, docEpoch, now)
  const { index, offsetSec } = resumePoint(oldChannel.items, newItems, playing)

  let position = offsetSec
  for (let i = 0; i < index; i++) position += newItems[i].durationSec

  // Leave the epoch alone when it already gives the right answer.
  if (loopOffsetSec(oldEpoch, newLoop, now) === position % newLoop) return oldEpoch
  // Rounded down, so a line-up with fractions can't slip back into the item before.
  return Math.floor(now - position)
}

/** Where in `newItems` to pick up, given what was playing in `oldItems`. */
function resumePoint(
  oldItems: ScheduleItem[],
  newItems: ScheduleItem[],
  playing: NowPlaying,
): { index: number; offsetSec: number } {
  const { item, itemIndex, offsetSec } = playing
  const find = (wanted: ScheduleItem, near: number): number => {
    const same = (i: ScheduleItem | undefined) => i?.kind === 'video' && i.id === wanted.id
    return same(newItems[near]) ? near : newItems.findIndex(same)
  }

  if (item.kind === 'video') {
    const index = find(item, itemIndex)
    if (index >= 0) {
      return offsetSec < newItems[index].durationSec
        ? { index, offsetSec }
        : { index: (index + 1) % newItems.length, offsetSec: 0 }
    }
  }

  // Break ids are only positions, so a break is placed by the programme that
  // ran before it. So is the slot of a programme that has gone.
  let index = 0
  for (let i = itemIndex - 1; i >= 0; i--) {
    if (oldItems[i].kind !== 'video') continue
    const before = find(oldItems[i], i)
    if (before >= 0) {
      index = (before + 1) % newItems.length
      break
    }
  }
  if (item.kind === 'break') {
    const sameBreak = newItems[index].kind === 'break' && offsetSec < newItems[index].durationSec
    return { index, offsetSec: sameBreak ? offsetSec : 0 }
  }
  // Go straight to a programme rather than to another break card.
  while (newItems[index].kind === 'break' && index + 1 < newItems.length) index++
  return { index, offsetSec: 0 }
}

/**
 * Whether a value can be an epoch in unix seconds. The upper bound catches the
 * usual mistake, milliseconds, which would put every channel at a random spot.
 */
export function isSaneEpoch(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value < 1e11
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isTier(value: unknown): value is Tier {
  return value === 'clean' || value === 'grey'
}

function isScheduleItem(value: unknown): value is ScheduleItem {
  return (
    isRecord(value) &&
    (value.kind === 'video' || value.kind === 'break') &&
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.durationSec === 'number' &&
    Number.isFinite(value.durationSec) &&
    value.durationSec > 0 &&
    isTier(value.tier)
  )
}

function isChannel(value: unknown): value is Channel {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.number === 'number' &&
    Number.isFinite(value.number) &&
    isTier(value.tier) &&
    (value.epoch === undefined || isSaneEpoch(value.epoch)) &&
    Array.isArray(value.items) &&
    value.items.every(isScheduleItem)
  )
}

/** Strict check of a schedule document from the network or disk. Never throws. */
export function isScheduleDoc(value: unknown): value is ScheduleDoc {
  return (
    isRecord(value) &&
    value.schema === 1 &&
    isSaneEpoch(value.epoch) &&
    Array.isArray(value.channels) &&
    value.channels.every(isChannel)
  )
}
