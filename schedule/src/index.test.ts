import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  loopLengthSec,
  loopOffsetSec,
  nowPlaying,
  itemStartSec,
  airingsBetween,
  isScheduleDoc,
  reanchor,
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

describe('airingsBetween edges', () => {
  it('leaves out an airing that ends at the start or starts at the end', () => {
    const c = channel('c', [30, 20, 50])
    const airings = airingsBetween(c, EPOCH, EPOCH + 30, EPOCH + 50)
    assert.deepEqual(airings.map((a) => a.item.id), ['c-1'])
  })
})

describe('a channel with its own epoch', () => {
  const c: Channel = { ...channel('c', [30, 20, 50]), epoch: EPOCH + 1000 }

  it('is what nowPlaying goes by', () => {
    const np = nowPlaying(c, EPOCH + 7, EPOCH + 1035)
    assert.equal(np.item.id, 'c-1')
    assert.equal(np.offsetSec, 5)
  })

  it('is what airingsBetween goes by', () => {
    const [first] = airingsBetween(c, EPOCH + 7, EPOCH + 1000, EPOCH + 1010)
    assert.equal(first.item.id, 'c-0')
    assert.equal(first.startSec, EPOCH + 1000)
  })
})

describe('reanchor', () => {
  // Many loops after the epoch, 15s into c-2.
  const old = channel('c', [30, 20, 50, 40])
  const NOW = EPOCH + 140 * 1003 + 65

  const after = (items: ScheduleItem[], from: Channel = old, now = NOW) => {
    const epoch = reanchor(from, items, EPOCH, now)
    return { epoch, np: nowPlaying({ ...from, items, epoch }, EPOCH, now) }
  }

  it('is needed: without it, removing one item moves the channel', () => {
    const items = old.items.slice(1)
    assert.equal(nowPlaying(old, EPOCH, NOW).item.id, 'c-2')
    assert.equal(nowPlaying({ ...old, items }, EPOCH, NOW).item.id, 'c-1')
  })

  it('returns the same epoch when nothing changed', () => {
    assert.equal(after(old.items).epoch, EPOCH)
    assert.equal(after(old.items, { ...old, epoch: EPOCH + 9 }).epoch, EPOCH + 9)
  })

  it('keeps the programme and offset when another item is removed, added or resized', () => {
    const [a, b, c, d] = old.items
    for (const items of [[b, c, d], [a, b, c], [item('new', 77), a, b, c, d], [a, item('b2', 5), c, d], [d, c, b, a]]) {
      const { np } = after(items)
      assert.equal(np.item.id, 'c-2')
      assert.equal(np.offsetSec, 15)
    }
  })

  it('starts the replacement from the top when the programme on air was swapped', () => {
    const [a, b, , d] = old.items
    const { np } = after([a, b, item('new', 900), d])
    assert.equal(np.item.id, 'new')
    assert.equal(np.offsetSec, 0)
  })

  it('starts the next programme when the one on air was removed', () => {
    const [a, b, c, d] = old.items
    const { np } = after([a, b, d])
    assert.equal(np.item.id, d.id)
    assert.equal(np.offsetSec, 0)
    // The last one: round to the top of the loop.
    const last = after([a, b, c], old, NOW + 40)
    assert.equal(last.np.item.id, a.id)
    assert.equal(last.np.offsetSec, 0)
  })

  it('moves on when the programme on air became shorter than the time already played', () => {
    const [a, b, c, d] = old.items
    const { np } = after([a, b, { ...c, durationSec: 10 }, d])
    assert.equal(np.item.id, d.id)
  })

  it('places a break by the programme before it, not by its id', () => {
    const brk = (n: number): ScheduleItem => ({ ...item(`c-break-${n}`, 20), kind: 'break' })
    const [a, b, c, d] = old.items
    const from = { ...old, items: [a, brk(1), b, brk(2), c, d] }
    // 5s into the second break.
    const now = EPOCH + 180 * 50 + 75
    assert.equal(nowPlaying(from, EPOCH, now).item.id, 'c-break-2')
    const { np } = after([b, brk(1), c, brk(2), d], from, now)
    assert.equal(np.item.id, 'c-break-1')
    assert.equal(np.offsetSec, 5)
  })

  it('copes with empty line-ups and a fractional clock', () => {
    assert.equal(reanchor(old, [], EPOCH, NOW), EPOCH)
    assert.equal(reanchor(channel('c', []), old.items, EPOCH, NOW), NOW)
    assert.ok(Number.isInteger(reanchor(old, old.items.slice(1), EPOCH, NOW + 0.7)))
  })

  it('does not slip back into the programme before when lengths have fractions', () => {
    const [, b, , d] = old.items
    const { np } = after([item('c-0', 30.4), b, item('new', 900), d])
    assert.equal(np.item.id, 'new')
    assert.ok(np.offsetSec < 1)
  })
})

describe('isScheduleDoc', () => {
  const good = () => ({
    schema: 1,
    generatedAt: '2026-01-01T00:00:00.000Z',
    epoch: EPOCH,
    channels: [channel('c', [30, 20])],
  })
  const withItem = (patch: object) => {
    const doc = good()
    Object.assign(doc.channels[0].items[0], patch)
    return doc
  }

  it('accepts a good document, with or without a channel epoch', () => {
    assert.equal(isScheduleDoc(good()), true)
    const doc = good()
    doc.channels[0].epoch = EPOCH + 5
    assert.equal(isScheduleDoc(doc), true)
  })

  it('rejects anything that is not a document, without throwing', () => {
    for (const v of [null, undefined, 1, 'x', [], {}, { schema: 1, epoch: 1, channels: [null] }]) {
      assert.equal(isScheduleDoc(v), false)
    }
  })

  it('rejects epochs that are missing, not finite or in milliseconds', () => {
    for (const epoch of [undefined, '1', NaN, Infinity, -1, EPOCH * 1000]) {
      assert.equal(isScheduleDoc({ ...good(), epoch }), false)
      if (epoch === undefined) continue
      const doc = good()
      Object.assign(doc.channels[0], { epoch })
      assert.equal(isScheduleDoc(doc), false)
    }
  })

  it('rejects items with no usable duration, and null items', () => {
    for (const durationSec of [0, -5, NaN, Infinity, '30', null]) {
      assert.equal(isScheduleDoc(withItem({ durationSec })), false)
    }
    assert.equal(isScheduleDoc({ ...good(), channels: [{ ...good().channels[0], items: [null] }] }), false)
  })
})
