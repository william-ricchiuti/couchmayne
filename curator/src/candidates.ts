import { config } from './config.js'

const ADVANCED_SEARCH = 'https://archive.org/advancedsearch.php'

interface CandidateDoc {
  identifier?: string
  title?: string
  year?: string
  downloads?: number
  mediatype?: string
}

async function listCandidates(channelId: string, limit: number, sort: string): Promise<void> {
  const def = config.channels.find((c) => c.id === channelId)
  if (!def) {
    console.error(`Unknown channel: "${channelId}".`)
    console.error(`Valid: ${config.channels.map((c) => c.id).join(', ')}`)
    process.exit(1)
  }

  const query = def.search?.query
  if (!query) {
    console.log(`"${def.name}" has no search query (it is include-only). Curate via \`include\`.\n`)
    return
  }

  const params = new URLSearchParams()
  params.set('q', query)
  params.set('output', 'json')
  params.set('rows', String(limit))
  if (sort) params.set('sort', sort)
  for (const f of ['identifier', 'title', 'year', 'downloads', 'mediatype']) {
    params.append('fl[]', f)
  }

  const url = `${ADVANCED_SEARCH}?${params.toString()}`
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new Error(`search failed: ${res.status}`)
  const data = (await res.json()) as { response?: { numFound?: number; docs?: CandidateDoc[] } }
  const docs = data.response?.docs ?? []

  console.log(`\n${def.name}  (${def.id})  ·  channel ${def.number}  ·  tier ${def.tier}`)
  console.log(`query: ${query}`)
  console.log(`sort: ${sort || 'relevance'}  ·  showing ${docs.length} of ${data.response?.numFound ?? '?'}\n`)

  docs.forEach((d, i) => {
    const title = d.title ?? '(untitled)'
    const year = d.year ?? '----'
    const dl = d.downloads != null ? d.downloads.toLocaleString() : '?'
    console.log(`${String(i + 1).padStart(3)}. ${title}  (${year})  · ${dl} dl  · ${d.identifier}`)
  })

  console.log(`\nReply with picks, e.g.:  keep 1,3,5 in order · ban 2,4 · break every 4 · maxItems 20`)
}

function main(): void {
  const argv = process.argv.slice(2)
  const channelId = argv[0]
  if (!channelId || channelId === '--help' || channelId === '-h') {
    console.log(`Usage: tsx src/candidates.ts <channel-id> [--limit N] [--sort "downloads desc"]
Channels: ${config.channels.map((c) => c.id).join(', ')}`)
    process.exit(0)
  }

  let limit = 60
  let sort = 'downloads desc'
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--limit') limit = Number.parseInt(argv[++i], 10) || 60
    else if (argv[i] === '--sort') sort = argv[++i]
  }

  listCandidates(channelId, limit, sort).catch((err) => {
    console.error(err)
    process.exit(1)
  })
}

main()
