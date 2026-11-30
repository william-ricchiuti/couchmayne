import type { Tier } from '@couchmayne/schedule'

const ADVANCED_SEARCH = 'https://archive.org/advancedsearch.php'

export interface ResolvedItem {
  identifier: string
  title: string
  description?: string
  durationSec: number
  mp4Url?: string
  hlsUrl?: string
  posterUrl: string
  licenseUrl?: string
  tier: Tier
  year?: number
  decade?: string
  tags?: string[]
  date?: string
}

export async function searchIdentifiers(
  query: string,
  opts: { rows?: number; sort?: string } = {},
): Promise<{ identifier: string; title?: string }[]> {
  const params = new URLSearchParams()
  params.set('q', query)
  params.set('output', 'json')
  params.set('rows', String(opts.rows ?? 100))
  if (opts.sort) params.set('sort', opts.sort)
  for (const field of ['identifier', 'title', 'mediatype']) {
    params.append('fl[]', field)
  }

  const url = `${ADVANCED_SEARCH}?${params.toString()}`
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new Error(`advancedsearch failed: ${res.status} ${res.statusText}`)
  const data = (await res.json()) as {
    response?: { docs?: Array<{ identifier?: string; title?: string }> }
  }
  const docs = data.response?.docs ?? []
  return docs
    .filter((d) => typeof d.identifier === 'string' && d.identifier.length > 0)
    .map((d) => ({ identifier: d.identifier as string, title: d.title }))
}

interface MetadataResponse {
  metadata?: Record<string, unknown>
  files?: Array<{ name?: string; format?: string; length?: string | number }>
}

type ArchiveFile = NonNullable<MetadataResponse['files']>[number]

function toSeconds(value: unknown): number | undefined {
  if (typeof value === 'number') return Math.round(value)
  if (typeof value === 'string') {
    const n = Number.parseFloat(value)
    if (Number.isFinite(n)) return Math.round(n)
  }
  return undefined
}

function parseRuntime(value: unknown): number | undefined {
  // "8:00", "1:02:03", "03:45"
  if (typeof value !== 'string') return undefined
  const parts = value.trim().split(':').map((p) => Number.parseInt(p, 10))
  if (parts.some((p) => Number.isNaN(p))) return undefined
  let total = 0
  for (const p of parts) total = total * 60 + p
  return total > 0 ? total : undefined
}

function licenseTier(licenseUrl: string | undefined, fallback: Tier): Tier {
  if (!licenseUrl) return fallback
  const u = licenseUrl.toLowerCase()
  if (u.includes('publicdomain') || u.includes('public-domain') || u.includes('/zero/')) return 'clean'
  if (u.includes('creativecommons')) {
    if (u.includes('/nc/') || u.includes('/nd/') || u.includes('-nc-') || u.includes('-nd-')) return 'grey'
    return 'clean'
  }
  return fallback
}

function toYear(value: unknown): number | undefined {
  if (typeof value === 'number') {
    const n = Math.floor(value)
    return n >= 1800 && n <= 2100 ? n : undefined
  }
  if (typeof value === 'string') {
    const m = value.match(/(18|19|20)\d{2}/)
    if (m) {
      const n = Number.parseInt(m[0], 10)
      if (n >= 1800 && n <= 2100) return n
    }
  }
  return undefined
}

function toDecade(year: number | undefined): string | undefined {
  return year === undefined ? undefined : `${Math.floor(year / 10) * 10}s`
}

function toTags(value: unknown): string[] | undefined {
  if (Array.isArray(value)) {
    const tags = value
      .filter((v): v is string => typeof v === 'string')
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
    return tags.length > 0 ? tags.slice(0, 12) : undefined
  }
  if (typeof value === 'string') {
    const tags = value
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
    return tags.length > 0 ? tags.slice(0, 12) : undefined
  }
  return undefined
}

/** Pick the best progressive MP4 from an item's file list. */
function pickMp4(identifier: string, files: ArchiveFile[] | undefined): ArchiveFile | undefined {
  const mp4s = (files ?? []).filter((f) => (f.name ?? '').toLowerCase().endsWith('.mp4'))
  if (mp4s.length === 0) return undefined

  // DVD/VHS dumps often start with a tiny menu or clip; prefer program-length files.
  const programLength = mp4s.filter((f) => (toSeconds(f.length) ?? 0) >= 60)
  const pool = programLength.length > 0 ? programLength : mp4s

  const exact = pool.find((f) => f.name === `${identifier}.mp4`)
  if (exact) return exact
  const ia = pool.find((f) => f.name === `${identifier}.ia.mp4`)
  if (ia) return ia
  const kb512 = pool.find((f) => (f.name ?? '').includes('_512kb'))
  if (kb512) return kb512

  // Fall back to the longest remaining file.
  let best = pool[0]
  for (const f of pool) {
    if ((toSeconds(f.length) ?? 0) > (toSeconds(best.length) ?? 0)) best = f
  }
  return best
}

export async function resolveItem(identifier: string, fallbackTier: Tier): Promise<ResolvedItem> {
  const url = `https://archive.org/metadata/${encodeURIComponent(identifier)}`
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new Error(`metadata failed for ${identifier}: ${res.status}`)
  const data = (await res.json()) as MetadataResponse
  const meta = data.metadata ?? {}

  const mp4 = pickMp4(identifier, data.files)
  const hls = (data.files ?? []).find((f) => (f.name ?? '').toLowerCase().endsWith('.m3u8'))

  const licenseUrl =
    typeof meta.licenseurl === 'string' ? meta.licenseurl : undefined

  const durationSec =
    toSeconds(mp4?.length) ??
    parseRuntime(meta.runtime) ??
    toSeconds(meta.length) ??
    0

  const title =
    (typeof meta.title === 'string' && meta.title.trim()) || identifier

  const year = toYear(meta.year) ?? toYear(meta.date)

  return {
    identifier,
    title,
    description: typeof meta.description === 'string' ? meta.description : undefined,
    durationSec,
    mp4Url: mp4?.name ? `https://archive.org/download/${identifier}/${mp4.name}` : undefined,
    hlsUrl: hls?.name ? `https://archive.org/download/${identifier}/${hls.name}` : undefined,
    posterUrl: `https://archive.org/services/img/${identifier}`,
    licenseUrl,
    tier: licenseTier(licenseUrl, fallbackTier),
    year,
    decade: toDecade(year),
    tags: toTags(meta.subject),
    date: typeof meta.date === 'string' ? meta.date : undefined,
  }
}
