// Every time of day on the page goes through here, so the header, the guide and
// search agree on 12 or 24 hours. Which one it is follows the viewer's locale.
type Locale = string | undefined

export function timeOfDay(sec: number, locale?: Locale): string {
  return new Date(sec * 1000).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
}

export function headerClock(sec: number, locale?: Locale): string {
  return new Date(sec * 1000)
    .toLocaleString(locale, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
    .toUpperCase()
}

/** "on now", "9:40 PM", or "Sat 9:40 PM" when it isn't today. */
export function airsAt(startSec: number, nowSec: number, locale?: Locale): string {
  if (startSec <= nowSec) return 'on now'
  const start = new Date(startSec * 1000)
  const time = timeOfDay(startSec, locale)
  if (start.toDateString() === new Date(nowSec * 1000).toDateString()) return time
  return `${start.toLocaleDateString(locale, { weekday: 'short' })} ${time}`
}
