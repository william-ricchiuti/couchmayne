import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { nowPlaying, type Channel, type ScheduleDoc } from '@couchmayne/schedule'
import { main } from './monitor.js'
import { downloadUrl } from './archive.js'
import { readSchedule, writeSchedule } from './output.js'
import { withBreaks } from './programme.js'
import type { ChannelDef } from './config.js'
import { channelDef, configOf, fakeArchive, film, ids, tempDir } from './fake-archive.js'

const NOW = 1_800_000_000
const EPOCH = 1_795_836_602

function setup(defs: ChannelDef[], lineup: Record<string, string[]>, exclude: string[] = []) {
  const dir = tempDir()
  const paths = { web: join(dir, 'web.json'), roku: join(dir, 'roku.json') }
  const channels = defs.map((def): Channel => ({
    id: def.id, name: def.name, number: def.number, tier: def.tier, sourceQuery: def.search?.query,
    items: withBreaks(
      lineup[def.id].map((id) => ({ kind: 'video', id, title: id, durationSec: 600, tier: def.tier, mp4Url: downloadUrl(id, `${id}.mp4`) })),
      def.breaks, def.tier, def.id,
    ),
  }))
  writeSchedule({ schema: 1, generatedAt: 'before', epoch: EPOCH, channels }, paths.web, paths)
  const fake = fakeArchive()
  const run = (...argv: string[]) =>
    main(argv, { cfg: { ...configOf(...defs), exclude }, paths, http: fake.http, now: () => NOW * 1000, log: () => {} })
  const read = () => readSchedule(paths.web) as ScheduleDoc
  const line = (id: string) => read().channels.find((c) => c.id === id)?.items.map((i) => i.id)
  return { fake, paths, run, read, line }
}

describe('monitor', () => {
  it('reports without touching anything unless asked to fix', async () => {
    const { fake, run, read } = setup([channelDef('a')], { a: ids('a', 10) })
    assert.equal(await run(), 0)
    fake.files.a3 = 404
    assert.equal(await run(), 1)
    assert.equal(read().generatedAt, 'before')
  })

  it('replaces a dead programme with one that is allowed, playable and not on air elsewhere', async () => {
    const { fake, paths, run, read, line } = setup(
      [channelDef('a', { exclude: ['banned'] }), channelDef('b')],
      { a: ids('a', 10), b: ids('b', 10) },
      ['banned-everywhere'],
    )
    fake.files = { a3: 404, 'also-dead': 404 }
    fake.search.a = ['a3', 'b2', 'banned', 'banned-everywhere', 'broken', 'grey', 'dark', 'also-dead', 'good']
    fake.metadata = { broken: 500, grey: film('grey', {}), dark: { is_dark: true } }
    const before = nowPlaying(read().channels[0], EPOCH, NOW)
    assert.equal(await run('--fix'), 0)
    assert.deepEqual(line('a'), ['a1', 'a2', 'good', ...ids('a', 10).slice(3)])
    assert.equal(readFileSync(paths.web, 'utf8'), readFileSync(paths.roku, 'utf8'))
    const after = nowPlaying(read().channels[0], read().epoch, NOW)
    assert.deepEqual([after.item.id, after.offsetSec], [before.item.id, before.offsetSec])
  })

  it('never uses one replacement twice', async () => {
    const { fake, run, line } = setup(
      [channelDef('a', { search: { query: 'q' } }), channelDef('b', { search: { query: 'q' } })],
      { a: ids('a', 10), b: ids('b', 10) },
    )
    fake.files = { a1: 404, a2: 410, b1: 404 }
    fake.search.q = ['r1', 'r2']
    assert.equal(await run('--fix'), 1)
    assert.deepEqual(line('a')?.slice(0, 2), ['r1', 'r2'])
    assert.equal(line('b')?.[0], 'b1')
  })

  it('takes dead programmes out of a hand-picked channel, tidying its breaks and holding its place', async () => {
    const { fake, run, read, line } = setup(
      [channelDef('a', { search: undefined, breaks: { every: 2 } })],
      { a: ids('a', 11) },
    )
    fake.files = { a2: 404, a11: 404 }
    const before = nowPlaying(read().channels[0], EPOCH, NOW)
    assert.equal(await run('--fix'), 0)
    assert.deepEqual(line('a'), ['a1', 'a3', 'a-break-2', 'a4', 'a5', 'a-break-4', 'a6', 'a7', 'a-break-6', 'a8', 'a9', 'a-break-8', 'a10'])
    const after = nowPlaying(read().channels[0], EPOCH, NOW)
    assert.deepEqual([after.item.id, after.offsetSec], [before.item.id, before.offsetSec])
  })

  it('leaves one programme on a hand-picked channel even if all are dead', async () => {
    const { fake, run, line } = setup([channelDef('a', { search: undefined }), channelDef('b')], { a: ['a1', 'a2'], b: ids('b', 10) })
    fake.files = { a1: 404, a2: 404 }
    assert.equal(await run('--fix'), 1)
    assert.deepEqual(line('a'), ['a1'])
  })

  it('believes a refusal only when the item itself has been withdrawn', async () => {
    const { fake, run } = setup([channelDef('a')], { a: ids('a', 10) })
    fake.files = { a1: 403 }
    assert.equal(await run(), 0)
    fake.metadata.a1 = { is_dark: true }
    assert.equal(await run(), 1)
  })

  it('stops when too much looks dead or goes unanswered', async () => {
    const { fake, run, read } = setup([channelDef('a')], { a: ids('a', 12) })
    fake.search.a = ids('new', 12)
    for (const id of ids('a', 6)) fake.files[id] = 404
    assert.equal(await run('--fix'), 2)
    for (const id of ids('a', 6)) fake.files[id] = 503
    assert.equal(await run('--fix'), 2)
    assert.equal(read().generatedAt, 'before')
  })

  it('stops asking once too much has gone unanswered', async () => {
    const { fake, run } = setup([channelDef('a')], { a: ids('a', 200) })
    for (const id of ids('a', 200)) fake.files[id] = 503
    assert.equal(await run(), 2)
    // Twelve unanswered in a row settles it; a few more were already under way.
    assert.ok(fake.calls.length <= 19 * 3, String(fake.calls.length))
  })

  it('fails on a missing file or a bad option', async () => {
    const { run } = setup([channelDef('a')], { a: ['a1'] })
    await assert.rejects(run('--in', '/nowhere/channels.json'), /No schedule/)
    await assert.rejects(run('--concurrency', 'lots'), /whole number/)
  })
})
