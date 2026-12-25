import { parseArgs } from 'node:util'
import { search } from './archive.js'
import { config, type CuratorConfig } from './config.js'
import { isEntryPoint } from './entry.js'
import { defaultHttp, type Http } from './http.js'

const help = (cfg: CuratorConfig) => `Usage: npm run candidates -- <channel> [options]
Lists what a channel's search finds on archive.org, in the order \`curate\` goes through it.
  --limit <n>        how many to list (default: ${cfg.searchRows}, as many as \`curate\` looks at)
  --sort <order>     another order, such as "downloads desc" (default: the channel's own)

Channels: ${cfg.channels.map((c) => c.id).join(', ')}
`

export interface CandidatesDeps {
  cfg?: CuratorConfig
  http?: Http
  log?: (message: string) => void
}

export async function main(argv: string[], deps: CandidatesDeps = {}): Promise<void> {
  const { cfg = config, http = defaultHttp, log = console.log } = deps
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { limit: { type: 'string' }, sort: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
  })
  if (values.help) return log(help(cfg))
  if (positionals.length !== 1) throw new Error(`Name one channel.\n\n${help(cfg)}`)

  const def = cfg.channels.find((c) => c.id === positionals[0])
  if (!def) throw new Error(`Unknown channel: ${positionals[0]}\n\n${help(cfg)}`)
  const rows = Number(values.limit ?? cfg.searchRows)
  if (!Number.isInteger(rows) || rows < 1) throw new Error('--limit needs a whole number above 0')
  if (!def.search) return log(`${def.name} has no search: its programs are listed by hand under \`include\`.`)

  const sort = values.sort ?? def.search.sort
  const { hits, total } = await search(def.search.query, { rows, sort, fields: ['title', 'year', 'downloads'] }, http)

  log(`\n${def.name} (${def.id}), channel ${def.number}, ${def.tier}`)
  log(`search: ${def.search.query}`)
  log(`order: ${sort ?? 'relevance'}; showing ${hits.length} of ${total ?? '?'}\n`)
  hits.forEach(({ identifier, title, year, downloads }, i) => {
    log(`${String(i + 1).padStart(3)}. ${title ?? '(untitled)'} (${year ?? 'no year'}), ${downloads?.toLocaleString('en') ?? '?'} downloads: ${identifier}`)
  })
  log('\nTo pin or bar one, add its id to `include` or `exclude` in curator/src/config.ts and rebuild the channel.')
}

if (isEntryPoint(import.meta.url)) {
  main(process.argv.slice(2)).catch((err: Error) => {
    console.error(err.message)
    process.exitCode = 1
  })
}
