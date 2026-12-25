/// <reference types="node" />
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { airsAt, headerClock, timeOfDay } from './clock'

const at = (h: number, m: number, day = 5) => new Date(2026, 0, day, h, m).getTime() / 1000
// Some versions of Node put a narrow no-break space before AM/PM.
const plain = (s: string) => s.replace(/\s/g, ' ')

describe('clock', () => {
  it('uses the same 12 or 24 hours in the header and the guide', () => {
    assert.equal(plain(timeOfDay(at(21, 40), 'en-US')), '9:40 PM')
    assert.match(plain(headerClock(at(21, 40), 'en-US')), /9:40 PM$/)
    assert.equal(timeOfDay(at(21, 40), 'en-GB'), '21:40')
    assert.match(headerClock(at(21, 40), 'en-GB'), /21:40$/)
  })

  it('says when a programme airs', () => {
    assert.equal(airsAt(at(20, 0), at(20, 0), 'en-US'), 'on now')
    assert.equal(plain(airsAt(at(21, 40), at(20, 0), 'en-US')), '9:40 PM')
    assert.equal(plain(airsAt(at(1, 5, 6), at(20, 0), 'en-US')), 'Tue 1:05 AM')
  })
})
