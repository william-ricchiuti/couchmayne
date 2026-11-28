import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Channel, ScheduleDoc, ScheduleItem, Tier } from '@retro-tv/schedule'
import type { ChannelDef, CuratorConfig } from './config.js'
import { resolveItem, searchIdentifiers, type ResolvedItem } from './archive.js'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Minimal JSON file cache so repeated runs don't hammer archive.org. */
class Cache {
  constructor(private dir: string) {}

  get<T>(key: string): T | undefined {
    const p = join(this.dir, `${key}.json`)
    if (!existsSync(p)) return undefined
    try {
      return JSON.parse(readFileSync(p, 'utf8')) as T
    } catch {
      return undefined
    }
  }

  set(key: string, value: unknown): void {
    const p = join(this.dir, `${key}.json`)
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, JSON.stringify(value))
  }
}

function toScheduleItem(r: ResolvedItem): ScheduleItem {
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
    year: r.year,
    decade: r.decade,
    tags: r.tags,
    date: r.date,
  }
}

export interface BuildOptions {
  cacheDir: string
  useCache: boolean
  /** Restrict to these channel ids (empty = all). */
  onlyChannels: string[]
  /** Optional fixed epoch; if omitted, reuse previous doc's epoch or now. */
  epoch?: number
  onProgress?: (message: string) => void
}

export async function buildSchedule(
  cfg: CuratorConfig,
  opts: BuildOptions,
): Promise<ScheduleDoc> {
  const cache = new Cache(opts.cacheDir)
  const log = opts.onProgress ?? (() => {})

  const channels: Channel[] = []

  for (const def of cfg.channels) {
    if (opts.onlyChannels.length > 0 && !opts.onlyChannels.includes(def.id)) continue
    log(`\n[${def.name}] searching...`)
    const found = await searchIdentifiers(def.search.query, {
      rows: cfg.searchRows,
      sort: def.search.sort,
    })
    log(`  ${found.length} candidates`)

    const maxItems = def.maxItems ?? cfg.defaultMaxItems
    const items: ScheduleItem[] = []

    for (const { identifier } of found) {
      if (items.length >= maxItems) break

      const cacheKey = `item-${identifier}`
      let resolved: ResolvedItem | undefined = opts.useCache ? cache.get<ResolvedItem>(cacheKey) : undefined

      if (!resolved) {
        try {
          resolved = await resolveItem(identifier, def.tier as Tier)
          cache.set(cacheKey, resolved)
        } catch (err) {
          log(`  ! ${identifier}: ${(err as Error).message}`)
          await sleep(cfg.requestDelayMs)
          continue
        }
        await sleep(cfg.requestDelayMs)
      }

      if (!resolved.mp4Url) continue
      if (resolved.durationSec < cfg.minDurationSec || resolved.durationSec > cfg.maxDurationSec) continue

      items.push(toScheduleItem(resolved))
      log(`  + ${items.length.toString().padStart(2)}  ${resolved.durationSec}s  ${resolved.title}`)
    }

    channels.push({
      id: def.id,
      name: def.name,
      number: def.number,
      tier: def.tier,
      description: def.description,
      items,
      sourceQuery: def.search.query,
      sourceSort: def.search.sort,
    })
  }

  const epoch = opts.epoch ?? Math.floor(Date.now() / 1000)
  return {
    schema: 1,
    generatedAt: new Date().toISOString(),
    epoch,
    channels,
  }
}
