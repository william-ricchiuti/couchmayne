import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { ScheduleItem } from '@couchmayne/schedule'
import { planChannelIdentifiers, withBreaks } from './build.js'

function video(id: string): ScheduleItem {
  return { kind: 'video', id, title: id, durationSec: 600, tier: 'clean' }
}

describe('planChannelIdentifiers', () => {
  const noDef = {}

  it('preserves include order', () => {
    const def = { include: ['a', 'b', 'c'] }
    assert.deepEqual(planChannelIdentifiers(def, [], new Set(), new Set(), 10), ['a', 'b', 'c'])
  })

  it('skips excluded identifiers', () => {
    const def = { include: ['a', 'b'], exclude: ['b'] }
    assert.deepEqual(planChannelIdentifiers(def, ['c', 'd'], new Set(), new Set(), 10), ['a', 'c', 'd'])
  })

  it('skips globally banned identifiers', () => {
    const def = { include: ['x', 'a'] }
    assert.deepEqual(planChannelIdentifiers(def, [], new Set(), new Set(['x']), 10), ['a'])
  })

  it('dedupes against already-used identifiers', () => {
    const def = { include: ['a', 'b'] }
    assert.deepEqual(planChannelIdentifiers(def, ['c'], new Set(['a']), new Set(), 10), ['b', 'c'])
  })

  it('caps the search fill at maxItems', () => {
    const def = { include: ['a'] }
    assert.deepEqual(planChannelIdentifiers(def, ['b', 'c', 'd', 'e'], new Set(), new Set(), 3), [
      'a',
      'b',
      'c',
    ])
  })

  it('does not cap the explicit include list', () => {
    const def = { include: ['a', 'b', 'c', 'd'] }
    assert.deepEqual(planChannelIdentifiers(def, ['e'], new Set(), new Set(), 2), [
      'a',
      'b',
      'c',
      'd',
    ])
  })
})

describe('withBreaks', () => {
  it('leaves items untouched when no breaks config', () => {
    const items = [video('a'), video('b')]
    assert.deepEqual(withBreaks(items, undefined, 'clean', 'ch'), items)
  })

  it('inserts a break after every N programs but not after the last', () => {
    const items = [video('a'), video('b'), video('c'), video('d')]
    const out = withBreaks(items, { every: 2 }, 'clean', 'ch')
    assert.equal(out.length, 5)
    assert.equal(out[0].id, 'a')
    assert.equal(out[1].id, 'b')
    assert.equal(out[2].kind, 'break')
    assert.equal(out[3].id, 'c')
    assert.equal(out[4].id, 'd')
  })

  it('uses default label and duration', () => {
    const items = [video('a'), video('b'), video('c')]
    const out = withBreaks(items, { every: 1 }, 'clean', 'ch')
    const brk = out.find((i) => i.kind === 'break')
    assert.ok(brk)
    assert.equal(brk.title, 'SHORT BREAK')
    assert.equal(brk.durationSec, 20)
    assert.equal(brk.tier, 'clean')
  })

  it('respects a custom label and duration', () => {
    const items = [video('a'), video('b'), video('c')]
    const out = withBreaks(items, { every: 1, label: 'STATION ID', durationSec: 8 }, 'grey', 'ch')
    const brk = out.find((i) => i.kind === 'break')
    assert.ok(brk)
    assert.equal(brk.title, 'STATION ID')
    assert.equal(brk.durationSec, 8)
    assert.equal(brk.tier, 'grey')
  })
})
