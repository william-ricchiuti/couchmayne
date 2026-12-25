import { reanchor, type Channel, type ScheduleDoc, type ScheduleItem } from '@couchmayne/schedule'
import type { ChannelDef, CuratorConfig } from './config.js'
import { resolveItem, searchIdentifiers, type ResolvedItem } from './archive.js'
import { ItemCache } from './cache.js'
import { defaultHttp, looksDown, type Http } from './http.js'
import { UNCLEAR_RIGHTS, bannedFor, judge, programmesOf, withBreaks } from './programme.js'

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

export interface BuildOptions {
  cacheDir: string
  useCache: boolean
  /** Rebuild only these channel ids and leave the rest alone (empty = all). */
  onlyChannels: string[]
  /** Accept a rebuild that loses more than half of a channel, though never all of it. */
  allowShrink?: boolean
  /** Start every channel afresh from this epoch; otherwise nobody's programme moves. */
  epoch?: number
  /** The schedule being replaced. */
  previous?: ScheduleDoc
  onProgress?: (message: string) => void
  http?: Http
  now?: () => number
}

export interface BuildResult {
  doc: ScheduleDoc
  /**
   * Channels that kept their previous line-up (or got none), and why. `found`
   * is set when the search worked but turned up too little.
   */
  kept: Array<{ id: string; reason: string; found?: number }>
  /** Set when archive.org was failing too often for the result to be worth saving. */
  refused?: string
}

interface ResolveContext {
  cache: ItemCache
  useCache: boolean
  cfg: CuratorConfig
  log: (m: string) => void
  http: Http
}

/** The item from cache or archive.org; undefined when it couldn't be fetched. */
async function lookUp(ctx: ResolveContext, identifier: string): Promise<ResolvedItem | undefined> {
  const cached = ctx.useCache ? ctx.cache.get(identifier) : undefined
  if (cached) return cached
  try {
    const resolved = await resolveItem(identifier, ctx.http)
    ctx.cache.set(resolved)
    return resolved
  } catch (err) {
    ctx.log(`  ! ${identifier}: ${(err as Error).message}`)
    return undefined
  } finally {
    await ctx.http.sleep(ctx.cfg.requestDelayMs)
  }
}

interface Attempt {
  items: ScheduleItem[]
  lookups: number
  failures: number
  /** Turned down only because a clean channel can't show them. */
  unclear: number
}

/** Resolve a channel's plan in order, a few at a time, until it is full. */
async function gather(
  ctx: ResolveContext,
  def: ChannelDef,
  plan: string[],
  maxItems: number,
  previous: ReadonlyMap<string, ScheduleItem>,
): Promise<Attempt> {
  const result: Attempt = { items: [], lookups: 0, failures: 0, unclear: 0 }
  const included = new Set(def.include ?? [])
  const step = Math.max(1, ctx.cfg.concurrency)

  for (let at = 0; at < plan.length; at += step) {
    const batch = plan.slice(at, at + step)
    if (result.items.length >= maxItems && !included.has(batch[0])) break
    if (looksDown(result.failures, result.lookups)) break
    const resolved = await Promise.all(batch.map((id) => lookUp(ctx, id)))

    batch.forEach((id, i) => {
      result.lookups++
      const r = resolved[i]
      if (!r) result.failures++
      if (result.items.length >= maxItems && !included.has(id)) return

      const verdict = r ? judge(r, def, ctx.cfg) : undefined
      // Couldn't ask about it, but it was on air before: leave it on.
      const item = verdict ? ('item' in verdict ? verdict.item : undefined) : previous.get(id)
      if (!item) {
        if (verdict && 'rejected' in verdict) {
          if (verdict.rejected === UNCLEAR_RIGHTS) result.unclear++
          ctx.log(`  -     ${id}: ${verdict.rejected}`)
        }
        return
      }
      result.items.push(item)
      ctx.log(`  + ${String(result.items.length).padStart(2)}  ${item.durationSec}s  ${item.title}`)
    })
  }
  return result
}

