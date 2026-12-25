import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { nowPlaying, type ScheduleDoc, type ScheduleItem } from '@couchmayne/schedule'
import { buildSchedule, planChannelIdentifiers, type BuildOptions } from './build.js'
import { withBreaks } from './programme.js'
import { PD, channelDef, configOf, fakeArchive, film, ids, tempDir } from './fake-archive.js'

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

const NOW = 1_800_000_000
const EPOCH = 1_795_836_602

function setup(...defs: Parameters<typeof configOf>) {
  const fake = fakeArchive()
  const cacheDir = tempDir()
  let clock = NOW * 1000
  return {
    fake,
    cfg: configOf(...defs),
    cacheDir,
    advance: (ms: number) => (clock += ms),
    build: (cfg: ReturnType<typeof configOf>, opts: Partial<BuildOptions> = {}) =>
      buildSchedule(cfg, { cacheDir, useCache: true, onlyChannels: [], http: fake.http, now: () => clock, ...opts }),
  }
}

const shown = (doc: ScheduleDoc, id: string) =>
  doc.channels.find((c) => c.id === id)?.items.filter((i) => i.kind === 'video').map((i) => i.id)

const docOf = (...channels: Array<[string, string[]]>): ScheduleDoc => ({
  schema: 1,
  generatedAt: '',
  epoch: EPOCH,
  channels: channels.map(([id, items]) => ({ id, name: id, number: 1, tier: 'clean', items: items.map(video) })),
})

