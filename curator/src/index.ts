import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ScheduleDoc } from '@couchmayne/schedule'
import { isScheduleDoc } from '@couchmayne/schedule'
import { config } from './config.js'
import { buildSchedule } from './build.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, '../..')

interface CliArgs {
  out: string
  useCache: boolean
  only: string[]
  epoch?: number
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    out: join(repoRoot, 'web/public/data/channels.json'),
    useCache: true,
    only: [],
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--out' || a === '-o') args.out = argv[++i]
    else if (a === '--no-cache') args.useCache = false
    else if (a === '--only') args.only = (argv[++i] ?? '').split(',').filter(Boolean)
    else if (a === '--epoch') args.epoch = Number.parseInt(argv[++i], 10)
    else if (a === '--help' || a === '-h') {
      console.log(`Usage: tsx src/index.ts [options]
  -o, --out <path>   output path (default: web/public/data/channels.json)
  --only <ids>       comma-separated channel ids to build
  --epoch <unix>     fixed epoch; default reuses existing doc epoch else now
  --no-cache         ignore .cache and re-fetch metadata
`)
      process.exit(0)
    }
  }
  return args
}

function previousEpoch(outPath: string): number | undefined {
  if (!existsSync(outPath)) return undefined
  try {
    const doc = JSON.parse(readFileSync(outPath, 'utf8')) as unknown
    if (isScheduleDoc(doc)) return doc.epoch
  } catch {
    /* ignore */
  }
  return undefined
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  const epoch = args.epoch ?? previousEpoch(args.out)

  const doc: ScheduleDoc = await buildSchedule(config, {
    cacheDir: join(repoRoot, '.cache/curator'),
    useCache: args.useCache,
    onlyChannels: args.only,
    epoch,
    onProgress: (m) => console.log(m),
  })

  mkdirSync(dirname(args.out), { recursive: true })
  writeFileSync(args.out, JSON.stringify(doc, null, 2) + '\n')

  // Bundled copy for the Roku app (read via pkg:/data/channels.json).
  const rokuOut = join(repoRoot, 'roku/data/channels.json')
  mkdirSync(dirname(rokuOut), { recursive: true })
  writeFileSync(rokuOut, JSON.stringify(doc, null, 2) + '\n')

  const totalPrograms = doc.channels.reduce((n, c) => n + c.items.length, 0)
  console.log(`\nWrote ${args.out}`)
  console.log(`Wrote ${rokuOut}`)
  console.log(
    `${doc.channels.length} channels, ${totalPrograms} programs, epoch ${doc.epoch} (${new Date(doc.epoch * 1000).toISOString()})`,
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
