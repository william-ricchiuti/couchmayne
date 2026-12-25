import { useEffect } from 'react'
import type { RefObject } from 'react'

/** Smallest scroll that shows a row, given its top and bottom inside the visible area. */
export function nearestScroll(scrollTop: number, viewHeight: number, headHeight: number, top: number, bottom: number): number {
  if (top < headHeight) return scrollTop + top - headHeight
  if (bottom > viewHeight) return scrollTop + Math.min(bottom - viewHeight, top - headHeight)
  return scrollTop
}

/**
 * Keep the tuned channel's row in sight, scrolling only `boxRef` and never the
 * page. If a row had keyboard focus, focus moves along with the channel, so
 * Enter doesn't jump back to the row that was left behind.
 */
export function useFollowTuned(boxRef: RefObject<HTMLElement>, rowSelector: string, ...deps: unknown[]): void {
  useEffect(() => {
    const box = boxRef.current
    const button = box?.querySelector<HTMLElement>('[aria-current="true"]')
    const row = button?.closest<HTMLElement>(rowSelector)
    if (!box || !button || !row) return
    const boxTop = box.getBoundingClientRect().top + box.clientTop
    const { top, bottom } = row.getBoundingClientRect()
    const head = box.querySelector<HTMLElement>('.guide-header, .epg-colhead')?.offsetHeight ?? 0
    box.scrollTop = nearestScroll(box.scrollTop, box.clientHeight, head, top - boxTop, bottom - boxTop)
    const focused = document.activeElement
    if (focused && box.contains(focused) && !row.contains(focused)) button.focus({ preventScroll: true })
  }, deps)
}