describe('buildSchedule', () => {
  it('keeps grey items off a clean channel and fills up from further down the list', async () => {
    const { fake, cfg, build } = setup(channelDef('a', { maxItems: 3 }), channelDef('b', { maxItems: 2, trustSource: true }))
    fake.search = { a: ['nc', 'none', 'ok1', 'ok2', 'ok3', 'ok4'], b: ['b-none', 'b-nc', 'b2'] }
    fake.metadata = {
      nc: film('nc', { licenseurl: 'https://creativecommons.org/licenses/by-nc/4.0/' }),
      none: film('none', {}),
      'b-none': film('b-none', {}),
      'b-nc': film('b-nc', { licenseurl: 'https://creativecommons.org/licenses/by-nc/4.0/' }),
    }
    const { doc, kept } = await build(cfg)
    assert.deepEqual(shown(doc, 'a'), ['ok1', 'ok2', 'ok3'])
    assert.deepEqual(shown(doc, 'b'), ['b-none', 'b2'])
    assert.deepEqual(kept, [])
    assert.equal(doc.channels[0].items[0].licenseUrl, PD)
  })

  it("doesn't let a search take what a later channel lists by hand", async () => {
    const { fake, cfg, build } = setup(channelDef('a'), channelDef('b', { search: undefined, include: ['picked'] }))
    fake.search = { a: ['a1', 'picked', 'a2'] }
    const { doc } = await build(cfg)
    assert.deepEqual(shown(doc, 'a'), ['a1', 'a2'])
    assert.deepEqual(shown(doc, 'b'), ['picked'])
  })

  it('counts an item the config calls grey as grey, whatever it declares', async () => {
    const { fake, build } = setup()
    fake.search = { a: ['x', 'y'], b: ['x', 'z'] }
    const cfg = { ...configOf(channelDef('a'), channelDef('b', { tier: 'grey' })), grey: ['x'] }
    const { doc } = await build(cfg)
    assert.deepEqual(doc.channels.map((c) => c.items.map((i) => [i.id, i.tier])), [[['y', 'clean']], [['x', 'grey'], ['z', 'clean']]])
  })

  it('takes a hand-picked item at its word when it declares nothing', async () => {
    const { fake, cfg, build } = setup(channelDef('a', { include: ['pick'], search: undefined }))
    fake.metadata.pick = film('pick', {})
    assert.deepEqual(shown((await build(cfg)).doc, 'a'), ['pick'])
  })

  it('keeps a channel as it was when its search fails', async () => {
    const { fake, cfg, build } = setup(...['a', 'b', 'c', 'd'].map((id) => channelDef(id)))
    for (const id of ['a', 'c', 'd']) fake.search[id] = ids(id, 4)
    fake.search.b = 503
    const previous = docOf(['a', ids('a', 4)], ['b', ids('old', 4)])
    const { doc, kept, refused } = await build(cfg, { previous })
    assert.deepEqual(shown(doc, 'b'), ids('old', 4))
    assert.deepEqual(kept.map((k) => k.id), ['b'])
    assert.equal(refused, undefined)
  })

  it('keeps a channel that would lose more than half its programmes', async () => {
    const { fake, cfg, build } = setup(channelDef('a'), channelDef('b'))
    fake.search = { a: ids('a', 4), b: ids('b', 5) }
    const previous = docOf(['a', ids('old', 10)], ['b', ids('b', 10)])
    const { doc, kept } = await build(cfg, { previous })
    assert.deepEqual(shown(doc, 'a'), ids('old', 10))
    assert.deepEqual(shown(doc, 'b'), ids('b', 5))
    assert.deepEqual(kept.map((k) => k.id), ['a'])
  })

  it('leaves a programme on when only its own lookup failed', async () => {
    const { fake, cfg, build } = setup(channelDef('a'))
    fake.search.a = ids('a', 5)
    fake.metadata.a2 = new TypeError('fetch failed')
    fake.metadata.a5 = 500
    const { doc } = await build(cfg, { previous: docOf(['a', ids('a', 4)]) })
    assert.deepEqual(shown(doc, 'a'), ids('a', 4))
  })

  it('refuses when archive.org is down', async () => {
    const { fake, cfg, build } = setup(channelDef('a'), channelDef('b'))
    fake.search = { a: 503, b: new TypeError('fetch failed') }
    assert.match((await build(cfg, { previous: docOf(['a', ['x']], ['b', ['y']]) })).refused ?? '', /1 of 2/)
    fake.search = { a: ids('a', 4), b: ids('b', 4) }
    for (const id of [...ids('a', 4), ...ids('b', 4)]) fake.metadata[id] = 500
    assert.match((await build(cfg)).refused ?? '', /1 of 2/)
  })

  it('stops asking once it is clear archive.org is down', async () => {
    const names = ids('c', 9)
    const { fake, cfg, build } = setup(...names.map((id) => channelDef(id)))
    for (const c of names) {
      fake.search[c] = ids(`${c}-`, 60)
      for (const id of fake.search[c]) fake.metadata[id] = 500
    }
    assert.match((await build(cfg)).refused ?? '', /4 of 9 channels, so the rest were not tried/)
    // Four channels, twelve lookups each, three tries a lookup, and four searches.
    assert.equal(fake.calls.length, 4 * 12 * 3 + 4)
  })

  it('does not put newly excluded items back when it keeps a channel', async () => {
    const { fake, build } = setup()
    fake.search.a = 503
    const cfg = { ...configOf(channelDef('a', { exclude: ['x2'] })), exclude: ['x3'] }
    const { doc } = await build(cfg, { previous: docOf(['a', ids('x', 4)]) })
    assert.deepEqual(shown(doc, 'a'), ['x1', 'x4'])
  })

  it('rebuilds only what was asked for, in config order, and rejects unknown ids', async () => {
    const { fake, cfg, build } = setup(channelDef('a'), channelDef('b'), channelDef('c'))
    fake.search.b = ['a1', ...ids('b', 3)]
    const previous = docOf(['c', ids('c', 2)], ['b', ['b9']], ['a', ids('a', 2)])
    const { doc } = await build(cfg, { previous, onlyChannels: ['b'] })
    assert.deepEqual(doc.channels.map((c) => c.id), ['a', 'b', 'c'])
    assert.deepEqual(doc.channels[0], previous.channels[2])
    // a1 is already on channel a.
    assert.deepEqual(shown(doc, 'b'), ids('b', 3))
    await assert.rejects(build(cfg, { onlyChannels: ['b', 'nope'] }), /Unknown channel: nope/)
  })

  it('keeps the epoch and whatever is on air', async () => {
    const { fake, cfg, build } = setup(channelDef('a'), channelDef('b'))
    fake.search = { a: ['new', ...ids('a', 5)], b: ids('b', 5) }
    const previous = docOf(['a', ids('a', 6)], ['b', ids('b', 5)])
    const before = nowPlaying(previous.channels[0], EPOCH, NOW)
    const { doc } = await build(cfg, { previous })
    assert.equal(doc.epoch, EPOCH)
    const after = nowPlaying(doc.channels[0], doc.epoch, NOW)
    assert.equal(after.item.id, before.item.id)
    assert.equal(after.offsetSec, before.offsetSec)
    // Nothing changed on b, so it needs no anchor of its own.
    assert.equal(doc.channels[1].epoch, undefined)
  })

  it('caches good answers for two weeks, and never failures or a tier', async () => {
    const { fake, build, advance } = setup()
    fake.search = { a: ['x', 'empty'] }
    fake.metadata = { x: film('x', {}), empty: {} }
    const lookups = (id: string) => fake.calls.filter((u) => u.endsWith(`/metadata/${id}`)).length
    const trusting = configOf(channelDef('a', { trustSource: true }))

    assert.deepEqual(shown((await build(trusting)).doc, 'a'), ['x'])
    await build(trusting)
    assert.equal(lookups('x'), 1)
    assert.equal(lookups('empty'), 2)
    // The same cached answer, on a channel that doesn't vouch for its source.
    assert.deepEqual((await build(configOf(channelDef('a')))).doc.channels, [])
    assert.equal(lookups('x'), 1)
    advance(15 * 24 * 3600 * 1000)
    await build(trusting)
    assert.equal(lookups('x'), 2)
  })
})
