import { defaultHttp, fetchJson, type Http } from './http.js'

const ADVANCED_SEARCH = 'https://archive.org/advancedsearch.php'

/** What archive.org says about an item. Holds no tier: that depends on the channel. */
export interface ResolvedItem {
  identifier: string
  title: string
  durationSec: number
  mp4Url?: string
  hlsUrl?: string
  posterUrl: string
  /** Every licence or rights-statement URL declared on the item. */
  licenseUrls?: string[]
  creator?: string
  year?: number
  decade?: string
  tags?: string[]
  /** Set when the item exists but can't be watched, or doesn't exist. */
  unavailable?: 'missing' | 'dark' | 'restricted'
}

export interface SearchHit {
  identifier: string
  title?: unknown
  year?: unknown
  downloads?: number
}

/** The first `rows` hits of a search, in its order, and how many there are in all. */
export async function search(
  query: string,
  opts: { rows?: number; sort?: string; fields?: Array<keyof SearchHit> } = {},
  http: Http = defaultHttp,
): Promise<{ hits: SearchHit[]; total?: number }> {
  const params = new URLSearchParams()
  params.set('q', query)
  params.set('output', 'json')
  params.set('rows', String(opts.rows ?? 100))
  if (opts.sort) params.set('sort', opts.sort)
  for (const field of ['identifier', ...(opts.fields ?? [])]) params.append('fl[]', field)

  const data = (await fetchJson(`${ADVANCED_SEARCH}?${params.toString()}`, 'search', http)) as {
    response?: { numFound?: number; docs?: Array<Partial<SearchHit>> }
  } | null
  // A broken search answers 200 with an error message and no list.
  const docs = data?.response?.docs
  if (!Array.isArray(docs)) throw new Error('search failed: no result list in the answer')
  const hits = docs.filter((d): d is SearchHit => typeof d.identifier === 'string' && d.identifier.length > 0)
  return { hits, total: data?.response?.numFound }
}

export async function searchIdentifiers(
  query: string,
  opts: { rows?: number; sort?: string } = {},
  http: Http = defaultHttp,
): Promise<string[]> {
  return (await search(query, opts, http)).hits.map((h) => h.identifier)
}

export interface ArchiveFile {
  name?: string
  format?: string
  length?: string | number
  private?: string | boolean
}

interface MetadataResponse {
  is_dark?: boolean
  metadata?: Record<string, unknown>
  files?: ArchiveFile[]
}

/** archive.org gives a field as one string, or as a list when it was set twice. */
function strings(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value])
    .filter((v): v is string => typeof v === 'string')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
}

function positive(n: number): number | undefined {
  const whole = Math.round(n)
  return Number.isFinite(whole) && whole > 0 ? whole : undefined
}

/**
 * Seconds from a length as archive.org writes them: 5400, "5400.2", "45:12",
 * "1:30:00", "90 minutes", "1 hr 30 min". Undefined for zero or nonsense.
 */
export function parseDuration(value: unknown): number | undefined {
  if (typeof value === 'number') return positive(value)
  if (typeof value !== 'string') return undefined
  const text = value.trim().toLowerCase()

  if (/^\d+(\.\d+)?$/.test(text)) return positive(Number(text))
  const clock = text.match(/\d+(:\d{1,2}){1,2}(\.\d+)?/)?.[0]
  if (clock) return positive(clock.split(':').reduce((total, part) => total * 60 + Number(part), 0))

  const parts = [...text.matchAll(/(\d+(?:\.\d+)?)\s*(h|m|s)(?:ours?|rs?|inutes?|ins?|econds?|ecs?)?(?![a-z])/g)]
  const unit = { h: 3600, m: 60, s: 1 }
  return positive(parts.reduce((total, [, n, u]) => total + Number(n) * unit[u as 'h' | 'm' | 's'], 0))
}

/** The free-text `runtime` field. A bare number there could be minutes or seconds, so it is no use. */
function parseRuntime(value: unknown): number | undefined {
  const [text] = strings(value)
  return text && !/^[\d.]+$/.test(text) ? parseDuration(text) : undefined
}

function toYear(value: unknown): number | undefined {
  const text = typeof value === 'number' ? String(Math.floor(value)) : strings(value)[0]
  const year = Number(text?.match(/(18|19|20)\d{2}/)?.[0])
  return year >= 1800 && year <= 2100 ? year : undefined
}

function toDecade(year: number | undefined): string | undefined {
  return year === undefined ? undefined : `${Math.floor(year / 10) * 10}s`
}

function toTags(value: unknown): string[] | undefined {
  const tags = Array.isArray(value) ? strings(value) : strings(strings(value)[0]?.split(';') ?? [])
  return tags.length > 0 ? tags.slice(0, 12) : undefined
}

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }

/**
 * Tidy a title without rewriting it: decode HTML entities, drop a video file
 * ending, collapse odd spacing, and turn underscores into spaces when the
 * whole title is one file-name-like word.
 */
