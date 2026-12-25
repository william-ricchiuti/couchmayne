// What the keyboard does, kept apart from React so it can be tested.

export type KeyAction =
  | { type: 'digit'; digit: string }
  | { type: 'surf'; step: -1 | 1 }
  | { type: 'enter' }
  | { type: 'favorite' }
  | { type: 'search' }
  | { type: 'escape' }

interface KeyPress {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
  isComposing?: boolean
  keyCode?: number
  target: unknown
}

/**
 * The key belongs to an input method, which uses the arrows, Enter and Escape
 * to pick Japanese or Chinese words. Safari only says so with the old keyCode.
 */
export function isComposing(e: { isComposing?: boolean; keyCode?: number }): boolean {
  return e.isComposing === true || e.keyCode === 229
}

const NOT_TYPED_INTO = new Set(['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit'])

/** Whether a key pressed there is text being typed. A checkbox is an <input> too, but isn't. */
export function isTextField(target: unknown): boolean {
  const el = target as { tagName?: string; type?: string; isContentEditable?: boolean } | null
  if (el?.tagName === 'INPUT') return !NOT_TYPED_INTO.has(el.type ?? 'text')
  return el?.tagName === 'TEXTAREA' || el?.tagName === 'SELECT' || el?.isContentEditable === true
}

const SURF = new Map<string, -1 | 1>([
  ['ArrowUp', -1],
  ['PageUp', -1],
  ['ChannelUp', -1],
  ['ArrowDown', 1],
  ['PageDown', 1],
  ['ChannelDown', 1],
])

export function keyAction(e: KeyPress): KeyAction | null {
  if (e.ctrlKey || e.metaKey || e.altKey || isComposing(e)) return null
  if (e.key === 'Escape') return { type: 'escape' }
  if (isTextField(e.target)) return null
  // Shift stays allowed here: some keyboards need it to type digits and slashes.
  if (/^\d$/.test(e.key)) return { type: 'digit', digit: e.key }
  if (e.key === '/') return { type: 'search' }
  if (e.key === 'f' || e.key === 'F') return { type: 'favorite' }
  if (e.key === 'Enter') return { type: 'enter' }
  const step = SURF.get(e.key)
  if (step && !e.shiftKey) {
    // The video's own controls use the arrows for volume.
    const onVideo = (e.target as { tagName?: string } | null)?.tagName === 'VIDEO'
    if (onVideo && e.key.startsWith('Arrow')) return null
    return { type: 'surf', step }
  }
  return null
}

const SURF_REPEAT_MS = 333

/** Lets every press through, but a held key only about three times a second. */
export function createRepeatLimit(): (held: boolean, nowMs: number) => boolean {
  let last = -Infinity
  return (held, nowMs) => {
    if (held && nowMs - last < SURF_REPEAT_MS) return false
    last = nowMs
    return true
  }
}

interface Numbered {
  id: string
  number: number
}

/**
 * The channel one row up or down from the tuned one, wrapping round. When the
 * tuned channel isn't in the list (favourites only, say), carry on from where
 * its number would be.
 */
export function surf<T extends Numbered>(list: T[], tuned: Numbered | null, step: -1 | 1): T | null {
  if (list.length === 0) return null
  const at = list.findIndex((c) => c.id === tuned?.id)
  if (at >= 0) return list[(at + step + list.length) % list.length]
  if (!tuned) return list[0]
  if (step > 0) return list.find((c) => c.number > tuned.number) ?? list[0]
  return list.filter((c) => c.number < tuned.number).pop() ?? list[list.length - 1]
}

/** The channel closest to a number, for when the tuned one has gone off the air. */
export function nearest<T extends Numbered>(list: T[], number: number): T | null {
  const distance = (c: T) => Math.abs(c.number - number)
  return list.reduce<T | null>((best, c) => (best && distance(best) <= distance(c) ? best : c), null)
}

export type DialResult = { type: 'wait' } | { type: 'tune'; number: number } | { type: 'unknown' }

/** What the digits typed so far mean. `done` is Enter, or no digit for a while. */
export function readDial(typed: string, numbers: number[], done = false): DialResult {
  const digits = typed.replace(/^0+/, '')
  const width = Math.max(0, ...numbers.map((n) => String(n).length))
  const known = digits !== '' && numbers.includes(Number(digits))
  // 2 may be the start of 20 to 29, but 02 can only be 2. Wait for the rest of
  // a wrong number too, or 43 would be "no channel 4" and then channel 3.
  const couldGrow =
    typed.length < width && (!known || numbers.some((n) => String(n) !== digits && String(n).startsWith(digits)))
  if (couldGrow && !done) return { type: 'wait' }
  return known ? { type: 'tune', number: Number(digits) } : { type: 'unknown' }
}

const DIGIT_WAIT_MS = 1200
const LINGER_MS = 1200

export interface DialFace {
  /** The number as typed, with a dash for each digit that may still come. */
  text: string
  unknown: boolean
}

/** The typed channel number of a cable box: collects digits, then tunes. */
export function createDial({
  numbers,
  onTune,
  onFace,
}: {
  numbers: () => number[]
  onTune: (number: number) => void
  onFace: (face: DialFace | null) => void
}) {
  let typed = ''
  let settled = false
  let timer: ReturnType<typeof setTimeout> | undefined

  function after(ms: number, then: () => void) {
    clearTimeout(timer)
    timer = setTimeout(then, ms)
  }

  function read(done: boolean) {
    const all = numbers()
    const result = readDial(typed, all, done)
    if (result.type === 'wait') {
      const width = Math.max(...all.map((n) => String(n).length))
      onFace({ text: typed.padEnd(width, '-'), unknown: false })
      after(DIGIT_WAIT_MS, () => read(true))
      return
    }
    onFace({ text: typed, unknown: result.type === 'unknown' })
    typed = ''
    settled = true
    after(LINGER_MS, () => {
      settled = false
      onFace(null)
    })
    if (result.type === 'tune') onTune(result.number)
  }

  return {
    digit(d: string) {
      typed += d
      read(false)
    },
    /**
     * Tune to what's typed now. False when there is no number on screen. Enter
     * right after a number that has already tuned itself does nothing more.
     */
    enter(): boolean {
      if (typed === '') return settled
      read(true)
      return true
    },
    clear() {
      clearTimeout(timer)
      typed = ''
      settled = false
      onFace(null)
    },
  }
}
