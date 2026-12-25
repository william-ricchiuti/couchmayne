/// <reference types="node" />
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Channel, ScheduleItem } from '@couchmayne/schedule'
import { findPrograms, lineup, shortTag } from './lineup'

const EPOCH = 1_700_000_000
const HOUR = 3600

function item(title: string, durationSec: number, kind: ScheduleItem['kind'] = 'video'): ScheduleItem {
  return { kind, id: title, title, durationSec, tier: 'clean' }
}
function channel(id: string, items: ScheduleItem[], number = 1): Channel {
  return { id, name: id, number, tier: 'clean', items }
}
const titles = (l: ReturnType<typeof lineup>) => [l.now?.item.title, ...l.upcoming.map((a) => a.item.title)]

describe('lineup', () => {
  it('fills NEXT and LATER on a channel of eight-hour tapes', () => {
    const c = channel('long', [item('a', 8 * HOUR), item('b', 8 * HOUR), item('c', 8 * HOUR)])
    assert.deepEqual(titles(lineup(c, EPOCH, EPOCH + 60)), ['a', 'b', 'c'])
  })

  it('leaves station breaks out of NEXT and LATER', () => {
    const c = channel('b', [item('a', 100), item('BREAK', 20, 'break'), item('b', 100), item('c', 100)])
    assert.deepEqual(titles(lineup(c, EPOCH, EPOCH)), ['a', 'b', 'c'])
  })

  it('still says so when a break is what is on now', () => {
    const c = channel('b', [item('a', 100), item('BREAK', 20, 'break'), item('b', 100)])
    assert.deepEqual(titles(lineup(c, EPOCH, EPOCH + 110)), ['BREAK', 'b', 'a'])
  })

  it('gives the same answer for any moment of the same programme', () => {
    const c = channel('b', [item('a', 100), item('b', 50), item('c', 70)])
    const { now } = lineup(c, EPOCH, EPOCH + 140)
    assert.deepEqual(lineup(c, EPOCH, now!.startSec), lineup(c, EPOCH, EPOCH + 140))
  })

  it('has nothing coming up on a channel of breaks', () => {
    assert.deepEqual(titles(lineup(channel('b', [item('BREAK', 1, 'break')]), EPOCH, EPOCH)), ['BREAK'])
  })

  it('is empty for a channel with nothing on it', () => {
    assert.deepEqual(lineup(channel('e', []), EPOCH, EPOCH), { now: undefined, upcoming: [] })
  })
})

describe('shortTag', () => {
  const tagOf = (tags: string[] | undefined, more: Partial<ScheduleItem> = {}) =>
    shortTag({ ...item('Duck and Cover', 60), tags, ...more }, 'NASA')

  it('takes one tag out of a list', () => {
    assert.equal(tagOf(['Drama', 'Crime']), 'Drama')
    assert.equal(tagOf(['science fiction; feature film']), 'science fiction')
    assert.equal(tagOf(['NASA, NASA eClips, NIA']), 'NASA eClips')
  })
  it('skips the title, the channel, years, the decade and long ones', () => {
    assert.equal(tagOf(['duck and cover', 'nasa', '1951', '1950s', 'Atomic-nuclear: Civil defense', 'Animation'], { decade: '1950s' }), 'Animation')
  })
  it('is nothing when there is nothing short to say', () => {
    for (const none of [undefined, [], ['NASA'], [' , ;']]) assert.equal(tagOf(none), undefined)
  })
})

describe('findPrograms', () => {
  const one = channel('one', [item('Space Race', 100), item('Cooking', 100), item('SPACE BREAK', 20, 'break')], 1)
  const two = channel('two', [item('News', 30), item('Outer space', 100)], 2)
  const find = (q: string, at: number, limit?: number) =>
    findPrograms([one, two], EPOCH, at, q, limit).map((m) => `${m.airing.item.title}@${m.airing.startSec - EPOCH}`)

  it('lists what is on now first, then by when it airs, without breaks', () => {
    assert.deepEqual(find('space', EPOCH + 10), ['Space Race@0', 'Outer space@30'])
  })
  it('gives the next airing once something has already been on', () => {
    assert.deepEqual(find('space race', EPOCH + 150), ['Space Race@220'])
  })
  it('stops at the limit and ignores an empty query', () => {
    assert.equal(find('space', EPOCH, 1).length, 1)
    assert.deepEqual(find('  ', EPOCH), [])
  })
})
