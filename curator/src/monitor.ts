import { reanchor, type Channel, type ScheduleDoc, type ScheduleItem } from '@couchmayne/schedule'
import { resolveItem, searchIdentifiers } from './archive.js'
import { config, type ChannelDef, type CuratorConfig } from './config.js'
import { isEntryPoint } from './entry.js'
import { defaultHttp, discard, fetchWithRetry, looksDown, type Http } from './http.js'
import { ROKU_DATA, WEB_DATA, fromCaller, readSchedule, writeSchedule } from './output.js'
import { bannedFor, judge, programmesOf, withBreaks } from './programme.js'

const HELP = `Usage: npm run monitor -- [options]
Lists the dead programs (x) and the ones that didn't answer (?).

  -i, --in <path>      channels.json to check (default: web/public/data/channels.json,
                       which also updates the Roku copy when fixing)
  --fix                replace dead programs from the channel's search; on
                       hand-picked channels, take them out
  --concurrency <n>    parallel probes (default: 8)

Exit codes: 0 no dead programs (or all fixed); 1 dead programs left;
2 couldn't check: bad input, or archive.org isn't answering normally.
`

// This many dead at once is far likelier to be archive.org having a bad day
// (or blocking us) than real, and "fixing" it would gut the line-up.
const SUSPICIOUS_SHARE = 0.2
const SUSPICIOUS_MIN = 5
/** With more than this share unanswered, the check says nothing useful. */
const UNKNOWN_SHARE = 0.25
/** Failed lookups in a row before giving up on finding a replacement. */
const MAX_FAILED_CANDIDATES = 5

export type ProbeResult = 'alive' | 'dead' | 'unknown'

/** Ask for the first byte of a file. */
async function probeUrl(url: string, http: Http): Promise<ProbeResult | 'refused'> {
  try {
    const res = await fetchWithRetry(url, { headers: { Range: 'bytes=0-0' } }, http)
    await discard(res)
    if (res.status === 200 || res.status === 206) return 'alive'
    if (res.status === 404 || res.status === 410) return 'dead'
    return res.status === 401 || res.status === 403 ? 'refused' : 'unknown'
  } catch {
    return 'unknown'
  }
}

/**
 * Is an item playable? A refusal alone may be aimed at us rather than the
 * item, so it only counts once the item's own record says it was withdrawn.
 */
async function probe(item: ScheduleItem, http: Http): Promise<ProbeResult> {
  const result = await probeUrl((item.mp4Url ?? item.hlsUrl) as string, http)
  if (result !== 'refused') return result
  try {
    const record = await resolveItem(item.id, http)
    return record.unavailable || !record.mp4Url ? 'dead' : 'unknown'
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
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker))
  return results
}

interface FixContext {
  cfg: CuratorConfig
  http: Http
  log: (m: string) => void
  /** Everything on air anywhere, dead or alive, and every replacement already used. */
  spent: Set<string>
}

/** Replacements for one channel, one at a time; undefined when there are no more. */
async function* replacements(ctx: FixContext, channel: Channel, def: ChannelDef | undefined): AsyncGenerator<ScheduleItem> {
  const { cfg, http, log, spent } = ctx
  let found: string[]
  try {
    found = await searchIdentifiers(channel.sourceQuery as string, { rows: 100, sort: channel.sourceSort }, http)
  } catch (err) {
    log(`  ! ${channel.name}: ${(err as Error).message}`)
    return
  }
  const banned = bannedFor(cfg, def)
  let failed = 0
  for (const id of found) {
    if (spent.has(id) || banned.has(id)) continue
    try {
      const verdict = judge(await resolveItem(id, http), def ?? channel, cfg)
      if (!('item' in verdict)) continue
      if ((await probe(verdict.item, http)) !== 'alive') continue
      failed = 0
      spent.add(id)
      yield verdict.item
    } catch (err) {
      log(`  ! ${id}: ${(err as Error).message}`)
      if (++failed >= MAX_FAILED_CANDIDATES) return
    }
  }
}

/** Replace or remove a channel's dead programmes. Returns its new line-up and how many are still dead. */
async function repair(
  ctx: FixContext,
  channel: Channel,
  dead: ReadonlySet<string>,
): Promise<{ channel: Channel; left: number }> {
  const def = ctx.cfg.channels.find((c) => c.id === channel.id)
  let programmes = programmesOf(channel)
  let left = 0

  if (channel.sourceQuery) {
    const supply = replacements(ctx, channel, def)
    const next: ScheduleItem[] = []
    for (const item of programmes) {
      const replacement = dead.has(item.id) ? (await supply.next()).value : undefined
      next.push((replacement as ScheduleItem | undefined) ?? item)
      if (replacement) ctx.log(`  ~ ${channel.name}: ${item.title} -> ${(replacement as ScheduleItem).title}`)
      else if (dead.has(item.id)) {
        left++
        ctx.log(`  ! ${channel.name}: no replacement for ${item.title} (${item.id})`)
      }
    }
    programmes = next
  } else {
    // Hand-picked: nothing to search for, so take them out. Never to nothing.
    const alive = programmes.filter((i) => !dead.has(i.id))
    if (alive.length === 0) left = 1
    programmes = alive.length > 0 ? alive : programmes.slice(0, 1)
    ctx.log(`  - ${channel.name}: took out ${programmesOf(channel).length - programmes.length}`)
  }
  return { channel: { ...channel, items: withBreaks(programmes, def?.breaks, channel.tier, channel.id) }, left }
}