export async function buildSchedule(cfg: CuratorConfig, opts: BuildOptions): Promise<BuildResult> {
  const unknown = opts.onlyChannels.filter((id) => !cfg.channels.some((c) => c.id === id))
  if (unknown.length > 0) throw new Error(`Unknown channel: ${unknown.join(', ')}`)

  const log = opts.onProgress ?? (() => {})
  const now = opts.now ?? Date.now
  const ctx: ResolveContext = {
    cache: new ItemCache(opts.cacheDir, now),
    useCache: opts.useCache,
    cfg,
    log,
    http: opts.http ?? defaultHttp,
  }

  const wanted = (id: string) => opts.onlyChannels.length === 0 || opts.onlyChannels.includes(id)
  const previousById = new Map((opts.previous?.channels ?? []).map((c) => [c.id, c]))
  const globalExclude = new Set(cfg.exclude ?? [])
  const usedIds = new Set<string>()
  // Channels left alone keep their programmes, so a rebuilt one can't take them.
  for (const [id, channel] of previousById) {
    if (!wanted(id)) for (const item of programmesOf(channel)) usedIds.add(item.id)
  }

  const built: Array<{ channel: Channel; previous?: Channel }> = []
  const kept: BuildResult['kept'] = []
  let outages = 0

  const total = cfg.channels.filter((c) => wanted(c.id)).length
  const isDown = () => outages * 3 > total

  for (const def of cfg.channels) {
    if (isDown()) break
    const previous = previousById.get(def.id)
    if (!wanted(def.id)) {
      if (previous) built.push({ channel: previous, previous })
      continue
    }
    log(`\n[${def.name}]`)
    const maxItems = def.maxItems ?? cfg.defaultMaxItems
    const banned = bannedFor(cfg, def)
    // What could stay on air under today's rules if the rebuild doesn't work out.
    const fallback = (previous ? programmesOf(previous) : []).filter(
      (i) => !banned.has(i.id) && !usedIds.has(i.id) && !(def.tier === 'clean' && i.tier === 'grey'),
    )

    let candidates: string[] = []
    let problem: string | undefined
    let tooFew: number | undefined
    if (def.search) {
      try {
        candidates = await searchIdentifiers(def.search.query, { rows: cfg.searchRows, sort: def.search.sort }, ctx.http)
        // A search mustn't take what another channel lists by hand.
        candidates = candidates.filter((id) => !cfg.channels.some((c) => c !== def && c.include?.includes(id)))
        log(`  ${candidates.length} candidates`)
      } catch (err) {
        problem = (err as Error).message
        outages++
      }
    }

    let programmes = fallback
    if (!problem) {
      const plan = planChannelIdentifiers(def, candidates, usedIds, globalExclude, Infinity)
      const attempt = await gather(ctx, def, plan, maxItems, new Map(fallback.map((i) => [i.id, i])))
      if (attempt.failures * 2 >= attempt.lookups && attempt.failures > 0) {
        problem = `${attempt.failures} of ${attempt.lookups} lookups failed`
        outages++
      } else if (attempt.items.length === 0 || (!opts.allowShrink && attempt.items.length * 2 < fallback.length)) {
        tooFew = attempt.items.length
        problem = `found ${tooFew} programs, had ${fallback.length}`
        if (attempt.unclear > 0) problem += ` (${attempt.unclear} turned down: ${UNCLEAR_RIGHTS})`
      } else {
        programmes = attempt.items
      }
    }
    if (problem) {
      kept.push({ id: def.id, reason: problem, found: tooFew })
      log(`  ! ${problem}; keeping the previous line-up (${fallback.length})`)
      if (programmes.length === 0) continue
    }

    for (const item of programmes) usedIds.add(item.id)
    built.push({
      previous,
      channel: {
        id: def.id,
        name: def.name,
        number: def.number,
        tier: def.tier,
        description: def.description,
        items: withBreaks(programmes, def.breaks, def.tier, def.id),
        sourceQuery: def.search?.query,
        sourceSort: def.search?.sort,
      },
    })
  }

  const nowSec = Math.floor(now() / 1000)
  const epoch = opts.epoch ?? opts.previous?.epoch ?? nowSec
  const channels = built.map(({ channel, previous }): Channel => {
    const { items, epoch: _, ...rest } = channel
    const own = previous && opts.epoch === undefined ? reanchor(previous, items, epoch, nowSec) : epoch
    return own === epoch ? { ...rest, items } : { ...rest, epoch: own, items }
  })

  return {
    doc: { schema: 1, generatedAt: new Date(now()).toISOString(), epoch, channels },
    kept,
    refused:
      isDown() || channels.length === 0
        ? `archive.org failed for ${outages} of ${total} channels${isDown() && outages < total ? ', so the rest were not tried' : ''}`
        : undefined,
  }
}
