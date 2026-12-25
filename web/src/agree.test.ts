// The list, the guide grid, search and the player each work out what's on in
// their own way. Checked here against the real schedule: they must agree.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { nowPlaying } from '@couchmayne/schedule'
import type { ScheduleDoc } from '@couchmayne/schedule'
import { timeOfDay } from './clock'
import { findPrograms, lineup, nextProgram } from './lineup'
import { airingAt, clockTime } from './playback'

const doc = JSON.parse(
  readFileSync(new URL('../public/data/channels.json', import.meta.url), 'utf8'),
) as ScheduleDoc

const HOUR = 3600
const START = doc.epoch + 30 * 24 * HOUR
// An odd step, so the moments fall all over the programmes and into some breaks.
const MOMENTS = Array.from({ length: 60 }, (_, i) => START + i * (HOUR + 613))

describe('every view of a channel', () => {
  it('shows the same programme, times and next programme', () => {
    for (const channel of doc.channels) {
      for (const at of MOMENTS) {
        const where = `${channel.id} at ${at}`
        const player = airingAt(channel, doc.epoch, at)
        const { now, upcoming } = lineup(channel, doc.epoch, at)
        const { itemIndex } = nowPlaying(channel, doc.epoch, at)

        assert.equal(now?.item, player.item, where)
        assert.equal(now?.startSec, player.startSec, where)
        assert.equal(now?.endSec, player.endSec, where)
        assert.equal(upcoming[0]?.item, player.next?.item, where)
        assert.equal(upcoming[0]?.startSec, player.next?.startSec, where)
        assert.equal(nextProgram(channel, itemIndex), player.next?.item, where)
      }
    }
  })

  it('is what search says is on now', () => {
    for (const channel of doc.channels) {
      const { item, startSec } = airingAt(channel, doc.epoch, START)
      if (item.kind === 'break') continue
      const [found] = findPrograms([channel], doc.epoch, START, item.title)
      assert.equal(found.airing.item, item, channel.id)
      assert.equal(found.airing.startSec, startSec, channel.id)
    }
  })

  it('writes the time the same way', () => {
    for (const at of MOMENTS) assert.equal(clockTime(at), timeOfDay(at))
  })
})
