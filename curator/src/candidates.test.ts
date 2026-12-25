import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { main } from './candidates.js'
import { channelDef, configOf, fakeArchive, ids } from './fake-archive.js'

function setup() {
  const fake = fakeArchive()
  fake.search.a = ids('film', 3)
  const cfg = configOf(channelDef('a', { search: { query: 'a', sort: 'date asc' } }), channelDef('picked', { search: undefined }))
  const lines: string[] = []
  const run = (...argv: string[]) => main(argv, { cfg, http: fake.http, log: (m) => lines.push(m) })
  return { fake, lines, run }
}

describe('candidates', () => {
  it('lists what curate would go through, in the same order', async () => {
    const { fake, lines, run } = setup()
    await run('a')
    const asked = new URL(fake.calls[0]).searchParams
    assert.deepEqual([asked.get('rows'), asked.get('sort')], ['60', 'date asc'])
    assert.ok(lines.some((l) => /2\. .*film2$/.test(l)))
    await run('a', '--limit', '5', '--sort', 'downloads desc')
    const other = new URL(fake.calls[1]).searchParams
    assert.deepEqual([other.get('rows'), other.get('sort')], ['5', 'downloads desc'])
  })

  it('searches for nothing on a hand-picked channel, or when asked wrongly', async () => {
    const { fake, run } = setup()
    await run('picked')
    await assert.rejects(run(), /Name one channel/)
    await assert.rejects(run('nope'), /Unknown channel: nope/)
    await assert.rejects(run('a', '--limt', '5'), /--limt/)
    await assert.rejects(run('a', '--limit', 'lots'), /whole number/)
    assert.deepEqual(fake.calls, [])
  })

  it('says plainly when archive.org cannot be reached', async () => {
    const { fake, run } = setup()
    fake.search.a = new TypeError('fetch failed')
    await assert.rejects(run('a'), { message: 'no answer from archive.org (fetch failed)' })
  })
})
