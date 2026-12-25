import { isScheduleDoc } from '@couchmayne/schedule'
import type { ScheduleDoc } from '@couchmayne/schedule'

const DATA_URL = '/data/channels.json'

/** How often an open tab looks for a new schedule. */
export const REFRESH_MS = 30 * 60_000
/** How soon it tries again by itself when it has no schedule at all. */
export const RETRY_MS = 60_000

export async function loadSchedule(get: typeof fetch = fetch): Promise<ScheduleDoc> {
  // no-cache still allows a cheap "not modified" answer, but never an old copy.
  // The timeout is there so a stalled connection ends in "try again", not silence.
  const res = await get(DATA_URL, { cache: 'no-cache', signal: AbortSignal.timeout?.(60_000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const doc: unknown = await res.json()
  if (!isScheduleDoc(doc) || doc.channels.length === 0) throw new Error('not a schedule')
  return doc
}

/** Up to a fifth longer, so tabs opened together don't all come back together. */
export function withJitter(ms: number, random: number = Math.random()): number {
  return Math.round(ms * (1 + random * 0.2))
}

export interface ScheduleWatcher {
  /** Look now, for the "try again" button. */
  retry: () => void
  /** Call when the tab comes back into view. */
  wake: () => void
  stop: () => void
}

/**
 * Load the schedule and keep it fresh. `onDoc` is called only when there is a
 * new one, and `onError` only while there is none to fall back on.
 */
export function watchSchedule({
  load = loadSchedule,
  onDoc,
  onError,
}: {
  load?: () => Promise<ScheduleDoc>
  onDoc: (doc: ScheduleDoc) => void
  onError: (message: string) => void
}): ScheduleWatcher {
  let current: string | null = null
  let lastTry = 0
  let busy = false
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined

  async function look() {
    if (busy || stopped) return
    busy = true
    lastTry = Date.now()
    clearTimeout(timer)
    try {
      const doc = await load()
      if (!stopped && doc.generatedAt !== current) {
        current = doc.generatedAt
        onDoc(doc)
      }
    } catch (e) {
      if (!stopped && current === null) onError(e instanceof Error ? e.message : String(e))
    }
    busy = false
    if (!stopped) timer = setTimeout(look, withJitter(current === null ? RETRY_MS : REFRESH_MS))
  }

  void look()

  return {
    retry: () => void look(),
    // Timers sleep with the laptop, so a tab can come back long after its last look.
    wake: () => {
      if (Date.now() - lastTry >= REFRESH_MS) void look()
    },
    stop: () => {
      stopped = true
      clearTimeout(timer)
    },
  }
}
