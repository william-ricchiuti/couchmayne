import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Channel, ScheduleDoc, ScheduleItem } from '@couchmayne/schedule'
import { isScheduleDoc } from '@couchmayne/schedule'
import { resolveItem, searchIdentifiers } from './archive.js'
import { config } from './config.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, '../..')

type ProbeResult = 'alive' | 'dead' | 'unknown'

interface DeadEntry {
  channelId: string
  channelName: string
  itemIndex: number
  item: ScheduleItem
}

async function probe(url: string): Promise<ProbeResult> {
  try {
    const res = await fetch(url, {
      headers: { Range: 'bytes=0-0' },
      signal: AbortSignal.timeout(15_000),
    })
    if (res.status === 200 || res.status === 206) return 'alive'
    if (res.status === 404 || res.status === 403 || res.status === 410) return 'dead'
    return 'unknown'
  } catch {
    return 'unknown'
  }
}

async function mapPool<T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let cursor = 0
  async function worker() {
    while (cursor < items.length) {
      const i = cursor++
      results[i] = await fn(items[i])
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, worker)
  await Promise.all(workers)
  return results
}

async function replacementFor(channel: Channel): Promise<ScheduleItem | undefined> {
  if (!channel.sourceQuery) {
    console.log(`  ! ${channel.name}: no sourceQuery recorded; cannot auto-replace`)
    return undefined
  }
  const existing = new Set(channel.items.map((i) => i.id))
  try {
    const found = await searchIdentifiers(channel.sourceQuery, {
      rows: 100,
      sort: channel.sourceSort,
    })
    for (const { identifier } of found) {
      if (existing.has(identifier)) continue
      const r = await resolveItem(identifier, channel.tier)
      if (!r.mp4Url) continue
      if (r.durationSec < config.minDurationSec || r.durationSec > config.maxDurationSec) continue
      return {
        kind: 'video',
        id: r.identifier,
        title: r.title,
        durationSec: r.durationSec,
        mp4Url: r.mp4Url,
        hlsUrl: r.hlsUrl,
        posterUrl: r.posterUrl,
        description: r.description,
        tier: r.tier,
      }
    }
  } catch (err) {
    console.log(`  ! ${channel.name}: search failed: ${(err as Error).message}`)
  }
  return undefined
}

function parseArgs(argv: string[]): {
  input: string
  fix: boolean
  concurrency: number
} {
  const args = {
    input: join(repoRoot, 'web/public/data/channels.json'),
    fix: false,
    concurrency: 8,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--in' || a === '-i') args.input = argv[++i]
    else if (a === '--fix') args.fix = true
    else if (a === '--concurrency') args.concurrency = Number.parseInt(argv[++i], 10) || 8
    else if (a === '--help' || a === '-h') {
      console.log(`Usage: tsx src/monitor.ts [options]
  -i, --in <path>      channels.json to check (default: web/public/data/channels.json)
  --fix                replace dead items by re-searching their sourceQuery
  --concurrency <n>    parallel probes (default: 8)
`)
      process.exit(0)
    }
  }
  return args
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  if (!existsSync(args.input)) {
    console.error(`No schedule at ${args.input}; run \`npm run curate\` first.`)
    process.exit(1)
  }

  const doc = JSON.parse(readFileSync(args.input, 'utf8')) as unknown
  if (!isScheduleDoc(doc)) {
    console.error('Invalid schedule document.')
    process.exit(1)
  }

  // Flatten every item for probing.
  const probes: Array<{ channel: Channel; item: ScheduleItem; index: number; url: string }> = []
  for (const channel of doc.channels) {
    channel.items.forEach((item, index) => {
      const url = item.mp4Url ?? item.hlsUrl
      if (url) probes.push({ channel, item, index, url })
    })
  }

  console.log(`Probing ${probes.length} programs (concurrency ${args.concurrency})...`)
  const results = await mapPool(probes, args.concurrency, (p) => probe(p.url))

  let alive = 0
  let unknown = 0
  const dead: DeadEntry[] = []
  results.forEach((status, i) => {
    const p = probes[i]
    if (status === 'alive') alive++
    else if (status === 'unknown') {
      unknown++
      console.log(`  ? ${p.channel.name}: ${p.item.title} (${status})`)
    } else {
      dead.push({ channelId: p.channel.id, channelName: p.channel.name, itemIndex: p.index, item: p.item })
      console.log(`  x ${p.channel.name}: ${p.item.title}`)
    }
  })

  console.log(`\n${alive} alive, ${unknown} unknown, ${dead.length} dead`)

  if (!args.fix || dead.length === 0) {
    if (dead.length > 0) console.log('Re-run with --fix to attempt automatic replacement.')
    return
  }

  console.log('\nAttempting replacement...')
  const byChannel = new Map<string, Channel>()
  for (const c of doc.channels) byChannel.set(c.id, c)

  let replaced = 0
  for (const d of dead) {
    const channel = byChannel.get(d.channelId)
    if (!channel) continue
    const replacement = await replacementFor(channel)
    if (replacement) {
      channel.items[d.itemIndex] = replacement
      replaced++
      console.log(`  ~ ${d.channelName}: ${d.item.title} -> ${replacement.title} (${replacement.durationSec}s)`)
    }
  }

  doc.generatedAt = new Date().toISOString()
  const outJson = JSON.stringify(doc, null, 2) + '\n'
  writeFileSync(args.input, outJson)

  // Keep the Roku bundled copy in sync.
  const rokuOut = join(repoRoot, 'roku/data/channels.json')
  if (existsSync(rokuOut)) {
    mkdirSync(dirname(rokuOut), { recursive: true })
    writeFileSync(rokuOut, outJson)
  }

  console.log(`\nReplaced ${replaced}/${dead.length} dead items; wrote ${args.input}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