export function parseArgs(argv: string[]): { input: string; fix: boolean; concurrency: number; help: boolean } {
  const args = { input: WEB_DATA, fix: false, concurrency: 8, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--in' || a === '-i') {
      args.input = argv[++i]
      if (!args.input) throw new Error(`${a} needs a path`)
    } else if (a === '--fix') args.fix = true
    else if (a === '--concurrency') {
      args.concurrency = Number(argv[++i])
      if (!Number.isInteger(args.concurrency) || args.concurrency < 1) {
        throw new Error('--concurrency needs a whole number above 0')
      }
    } else if (a === '--help' || a === '-h') args.help = true
    else throw new Error(`Unknown option: ${a}`)
  }
  return args
}

export interface MonitorDeps {
  cfg?: CuratorConfig
  http?: Http
  now?: () => number
  paths?: { web: string; roku: string }
  log?: (message: string) => void
}

/** Run the monitor; returns the process exit code (see HELP). */
export async function main(argv: string[], deps: MonitorDeps = {}): Promise<number> {
  const {
    cfg = config,
    http = defaultHttp,
    now = Date.now,
    paths = { web: WEB_DATA, roku: ROKU_DATA },
    log = console.log,
  } = deps
  const args = parseArgs(argv)
  if (args.help) {
    log(HELP)
    return 0
  }
  const input = args.input === WEB_DATA ? paths.web : fromCaller(args.input)
  const doc = readSchedule(input)
  if (!doc) throw new Error(`No schedule at ${input}; run \`npm run curate\` first.`)

  const probes = doc.channels.flatMap((channel) =>
    programmesOf(channel).filter((item) => item.mp4Url ?? item.hlsUrl).map((item) => ({ channel, item })),
  )
  log(`Probing ${probes.length} programs (concurrency ${args.concurrency})...`)
  const dead = new Set<string>()
  let unknown = 0
  let asked = 0
  const tooManyUnknown = () => unknown > probes.length * UNKNOWN_SHARE || looksDown(unknown, asked)
  const results = await mapPool(probes, args.concurrency, async ({ channel, item }) => {
    // Already hopeless: retrying every one of the rest could take hours.
    if (tooManyUnknown()) return undefined
    const result = await probe(item, http)
    asked++
    if (result === 'dead') dead.add(item.id)
    if (result === 'unknown') unknown++
    if (result !== 'alive') log(`  ${result === 'dead' ? 'x' : '?'} ${channel.name}: ${item.title} (${item.id})`)
    if (asked % 100 === 0) log(`  ${asked} of ${probes.length}`)
    return result
  })

  const skipped = results.filter((r) => r === undefined).length
  const alive = results.filter((r) => r === 'alive').length
  log(`\n${alive} alive, ${unknown} unknown, ${dead.size} dead${skipped > 0 ? `, ${skipped} not tried` : ''}`)

  if (dead.size >= SUSPICIOUS_MIN && dead.size > probes.length * SUSPICIOUS_SHARE) {
    log('That many at once points to archive.org, not to the programs. Nothing changed; try again later.')
    return 2
  }
  if (tooManyUnknown()) {
    log('Too many went unanswered to tell. Nothing changed; try again later.')
    return 2
  }
  if (dead.size === 0) return 0
  if (!args.fix) {
    log('Re-run with --fix to replace them, or take them out of hand-picked channels.')
    return 1
  }

  log('\nFixing...')
  const ctx: FixContext = { cfg, http, log, spent: new Set(probes.map((p) => p.item.id)) }
  const nowSec = Math.floor(now() / 1000)
  let left = 0
  const channels: Channel[] = []
  for (const channel of doc.channels) {
    if (!programmesOf(channel).some((i) => dead.has(i.id))) {
      channels.push(channel)
      continue
    }
    const fixed = await repair(ctx, channel, dead)
    left += fixed.left
    const epoch = reanchor(channel, fixed.channel.items, doc.epoch, nowSec)
    const { epoch: _, items, ...rest } = fixed.channel
    channels.push(epoch === doc.epoch ? { ...rest, items } : { ...rest, epoch, items })
  }

  const next: ScheduleDoc = { ...doc, generatedAt: new Date(now()).toISOString(), channels }
  for (const path of writeSchedule(next, input, paths)) log(`Wrote ${path}`)
  log(`${dead.size - left} of ${dead.size} dead programs dealt with`)
  if (left > 0) {
    log('To take the rest off, add their ids to `exclude` in curator/src/config.ts and rebuild their channels.')
  }
  return left > 0 ? 1 : 0
}

if (isEntryPoint(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code
    },
    (err: Error) => {
      console.error(err.message)
      process.exitCode = 2
    },
  )
}
