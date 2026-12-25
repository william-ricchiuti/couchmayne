import type { Channel, ScheduleItem, Tier } from '@couchmayne/schedule'
import type { ResolvedItem } from './archive.js'
import type { ChannelDef, CuratorConfig } from './config.js'
import { readLicence, tierFor } from './licence.js'

// The rules for what may go on a channel, shared by the curator and the
// dead-link monitor so both make the same choice.

/** Why a clean channel turns down something that would do for a grey one. */
export const UNCLEAR_RIGHTS = 'no license that says anyone may show it'

export type Verdict = { item: ScheduleItem } | { rejected: string }

function toScheduleItem(r: ResolvedItem, tier: Tier): ScheduleItem {
  return {
    kind: 'video',
    id: r.identifier,
    title: r.title,
    durationSec: r.durationSec,
    mp4Url: r.mp4Url,
    hlsUrl: r.hlsUrl,
    posterUrl: r.posterUrl,
    tier,
    year: r.year,
    decade: r.decade,
    tags: r.tags,
    licenseUrl: r.licenseUrls?.[0],
    creator: r.creator,
  }
}

/** Decide whether a resolved item fits a channel, and with which tier. */
export function judge(
  r: ResolvedItem,
  def: Pick<ChannelDef, 'tier' | 'include' | 'trustSource'>,
  cfg: Pick<CuratorConfig, 'minDurationSec' | 'maxDurationSec' | 'grey'>,
): Verdict {
  if (r.unavailable) return { rejected: r.unavailable }
  if (!r.mp4Url) return { rejected: 'no public MP4' }
  if (r.durationSec < cfg.minDurationSec) return { rejected: `too short (${r.durationSec}s)` }
  if (r.durationSec > cfg.maxDurationSec) return { rejected: `too long (${r.durationSec}s)` }

  const trusted = def.trustSource === true || (def.include?.includes(r.identifier) ?? false)
  const mislabelled = cfg.grey?.includes(r.identifier) ?? false
  const tier = mislabelled ? 'grey' : tierFor(readLicence(r.licenseUrls), def.tier, trusted)
  if (def.tier === 'clean' && tier === 'grey') return { rejected: UNCLEAR_RIGHTS }
  return { item: toScheduleItem(r, tier) }
}

/** Identifiers that must never air on a channel. */
export function bannedFor(cfg: Pick<CuratorConfig, 'exclude'>, def?: Pick<ChannelDef, 'exclude'>): Set<string> {
  return new Set([...(cfg.exclude ?? []), ...(def?.exclude ?? [])])
}

export const programmesOf = (channel: Channel): ScheduleItem[] =>
  channel.items.filter((i) => i.kind === 'video')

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
