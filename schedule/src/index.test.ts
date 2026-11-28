import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  loopLengthSec,
  loopOffsetSec,
  nowPlaying,
  itemStartSec,
  airingsBetween,
  type Channel,
  type ScheduleItem,
} from './index.js'

function item(id: string, durationSec: number): ScheduleItem {
  return { kind: 'video', id, title: id, durationSec, tier: 'clean' }
}

function channel(id: string, durations: number[]): Channel {
  return {
    id,
    name: id,
    number: 1,
    tier: 'clean',
    items: durations.map((d, i) => item(`${id}-${i}`, d)),
  }
}

const EPOCH = 1_700_000_000

describe('loopOffsetSec', () => {
  it('starts at zero at the epoch', () => {
    assert.equal(loopOffsetSec(EPOCH, 100, EPOCH), 0)
  })

  it('wraps around the loop length', () => {
    assert.equal(loopOffsetSec(EPOCH, 100, EPOCH + 125), 25)
    assert.equal(loopOffsetSec(EPOCH, 100, EPOCH + 100), 0)
  })

  it('is negative-safe (time before epoch)', () => {
    assert.equal(loopOffsetSec(EPOCH, 100, EPOCH - 25), 75)
  })

  it('is safe for a zero-length loop', () => {
    assert.equal(loopOffsetSec(EPOCH, 0, EPOCH + 50), 0)
  })
})

describe('nowPlaying', () => {
  it('finds the first item at the epoch', () => {
    const c = channel('c', [30, 20, 50])
    const np = nowPlaying(c, EPOCH, EPOCH)
    assert.equal(np.item.id, 'c-0')
    assert.equal(np.offsetSec, 0)
    assert.equal(np.remainingSec, 30)
    assert.equal(np.next?.id, 'c-1')
    assert.equal(np.loopLengthSec, 100)
  })

  it('finds a mid-loop item with the correct offset', () => {
    const c = channel('c', [30, 20, 50])
    const np = nowPlaying(c, EPOCH, EPOCH + 45) // 15s into the 20s item
    assert.equal(np.item.id, 'c-1')
    assert.equal(np.offsetSec, 15)
    assert.equal(np.remainingSec, 5)
    assert.equal(np.next?.id, 'c-2')
  })

  it('wraps to the first item after a full loop', () => {
    const c = channel('c', [30, 20, 50])
    const np = nowPlaying(c, EPOCH, EPOCH + 100 + 10) // 10s into the first item again
    assert.equal(np.item.id, 'c-0')
    assert.equal(np.offsetSec, 10)
  })

  it('returns a synthetic idle item for an empty channel', () => {
    const c = channel('empty', [])
    const np = nowPlaying(c, EPOCH, EPOCH + 1000)
    assert.equal(np.item.id, 'idle')
    assert.equal(np.next, null)
  })
})

describe('itemStartSec', () => {
  it('sums prior durations', () => {
    const c = channel('c', [30, 20, 50])
    assert.equal(itemStartSec(c, 0), 0)
    assert.equal(itemStartSec(c, 1), 30)
    assert.equal(itemStartSec(c, 2), 50)
  })
})

describe('airingsBetween', () => {
  it('lists airings fully inside the window', () => {
    const c = channel('c', [30, 20, 50])
    const airings = airingsBetween(c, EPOCH, EPOCH, EPOCH + 50)
    assert.equal(airings.length, 2)
    assert.equal(airings[0].item.id, 'c-0')
    assert.equal(airings[0].startSec, EPOCH)
    assert.equal(airings[0].endSec, EPOCH + 30)
    assert.equal(airings[1].item.id, 'c-1')
    assert.equal(airings[1].startSec, EPOCH + 30)
    assert.equal(airings[1].endSec, EPOCH + 50)
  })

  it('includes a program that began before the window', () => {
    const c = channel('c', [30, 20, 50])
    const airings = airingsBetween(c, EPOCH, EPOCH + 25, EPOCH + 40)
    assert.equal(airings.length, 2)
    assert.equal(airings[0].item.id, 'c-0')
    assert.equal(airings[0].startSec, EPOCH) // still reports true start
    assert.equal(airings[1].item.id, 'c-1')
  })

  it('wraps across loop boundaries', () => {
    const c = channel('c', [30, 20]) // loop = 50
    const airings = airingsBetween(c, EPOCH, EPOCH + 45, EPOCH + 65)
    assert.equal(airings.length, 2)
    assert.equal(airings[0].item.id, 'c-1') // 30..50
    assert.equal(airings[0].startSec, EPOCH + 30)
    assert.equal(airings[1].item.id, 'c-0') // 50..80 wrapped
    assert.equal(airings[1].startSec, EPOCH + 50)
  })

  it('returns empty for an empty channel', () => {
    const c = channel('empty', [])
    assert.deepEqual(airingsBetween(c, EPOCH, EPOCH, EPOCH + 100), [])
  })

  it('respects maxResults', () => {
    const c = channel('c', [10, 10, 10]) // loop = 30
    const airings = airingsBetween(c, EPOCH, EPOCH, EPOCH + 100, 3)
    assert.equal(airings.length, 3)
  })
})
