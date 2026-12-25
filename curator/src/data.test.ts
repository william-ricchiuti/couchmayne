// Checks the line-up that ships, not the code: no network, just the committed file.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isScheduleDoc, type ScheduleDoc } from '@couchmayne/schedule'
import { config } from './config.js'
import { ROKU_DATA, WEB_DATA, serializeSchedule } from './output.js'
import { bannedFor, programmesOf } from './programme.js'

const text = readFileSync(WEB_DATA, 'utf8')
const doc = JSON.parse(text) as ScheduleDoc
const everyProgramme = doc.channels.flatMap((channel) => programmesOf(channel).map((item) => ({ channel, item })))

const repeats = <T>(list: T[]) => list.filter((v, i) => list.indexOf(v) !== i)

describe('the shipped channels.json', () => {
  it('is a valid schedule, written by the curator, the same for web and Roku', () => {
    assert.ok(isScheduleDoc(doc))
    assert.equal(text, serializeSchedule(doc))
    assert.equal(readFileSync(ROKU_DATA, 'utf8'), text)
  })

  it('matches the config: same channels, in the same order', () => {
    const face = (c: { id: string; number: number; name: string; tier: string }) => [c.id, c.number, c.name, c.tier]
    assert.deepEqual(doc.channels.map(face), config.channels.map(face))
    assert.deepEqual(repeats(doc.channels.map((c) => c.number)), [])
    assert.deepEqual(repeats(doc.channels.map((c) => c.id)), [])
  })

  it('has only addresses that load: https, on archive.org, fully encoded', () => {
    for (const { item } of everyProgramme) {
      assert.ok(item.mp4Url, `${item.id} has nothing to play`)
      for (const address of [item.mp4Url, item.hlsUrl, item.posterUrl]) {
        if (!address) continue
        const url = new URL(address)
        assert.equal(url.origin, 'https://archive.org', address)
        assert.equal(url.hash + url.search, '', address)
        assert.equal(url.href, address, 'not encoded')
      }
      assert.ok(item.mp4Url.startsWith(`https://archive.org/download/${encodeURIComponent(item.id)}/`), item.id)
    }
  })

  it('airs nothing grey on a clean channel', () => {
    const grey = everyProgramme.filter(({ channel, item }) => channel.tier === 'clean' && item.tier === 'grey')
    assert.deepEqual(grey.map(({ item }) => item.id), [])
  })

  it('tags as grey what the config says is', () => {
    const wrong = everyProgramme.filter(({ item }) => config.grey?.includes(item.id) && item.tier !== 'grey')
    assert.deepEqual(wrong.map(({ item }) => item.id), [])
  })

  it('airs each programme on one channel only, and nothing excluded', () => {
    assert.deepEqual(repeats(everyProgramme.map(({ item }) => item.id)), [])
    for (const channel of doc.channels) {
      const banned = bannedFor(config, config.channels.find((c) => c.id === channel.id))
      assert.deepEqual(programmesOf(channel).filter((i) => banned.has(i.id)).map((i) => i.id), [], channel.id)
    }
  })

  it('gives every channel at least 8 programmes, with breaks only between them', () => {
    for (const { id, items } of doc.channels) {
      assert.ok(items.filter((i) => i.kind === 'video').length >= 8, id)
      const kinds = items.map((i) => i.kind)
      assert.ok(kinds[0] === 'video' && kinds.at(-1) === 'video', id)
      assert.ok(!kinds.some((k, i) => k === 'break' && kinds[i + 1] === 'break'), id)
    }
  })
})
