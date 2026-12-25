/// <reference types="node" />
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Channel, ScheduleItem } from '@couchmayne/schedule'
import { timeOfDay } from './clock'
import {
  STALL_LIMIT_MS,
  airingAt,
  announcement,
  badgeFor,
  cardFor,
  isPastEnd,
  lengthLabel,
  liveOffsetSec,
  nextUpLine,
  retryDelayMs,
  startWatch,
  stepWatch,
} from './playback'

const EPOCH = 1_700_000_000
const video = (id: string, durationSec: number): ScheduleItem => ({
  kind: 'video', id, title: id, durationSec, tier: 'clean', mp4Url: `${id}.mp4`,
})
const pause: ScheduleItem = { kind: 'break', id: 'br', title: 'SHORT BREAK', durationSec: 20, tier: 'clean' }
const channel = (...items: ScheduleItem[]): Channel => ({ id: 'c', name: 'Toons', number: 3, tier: 'clean', items })

describe('airingAt', () => {
  it('keeps one key for the whole programme', () => {
    const c = channel(video('a', 100), video('b', 100))
    assert.equal(airingAt(c, EPOCH, EPOCH + 1).key, airingAt(c, EPOCH, EPOCH + 99).key)
    assert.notEqual(airingAt(c, EPOCH, EPOCH + 99).key, airingAt(c, EPOCH, EPOCH + 100).key)
  })

  it('keeps one key with a fractional epoch', () => {
    const c = channel(video('a', 100.1), video('b', 99.7))
    const keys = new Set<string>()
    for (let s = 1; s < 100; s++) keys.add(airingAt(c, EPOCH + 0.3, EPOCH + s).key)
    assert.equal(keys.size, 1)
  })

  it('counts a repeat of the same film as a new airing', () => {
    const c = channel(video('a', 100))
    assert.notEqual(airingAt(c, EPOCH, EPOCH + 50).key, airingAt(c, EPOCH, EPOCH + 150).key)
  })

  it('looks past the break for what is next', () => {
    const a = airingAt(channel(video('a', 100), pause, video('b', 100)), EPOCH, EPOCH + 10)
    assert.equal(a.next?.item.id, 'b')
    assert.equal(a.next?.startSec, EPOCH + 120)
    assert.equal(nextUpLine(a), `Next up at ${timeOfDay(EPOCH + 120)}: b`)
  })

  it('copes with an empty channel', () => {
    const a = airingAt(channel(), EPOCH, EPOCH + 10)
    assert.equal(a.url, undefined)
    assert.equal(a.next, null)
    assert.equal(nextUpLine(a), '')
    assert.equal(a.key, airingAt(channel(), EPOCH, EPOCH + 11).key)
  })
})

describe('where live is', () => {
  it('moves with the clock, not with the last tick', () => {
    assert.equal(liveOffsetSec(EPOCH, (EPOCH + 30) * 1000 + 500), 30.5)
    assert.equal(liveOffsetSec(EPOCH, (EPOCH - 5) * 1000), 0)
  })

  it('knows when the file is too short for it', () => {
    assert.equal(isPastEnd(200, 180), true)
    assert.equal(isPastEnd(100, 180), false)
    assert.equal(isPastEnd(100, NaN), false)
    assert.equal(isPastEnd(100, Infinity), false)
  })
})

describe('badgeFor', () => {
  it('says live only when it is', () => {
    assert.equal(badgeFor('playing', 3, true), 'live')
    assert.equal(badgeFor('playing', 9, true), 'behind')
    assert.equal(badgeFor('playing', -9, true), 'behind')
    assert.equal(badgeFor('paused', 0, true), 'behind')
    assert.equal(badgeFor('blocked', 0, true), 'none')
    assert.equal(badgeFor('loading', 0, true), 'none')
    assert.equal(badgeFor('trouble', 0, true), 'none')
  })

  it('offers live after a tape ends only if there is a live spot on it', () => {
    assert.equal(badgeFor('over', 0, true), 'behind')
    assert.equal(badgeFor('over', 0, false), 'none')
  })
})

describe('cardFor', () => {
  const at = (...items: ScheduleItem[]) => airingAt(channel(...items), EPOCH, EPOCH)
  it('picks the card', () => {
    assert.equal(cardFor(at(video('a', 9)), 'playing'), null)
    assert.equal(cardFor(at(video('a', 9)), 'blocked'), 'power')
    assert.equal(cardFor(at(video('a', 9)), 'trouble'), 'trouble')
    assert.equal(cardFor(at(video('a', 9)), 'over'), 'over')
    assert.equal(cardFor(at(pause), 'idle'), 'break')
    assert.equal(cardFor(at({ ...video('a', 9), mp4Url: undefined }), 'idle'), 'trouble')
  })

  it('announces the channel and the trouble', () => {
    const a = at(video('a', 9), video('b', 9))
    assert.equal(announcement(channel(), a, null), 'Channel 3, Toons. Now showing: a')
    assert.match(announcement(channel(), a, 'trouble'), /Technical difficulties.*Next up at .*: b$/)
  })

  it('calls a break by its own name', () => {
    const card = { ...pause, title: 'HOLIDAY CARD' }
    assert.match(announcement(channel(), at(pause, video('b', 9)), 'break'), /Toons\. Short break\. Next up/)
    assert.match(announcement(channel(), at(card, video('b', 9)), 'break'), /Toons\. Holiday card\. Next up/)
  })
})

describe('retryDelayMs', () => {
  it('spaces a few tries out, then gives up', () => {
    const waits = [0, 1, 2, 3].map(retryDelayMs)
    assert.equal(waits[3], null)
    assert.ok(waits[0]! >= 5000 && waits[1]! > waits[0]! && waits[2]! > waits[1]!)
  })
})

describe('stepWatch', () => {
  const run = (positions: number[], shouldMove = true) => {
    let w = startWatch(positions[0], 0)
    return positions.slice(1).map((position, i) => {
      const r = stepWatch(w, { ms: (i + 1) * 1000, position, shouldMove, limitMs: STALL_LIMIT_MS })
      w = r.watch
      return r.verdict
    })
  }
  it('sees a stall, then calls it stuck', () => {
    const v = run([5, 6, ...Array(18).fill(6)])
    assert.deepEqual(v.slice(0, 3), ['moving', 'moving', 'slow'])
    assert.equal(v.indexOf('stuck'), 18)
  })
  it('leaves a paused picture alone', () => {
    assert.ok(run(Array(40).fill(6), false).every((v) => v === 'moving'))
  })
  it('does not blame the stream for a sleeping computer', () => {
    const r = stepWatch(startWatch(6, 0), { ms: 3_600_000, position: 6, shouldMove: true, limitMs: STALL_LIMIT_MS })
    assert.equal(r.verdict, 'jumped')
  })
})

describe('lengthLabel', () => {
  it('never says 0 min', () => {
    assert.equal(lengthLabel(20), '20 sec')
    assert.equal(lengthLabel(664), '11 min')
  })
})
