import { isSaneEpoch } from '@couchmayne/schedule'
import { config, type CuratorConfig } from './config.js'
import { buildSchedule, type BuildOptions, type BuildResult } from './build.js'
import { isEntryPoint } from './entry.js'
import { CACHE_DIR, ROKU_DATA, WEB_DATA, fromCaller, readSchedule, writeSchedule } from './output.js'
import { programmesOf } from './programme.js'

const HELP = `Usage: npm run curate -- [options]
  -o, --out <path>   output path (default: web/public/data/channels.json, which
                     also updates the Roku copy; any other path is written alone)
  --only <ids>       comma-separated channel ids to rebuild; the others stay as they are
  --allow-shrink     with --only: take the new line-up even if it is less than half
                     as long as the old one (never an empty one)
  --epoch <unix>     restart every channel from this time (unix seconds). Without it,
                     whatever is on air now stays on air
  --no-cache         ignore .cache and ask archive.org about every item again

Exit codes: 0 all channels rebuilt; 1 nothing written; 2 written, but some
channels kept their previous line-up (listed at the end).
`

export interface CliArgs {
  out: string
  useCache: boolean
  only: string[]
  allowShrink: boolean
  epoch?: number
  help: boolean
}

export function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { out: WEB_DATA, useCache: true, only: [], allowShrink: false, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const value = (): string => {
      const v = argv[++i]
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value`)
      return v
    }
    if (a === '--out' || a === '-o') args.out = value()
    else if (a === '--no-cache') args.useCache = false
    else if (a === '--only') {
      args.only = value().split(',').map((s) => s.trim()).filter(Boolean)
      if (args.only.length === 0) throw new Error('--only needs at least one channel id')
    } else if (a === '--allow-shrink') args.allowShrink = true
    else if (a === '--epoch') {
      const text = value()
      args.epoch = Number(text)
      if (!/^\d+$/.test(text) || !isSaneEpoch(args.epoch)) {
        throw new Error(`--epoch must be a time in whole unix seconds, not "${text}"`)
      }
    } else if (a === '--help' || a === '-h') args.help = true
    else throw new Error(`Unknown option: ${a}`)
  }
  if (args.epoch !== undefined && args.only.length > 0) {
    throw new Error('--epoch restarts every channel, so it cannot be combined with --only')
  }
  if (args.allowShrink && args.only.length === 0) {
    throw new Error('--allow-shrink needs --only, to say which channels may shrink')
  }
  return args
}

/** What to do about the channels that weren't rebuilt. */
function advice(kept: BuildResult['kept']): string[] {
  const some = kept.filter((k) => k.found).map((k) => k.id)
  const lines: string[] = []
  if (kept.some((k) => k.found === undefined)) {
    lines.push('Where lookups or searches failed: archive.org had trouble, so run this again later.')
  }
  if (kept.some((k) => k.found !== undefined)) {
    lines.push(
      'Where too little was found, the next run will end the same way. In curator/src/config.ts,',
      'add programs you have checked to `include`, or set `trustSource` if you can vouch for everything the search finds.',
    )
  }
  if (some.length > 0) {
    lines.push('Or take the shorter line-up:', `  npm run curate -- --allow-shrink --only ${some.join(',')}`)
  }
  return lines
}

export interface CliDeps extends Partial<Pick<BuildOptions, 'http' | 'now' | 'cacheDir'>> {
  cfg?: CuratorConfig
  paths?: { web: string; roku: string }
  log?: (message: string) => void
}

/** Run the curator; returns the process exit code. */
export async function main(argv: string[], deps: CliDeps = {}): Promise<number> {
  const { cfg = config, paths = { web: WEB_DATA, roku: ROKU_DATA }, log = console.log } = deps
  const args = parseArgs(argv)
  if (args.help) {
    log(HELP)
    return 0
  }
  const out = args.out === WEB_DATA ? paths.web : fromCaller(args.out)

  const { doc, kept, refused } = await buildSchedule(cfg, {
    cacheDir: deps.cacheDir ?? CACHE_DIR,
    useCache: args.useCache,
    onlyChannels: args.only,
    allowShrink: args.allowShrink,
    epoch: args.epoch,
    // A first build elsewhere still follows on from what is on air.
    previous: readSchedule(out) ?? readSchedule(paths.web),
    onProgress: log,
    http: deps.http,
    now: deps.now,
  })

  const report = () => {
    if (kept.length === 0) return
    log(`\nNot rebuilt:`)
    for (const { id, reason } of kept) log(`  ${id}: ${reason}`)
  }
  if (refused) {
    report()
    log(`\nNothing written: ${refused}.`)
    return 1
  }

  log('')
  for (const path of writeSchedule(doc, out, paths)) log(`Wrote ${path}`)
  const total = doc.channels.reduce((n, c) => n + programmesOf(c).length, 0)
  log(`${doc.channels.length} channels, ${total} programs, epoch ${doc.epoch} (${new Date(doc.epoch * 1000).toISOString()})`)
  report()
  for (const line of advice(kept)) log(line)
  return kept.length > 0 ? 2 : 0
}

if (isEntryPoint(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code
    },
    (err: Error) => {
      console.error(err.message)
      process.exitCode = 1
    },
  )
}
