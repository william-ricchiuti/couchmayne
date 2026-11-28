import type { Tier } from '@retro-tv/schedule'

export interface ChannelDef {
  id: string
  name: string
  /** Cable-style channel number. */
  number: number
  tier: Tier
  description: string
  /**
   * Exact archive.org identifiers, in playback order. Always resolved first;
   * if this list alone reaches `maxItems`, no search fill happens.
   */
  include?: string[]
  /** Identifiers to always skip for this channel. */
  exclude?: string[]
  /** Search used to fill the channel up to `maxItems` (after `include`). */
  search?: {
    query: string
    sort?: string
  }
  /** Hard cap on *video* items per channel (breaks are added on top). */
  maxItems?: number
  /** Insert an interstitial "break" card every N programs. */
  breaks?: {
    every?: number
    label?: string
    durationSec?: number
  }
}

export interface CuratorConfig {
  /** archive.org advancedsearch rows per channel query. */
  searchRows: number
  defaultMaxItems: number
  /** Minimum acceptable program length in seconds. */
  minDurationSec: number
  /** Maximum acceptable program length in seconds. */
  maxDurationSec: number
  /** Milliseconds to wait between metadata requests (be nice to archive.org). */
  requestDelayMs: number
  /** Global ban-list of identifiers, applied to every channel. */
  exclude?: string[]
  channels: ChannelDef[]
}

export const config: CuratorConfig = {
  searchRows: 100,
  defaultMaxItems: 25,
  minDurationSec: 60,
  maxDurationSec: 4 * 60 * 60,
  requestDelayMs: 250,
  exclude: [],
  channels: [
    {
      id: 'prelinger',
      name: 'Prelinger Archives',
      number: 2,
      tier: 'clean',
      description: 'Vintage industrial, educational and ephemeral films.',
      search: {
        query: 'collection:prelinger AND mediatype:movies',
        sort: 'downloads desc',
      },
    },
    {
      id: 'feature-films',
      name: 'Public Domain Movies',
      number: 3,
      tier: 'clean',
      description: 'Feature films in the public domain.',
      search: {
        query: 'collection:feature_films AND mediatype:movies AND licenseurl:*',
        sort: 'downloads desc',
      },
    },
    {
      id: 'classic-cartoons',
      name: 'Classic Cartoons',
      number: 4,
      tier: 'clean',
      description: 'Betty Boop, Popeye and other public-domain shorts.',
      search: { query: 'collection:classic_cartoons AND mediatype:movies' },
    },
    {
      id: 'nasa',
      name: 'NASA',
      number: 5,
      tier: 'clean',
      description: 'Public-domain spaceflight and science footage.',
      search: {
        query: 'collection:nasa AND mediatype:movies',
        sort: 'downloads desc',
      },
    },
    {
      id: 'computer-chronicles',
      name: 'Computer Chronicles',
      number: 6,
      tier: 'grey',
      description: 'Early personal-computing television (grey-tier demo channel).',
      search: { query: 'collection:computerchronicles AND mediatype:movies' },
    },
  ],
}