export function tidyTitle(raw: string): string {
  let title = raw
    .replace(/&(amp|quot|apos|lt|gt|nbsp);/gi, (_, name: string) => ENTITIES[name.toLowerCase()])
    .replace(/&#(\d{1,6});/g, (whole, code: string) =>
      Number(code) >= 32 && Number(code) <= 0x10ffff ? String.fromCodePoint(Number(code)) : whole,
    )
    .replace(/[\u0000-\u001f\u007f\u200b\u200e\u200f\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.(mp4|m4v|avi|mkv|mpe?g|mov|wmv|flv)$/i, '')
  if (!title.includes(' ')) title = title.replace(/_+/g, ' ').trim()
  return title
}

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/')

/** Address of one file in an item. File names hold spaces, `#`, `?` and more. */
export function downloadUrl(identifier: string, fileName: string): string {
  return `https://archive.org/download/${encodeURIComponent(identifier)}/${encodePath(fileName)}`
}

const lengthOf = (f: ArchiveFile) => parseDuration(f.length) ?? 0
const isPrivate = (f: ArchiveFile) => f.private === true || f.private === 'true'

/** The film a file is a copy of: archive.org adds .ia and _512kb copies beside the upload. */
const stemOf = (f: ArchiveFile) => (f.name ?? '').replace(/(\.ia|_512kb)?\.mp4$/i, '')

const H265 = /[xh][. -]?265|hevc/i

/**
 * The copy of one film to stream, in order of preference. The upload itself
 * comes first unless it is H.265, which many browsers can't play.
 */
function copyOf(files: ArchiveFile[], stem: string): ArchiveFile | undefined {
  const endings = ['.mp4', '.ia.mp4', '_512kb.mp4']
  if (H265.test(stem)) endings.push(endings.shift() as string)
  for (const ending of endings) {
    const file = files.find((f) => (f.name ?? '').toLowerCase() === (stem + ending).toLowerCase())
    if (file) return file
  }
  return undefined
}

/** Pick the best progressive MP4 from an item's file list. */
export function pickMp4(identifier: string, files: ArchiveFile[] | undefined): ArchiveFile | undefined {
  const mp4s = (files ?? []).filter((f) => (f.name ?? '').toLowerCase().endsWith('.mp4') && !isPrivate(f))
  if (mp4s.length === 0) return undefined

  // Trailers, menus and clips sit beside the programme, sometimes under a more
  // promising name, so only files about as long as the longest are considered.
  const longest = mp4s.reduce((best, f) => (lengthOf(f) > lengthOf(best) ? f : best))
  const atLeast = (share: number) => mp4s.filter((f) => lengthOf(f) >= lengthOf(longest) * share)

  const fullLength = atLeast(0.8)
  const named = copyOf(fullLength, identifier)
  if (named) return named

  // Three or more different programmes of similar length is a season: start at
  // its first episode, not at whichever one happens to run longest.
  const episodes = atLeast(0.45)
  const stems = [...new Set(episodes.map(stemOf))]
  // A film beside its own two halves is not a season.
  const others = stems.filter((s) => s !== stemOf(longest)).map((s) => lengthOf(copyOf(episodes, s) ?? {}))
  const isWhole = Math.abs(others.reduce((a, b) => a + b, 0) / lengthOf(longest) - 1) < 0.05
  if (stems.length >= 3 && !isWhole) {
    // "Behind the scenes" sorts before "Show 1": episodes are the ones with numbers.
    const numbered = stems.filter((s) => /\d/.test(s))
    const [first] = (numbered.length > 1 ? numbered : stems).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    return copyOf(episodes, first) ?? longest
  }

  const small = fullLength.find((f) => (f.name ?? '').includes('_512kb'))
  if (small) return small
  return (H265.test(longest.name ?? '') && copyOf(fullLength, stemOf(longest))) || longest
}

/** Turn an answer from the metadata API into what the curator needs. */
export function readMetadata(identifier: string, data: unknown): ResolvedItem {
  const { is_dark: isDark, metadata, files } = (data ?? {}) as MetadataResponse
  const meta = metadata ?? {}

  const mp4 = pickMp4(identifier, files)
  const hls = (files ?? []).find((f) => (f.name ?? '').toLowerCase().endsWith('.m3u8') && !isPrivate(f))
  const year = toYear(meta.year) ?? toYear(meta.date)
  const licenseUrls = [
    ...strings(meta.licenseurl),
    ...strings(meta.rights).filter((s) => /^https?:\/\/\S+$/.test(s)),
  ]
  const [title] = strings(meta.title)
  const restricted = String(strings(meta['access-restricted-item'])[0] ?? meta['access-restricted-item'])

  return {
    identifier,
    title: (title && tidyTitle(title)) || identifier,
    durationSec:
      parseDuration(mp4?.length) ?? parseRuntime(meta.runtime) ?? parseDuration(strings(meta.length)[0]) ?? 0,
    mp4Url: mp4?.name ? downloadUrl(identifier, mp4.name) : undefined,
    hlsUrl: hls?.name ? downloadUrl(identifier, hls.name) : undefined,
    posterUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
    licenseUrls: licenseUrls.length > 0 ? licenseUrls : undefined,
    creator: strings(meta.creator).slice(0, 3).join(', ').slice(0, 120) || undefined,
    year,
    decade: toDecade(year),
    tags: toTags(meta.subject),
    unavailable: isDark
      ? 'dark'
      : !metadata
        ? 'missing'
        : restricted.toLowerCase() === 'true'
          ? 'restricted'
          : undefined,
  }
}

export async function resolveItem(identifier: string, http: Http = defaultHttp): Promise<ResolvedItem> {
  const url = `https://archive.org/metadata/${encodeURIComponent(identifier)}`
  return readMetadata(identifier, await fetchJson(url, `metadata for ${identifier}`, http))
}
