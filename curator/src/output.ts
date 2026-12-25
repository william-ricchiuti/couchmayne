import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isScheduleDoc, type ScheduleDoc, type ScheduleItem } from '@couchmayne/schedule'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/** The copy the web app serves. */
export const WEB_DATA = join(repoRoot, 'web/public/data/channels.json')
/** The copy bundled with the Roku app (read as pkg:/data/channels.json). */
export const ROKU_DATA = join(repoRoot, 'roku/data/channels.json')
export const CACHE_DIR = join(repoRoot, '.cache/curator')

// Everything a client reads, in the order it is written. Anything else on an
// item is left out: this file is downloaded by every viewer.
const ITEM_FIELDS = [
  'kind', 'id', 'title', 'durationSec', 'mp4Url', 'hlsUrl', 'posterUrl',
  'tier', 'year', 'decade', 'tags', 'licenseUrl', 'creator',
] as const satisfies readonly (keyof ScheduleItem)[]

/** One line per programme: small to download, and a change shows up as a one-line diff. */
export function serializeSchedule(doc: ScheduleDoc): string {
  const { channels, ...head } = doc
  const lines = channels.map(({ items, ...channel }) => {
    const rows = items.map((item) => JSON.stringify(item, [...ITEM_FIELDS]))
    const body = rows.length > 0 ? `\n${rows.join(',\n')}\n` : ''
    return `${JSON.stringify(channel).slice(0, -1)},"items":[${body}]}`
  })
  return `${JSON.stringify(head).slice(0, -1)},"channels":[\n${lines.join(',\n')}\n]}\n`
}

/** npm runs these from curator/, but a path typed by hand is meant from the folder npm was called in: the top one. */
export const fromCaller = (path: string) => resolve(process.env.INIT_CWD ?? '.', path)

/**
 * Write beside every target first, then swap them all in, so neither a crash
 * nor one bad folder can leave half a file or two copies that differ.
 */
function writeAtomic(paths: string[], text: string): void {
  const temp = (path: string) => `${path}.${process.pid}.tmp`
  try {
    for (const path of paths) {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(temp(path), text)
    }
    for (const path of paths) renameSync(temp(path), path)
  } catch (err) {
    for (const path of paths) if (existsSync(temp(path))) rmSync(temp(path))
    throw err
  }
}

/**
 * Write a schedule. The web app's copy and the Roku's are always written
 * together; a file anywhere else is written on its own. Returns the paths.
 */
export function writeSchedule(
  doc: ScheduleDoc,
  out: string,
  paths: { web: string; roku: string } = { web: WEB_DATA, roku: ROKU_DATA },
): string[] {
  if (!isScheduleDoc(doc)) throw new Error('refusing to write an invalid schedule')
  const text = serializeSchedule(doc)
  const targets = resolve(out) === resolve(paths.web) ? [paths.web, paths.roku] : [resolve(out)]
  writeAtomic(targets, text)
  return targets
}

/** Read a schedule; undefined if there is no file, an error if it isn't a schedule. */
export function readSchedule(path: string): ScheduleDoc | undefined {
  if (!existsSync(path)) return undefined
  let doc: unknown
  try {
    doc = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    doc = undefined
  }
  if (!isScheduleDoc(doc)) throw new Error(`${path} is not a valid schedule`)
  return doc
}
