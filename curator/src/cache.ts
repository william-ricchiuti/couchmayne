import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ResolvedItem } from './archive.js'

// Change this whenever ResolvedItem, or how it is worked out, changes.
const VERSION = 'v2'
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000

/**
 * Remembers what archive.org said about each item, so repeated runs don't
 * hammer it. Only items that could be played are kept: a failed or empty
 * answer may be a passing problem and is worth asking about again.
 */
export class ItemCache {
  constructor(
    private dir: string,
    private now: () => number = Date.now,
  ) {}

  private path(identifier: string): string {
    return join(this.dir, `item-${VERSION}-${encodeURIComponent(identifier)}.json`)
  }

  get(identifier: string): ResolvedItem | undefined {
    const path = this.path(identifier)
    if (!existsSync(path)) return undefined
    try {
      const { savedAt, item } = JSON.parse(readFileSync(path, 'utf8')) as { savedAt: number; item: ResolvedItem }
      const age = this.now() - savedAt
      return age >= 0 && age < MAX_AGE_MS && item.identifier === identifier ? item : undefined
    } catch {
      return undefined
    }
  }

  set(item: ResolvedItem): void {
    if (item.unavailable || !item.mp4Url || item.durationSec <= 0) return
    mkdirSync(this.dir, { recursive: true })
    writeFileSync(this.path(item.identifier), JSON.stringify({ savedAt: this.now(), item }))
  }
}
