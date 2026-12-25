import { airingsBetween, loopLengthSec } from '@couchmayne/schedule'
import type { Airing, Channel, ScheduleItem } from '@couchmayne/schedule'

// Long enough for three of the longest tapes (over six hours each) back to back.
const LOOKAHEAD_SEC = 36 * 3600
// Station breaks sit between programmes, so a few more airings than wanted are
// enough to find three real ones without walking the whole window.
const MAX_AIRINGS = 16

export interface Lineup {
  /** What is on air now, a station break included. */
  now: Airing | undefined
  /** The next programmes, breaks left out. */
  upcoming: Airing[]
}

export function lineup(channel: Channel, epoch: number, atSec: number, count = 2): Lineup {
  const [now, ...rest] = airingsBetween(channel, epoch, atSec, atSec + LOOKAHEAD_SEC, MAX_AIRINGS)
  return { now, upcoming: rest.filter((a) => a.item.kind !== 'break').slice(0, count) }
}

const LONGEST_TAG = 24

/**
 * One short tag to show with a programme. Uploaders put whole comma-separated
 * lists in one tag, and tag things with their own title, the channel or a year.
 */
export function shortTag(item: ScheduleItem, channelName: string): string | undefined {
  const known = [item.title, channelName, item.decade ?? ''].map((s) => s.toLowerCase())
  return item.tags
    ?.flatMap((t) => t.split(/[,;]/))
    .map((t) => t.trim())
    .find((t) => t !== '' && t.length <= LONGEST_TAG && !/^\d+$/.test(t) && !known.includes(t.toLowerCase()))
}

export interface ProgramMatch {
  channel: Channel
  airing: Airing
}

/** Programmes whose title contains `query`, soonest on air first. */
export function findPrograms(
  channels: Channel[],
  epoch: number,
  atSec: number,
  query: string,
  limit = 15,
): ProgramMatch[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const out: ProgramMatch[] = []
  for (const channel of channels) {
    const wanted = new Set<number>()
    channel.items.forEach((item, i) => {
      if (item.kind !== 'break' && item.title.toLowerCase().includes(q)) wanted.add(i)
    })
    if (wanted.size === 0) continue
    // One full loop holds the next airing of everything on the channel.
    for (const airing of airingsBetween(channel, epoch, atSec, atSec + loopLengthSec(channel))) {
      if (wanted.delete(airing.itemIndex)) out.push({ channel, airing })
    }
  }
  return out
    .sort((a, b) => Math.max(a.airing.startSec, atSec) - Math.max(b.airing.startSec, atSec))
    .slice(0, limit)
}
