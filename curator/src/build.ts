import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Channel, ScheduleDoc, ScheduleItem, Tier } from '@couchmayne/schedule'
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

/**
 * Decide, purely, which identifiers a channel should try to resolve and in
 * what order: explicit `include` first (in order), then search `candidates`
 * to fill up to `maxItems`. Skips banned and already-used identifiers.
 */
export function planChannelIdentifiers(
  def: Pick<ChannelDef, 'include' | 'exclude'>,
  candidates: string[],
  usedIds: ReadonlySet<string>,
  globalExclude: ReadonlySet<string>,
  maxItems: number,
): string[] {
  const banned = new Set<string>([...globalExclude, ...(def.exclude ?? [])])
  const seen = new Set<string>(usedIds)
  const out: string[] = []

  for (const id of def.include ?? []) {
    if (banned.has(id) || seen.has(id)) continue
    out.push(id)
    seen.add(id)
  }

  for (const id of candidates) {
    if (out.length >= maxItems) break
    if (banned.has(id) || seen.has(id)) continue
    out.push(id)
    seen.add(id)
  }

  return out
}

/** Insert interstitial break items after every N programs (not after the last). */
export function withBreaks(
  items: ScheduleItem[],
  breaks: ChannelDef['breaks'],
  tier: Tier,
  channelId: string,
): ScheduleItem[] {
  if (!breaks) return items
  const every = breaks.every ?? 5
  const label = breaks.label ?? 'SHORT BREAK'
  const durationSec = breaks.durationSec ?? 20
  if (every <= 0) return items

  const out: ScheduleItem[] = []
  for (let i = 0; i < items.length; i++) {
    out.push(items[i])
    if ((i + 1) % every === 0 && i + 1 < items.length) {
      out.push({
        kind: 'break',
        id: `${channelId}-break-${i + 1}`,
        title: label,
        durationSec,
        tier,
      })
    }
  }
  return out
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

interface ResolveContext {
  cache: Cache
  useCache: boolean
  cfg: CuratorConfig
  log: (m: string) => void
}

async function resolveValid(
  ctx: ResolveContext,
  identifier: string,
  fallbackTier: Tier,
): Promise<ResolvedItem | undefined> {
  const cacheKey = `item-${identifier}`
  let resolved: ResolvedItem | undefined = ctx.useCache
    ? ctx.cache.get<ResolvedItem>(cacheKey)
    : undefined

  if (!resolved) {
    try {
      resolved = await resolveItem(identifier, fallbackTier)
      ctx.cache.set(cacheKey, resolved)
    } catch (err) {
      ctx.log(`  ! ${identifier}: ${(err as Error).message}`)
      await sleep(ctx.cfg.requestDelayMs)
      return undefined
    }
    await sleep(ctx.cfg.requestDelayMs)
  }

  if (!resolved.mp4Url) return undefined
  if (resolved.durationSec < ctx.cfg.minDurationSec || resolved.durationSec > ctx.cfg.maxDurationSec) {
    return undefined
  }
  return resolved
}

/** Resolve identifiers concurrently, preserving order, with a small pool. */
async function resolveMany(
  ctx: ResolveContext,
  identifiers: string[],
  fallbackTier: Tier,
): Promise<(ResolvedItem | undefined)[]> {
  const results: (ResolvedItem | undefined)[] = new Array(identifiers.length)
  let cursor = 0
  const worker = async () => {
    while (cursor < identifiers.length) {
      const i = cursor++
      results[i] = await resolveValid(ctx, identifiers[i], fallbackTier)
    }
  }
  const n = Math.max(1, Math.min(ctx.cfg.concurrency, identifiers.length))
  await Promise.all(Array.from({ length: n }, worker))
  return results
}

export async function buildSchedule(
  cfg: CuratorConfig,
  opts: BuildOptions,
): Promise<ScheduleDoc> {
  const cache = new Cache(opts.cacheDir)
  const log = opts.onProgress ?? (() => {})
  const ctx: ResolveContext = { cache, useCache: opts.useCache, cfg, log }

  const globalExclude = new Set(cfg.exclude ?? [])
  const usedIds = new Set<string>()
  const channels: Channel[] = []

  for (const def of cfg.channels) {
    if (opts.onlyChannels.length > 0 && !opts.onlyChannels.includes(def.id)) continue
    log(`\n[${def.name}]`)
    const maxItems = def.maxItems ?? cfg.defaultMaxItems

    const candidates = def.search?.query
      ? (await searchIdentifiers(def.search.query, {
          rows: cfg.searchRows,
          sort: def.search.sort,
        })).map((r) => r.identifier)
      : []
    log(`  ${candidates.length} candidates`)

    const plan = planChannelIdentifiers(def, candidates, usedIds, globalExclude, maxItems)

    const resolvedAll = await resolveMany(ctx, plan, def.tier as Tier)
    const items: ScheduleItem[] = []
    plan.forEach((identifier, i) => {
      const resolved = resolvedAll[i]
      if (!resolved) return
      items.push(toScheduleItem(resolved))
      usedIds.add(identifier)
      log(`  + ${items.length.toString().padStart(2)}  ${resolved.durationSec}s  ${resolved.title}`)
    })

    const finalItems = withBreaks(items, def.breaks, def.tier as Tier, def.id)

    channels.push({
      id: def.id,
      name: def.name,
      number: def.number,
      tier: def.tier,
      description: def.description,
      items: finalItems,
      sourceQuery: def.search?.query,
      sourceSort: def.search?.sort,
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
