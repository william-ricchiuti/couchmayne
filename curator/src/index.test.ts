import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ScheduleDoc } from '@couchmayne/schedule'
import { main, parseArgs } from './index.js'
import { readSchedule, serializeSchedule, writeSchedule } from './output.js'
import { channelDef, configOf, fakeArchive, ids, tempDir } from './fake-archive.js'

function setup() {
  const dir = tempDir()
  const paths = { web: join(dir, 'web.json'), roku: join(dir, 'roku.json') }
  const fake = fakeArchive()
  fake.search = { a: ids('a', 3), b: ids('b', 3) }
  const lines: string[] = []
  const cfg = configOf(channelDef('a'), channelDef('b', { number: 2 }))
  const run = (...argv: string[]) =>
    main(argv, { cfg, paths, http: fake.http, cacheDir: join(dir, 'cache'), log: (m) => lines.push(m) })
  return { dir, paths, fake, lines, run, read: (p: string) => readSchedule(p) as ScheduleDoc }
}

describe('parseArgs', () => {
  it('rejects a bad epoch, a missing value and an unknown option', () => {
    for (const bad of ['soon', '', '-5', '1.5', '1700000000000']) {
      assert.throws(() => parseArgs(['--epoch', bad]), /--epoch/, bad)
    }
    assert.throws(() => parseArgs(['--only']), /needs a value/)
    assert.throws(() => parseArgs(['--only', ',']), /at least one/)
    assert.throws(() => parseArgs(['--onyl', 'a']), /Unknown option/)
    assert.throws(() => parseArgs(['--only', 'a', '--epoch', '1700000000']), /cannot be combined/)
    assert.throws(() => parseArgs(['--allow-shrink']), /needs --only/)
    assert.equal(parseArgs(['--epoch', '1700000000']).epoch, 1700000000)
  })
})

describe('run as a command', () => {
  it('works through a symlinked checkout', () => {
    const link = join(tempDir(), 'src')
    symlinkSync(import.meta.dirname, link)
    for (const script of ['index.ts', 'monitor.ts', 'candidates.ts']) {
      const { status, stderr } = spawnSync(process.execPath, ['--import', 'tsx', join(link, script), '--nope'], { encoding: 'utf8' })
      assert.match(stderr, /^Unknown option:? '?--nope/, script)
      assert.notEqual(status, 0)
    }
  })
})

describe('curate', () => {
  it('takes a relative --out from where npm was called', async (t) => {
    const { dir, run, read } = setup()
    const before = process.env.INIT_CWD
    t.after(() => (before === undefined ? delete process.env.INIT_CWD : (process.env.INIT_CWD = before)))
    process.env.INIT_CWD = dir
    await run('--out', 'here.json')
    assert.equal(read(join(dir, 'here.json')).channels.length, 2)
  })

  it('writes the same file for the web and the Roku', async () => {
    const { paths, run } = setup()
    assert.equal(await run(), 0)
    assert.equal(readFileSync(paths.web, 'utf8'), readFileSync(paths.roku, 'utf8'))
  })

  it('--only merges into the network instead of replacing it', async () => {
    const { paths, fake, run, read } = setup()
    await run()
    const { epoch } = read(paths.web)
    fake.search.b = [...ids('b', 3), 'b-new']
    assert.equal(await run('--only', 'b'), 0)
    const doc = read(paths.web)
    assert.deepEqual(doc.channels.map((c) => [c.id, c.items.length]), [['a', 3], ['b', 4]])
    assert.equal(doc.epoch, epoch)
  })

  it('--out elsewhere leaves both shipped copies alone', async () => {
    const { dir, paths, fake, run, read } = setup()
    await run()
    const before = readFileSync(paths.web, 'utf8')
    fake.search.a = ids('a', 2)
    const out = join(dir, 'try/out.json')
    await run('--out', out, '--only', 'a')
    assert.deepEqual(read(out).channels.map((c) => [c.id, c.items.length]), [['a', 2], ['b', 3]])
    assert.equal(readFileSync(paths.web, 'utf8'), before)
    assert.equal(readFileSync(paths.roku, 'utf8'), before)
  })

  it('writes nothing and fails when archive.org is down', async () => {
    const { paths, fake, run } = setup()
    await run()
    const before = readFileSync(paths.web, 'utf8')
    fake.search = { a: 503, b: 503 }
    assert.equal(await run(), 1)
    assert.equal(readFileSync(paths.web, 'utf8'), before)
  })

  it('says so in its exit code when a channel had to be kept', async () => {
    const { fake, lines, run } = setup()
    await run()
    fake.search.a = ['a1']
    assert.equal(await run(), 2)
    assert.ok(lines.some((l) => /a: found 1 programs, had 3/.test(l)))
  })

  it('says how to take a shorter line-up, and does so when told', async () => {
    const { paths, fake, lines, run, read } = setup()
    await run()
    fake.search = { a: ['a1'], b: [] }
    assert.equal(await run(), 2)
    // Not b: nothing was found for it, so there is nothing to take.
    const command = lines.at(-1)?.trim()
    assert.equal(command, 'npm run curate -- --allow-shrink --only a')
    assert.equal(await run('--allow-shrink', '--only', 'a,b'), 2)
    assert.deepEqual(read(paths.web).channels.map((c) => c.items.length), [1, 3])
    assert.equal(await run('--only', 'a'), 0)
  })

  it('stops rather than overwrite a file it cannot read', async () => {
    const { paths, run } = setup()
    writeFileSync(paths.web, '{"schema":1')
    await assert.rejects(run(), /not a valid schedule/)
    assert.equal(readFileSync(paths.web, 'utf8'), '{"schema":1')
  })
})

describe('the file format', () => {
  const doc: ScheduleDoc = {
    schema: 1, generatedAt: 'x', epoch: 5,
    channels: [
      { id: 'a', name: 'A', number: 1, tier: 'clean', epoch: 9, items: ids('a', 3).map((id) => ({ kind: 'video', id, title: 'new\nline', durationSec: 60, tier: 'clean', tags: ['x'] })) },
      { id: 'b', name: 'B', number: 2, tier: 'grey', items: [] },
    ],
  }

  it('reads back as the same document, one programme per line', () => {
    const text = serializeSchedule(doc)
    assert.deepEqual(JSON.parse(text), doc)
    assert.equal(text.split('\n').filter((l) => l.startsWith('{"kind"')).length, 3)
  })

  it('drops fields no client reads', () => {
    const extra = structuredClone(doc)
    Object.assign(extra.channels[0].items[0], { description: 'long', date: '1950' })
    assert.equal(serializeSchedule(extra), serializeSchedule(doc))
  })

  it('changes neither copy when one of the two cannot be written', () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'file'), '')
    const paths = { web: join(dir, 'web.json'), roku: join(dir, 'file/roku.json') }
    assert.throws(() => writeSchedule(doc, paths.web, paths))
    assert.deepEqual(readdirSync(dir), ['file'])
  })

  it('leaves no temporary file behind and refuses an invalid schedule', () => {
    const dir = tempDir()
    const out = join(dir, 'x.json')
    writeSchedule(doc, out)
    assert.deepEqual(readdirSync(dir), ['x.json'])
    const bad = structuredClone(doc)
    bad.channels[0].items[0].durationSec = 0
    assert.throws(() => writeSchedule(bad, join(dir, 'y.json')), /invalid/)
    assert.equal(existsSync(join(dir, 'y.json')), false)
  })
})
