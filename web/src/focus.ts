import { useEffect } from 'react'

/** Put keyboard focus on the tuned channel's row, or on the TV if a filter hides that row. */
export function focusTuned(): void {
  const row = document.querySelector<HTMLElement>('main [aria-current="true"]')
  ;(row ?? document.getElementById('tv'))?.focus({ preventScroll: true })
}

/**
 * GO LIVE, the power button and a star in "favorites only" are gone once
 * pressed, and the browser then drops focus to the top of the page. This moves
 * it somewhere close by instead.
 */
export function useKeepFocus(): void {
  useEffect(() => {
    let focused: Element | null = null
    const onFocus = (e: FocusEvent) => {
      focused = e.target as Element
    }
    // A mouse press takes focus away on purpose; it comes back in onFocus if it lands on something.
    const onPointer = () => {
      focused = null
    }
    const observer = new MutationObserver((changes) => {
      if (!focused || focused.isConnected) return
      const lost = focused
      focused = null
      if (document.activeElement && document.activeElement !== document.body) return
      const gone = changes.find((c) => Array.from(c.removedNodes).some((n) => n.contains(lost)))
      const nextStar =
        lost.matches('.star') &&
        [gone?.nextSibling, gone?.previousSibling]
          .map((n) => (n instanceof Element ? n.querySelector<HTMLElement>('.star') : null))
          .find(Boolean)
      if (nextStar) nextStar.focus()
      else if (gone && (gone.target as Element).closest('.player')) {
        document.getElementById('tv')?.focus({ preventScroll: true })
      } else focusTuned()
    })
    document.addEventListener('focusin', onFocus)
    document.addEventListener('pointerdown', onPointer)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      document.removeEventListener('focusin', onFocus)
      document.removeEventListener('pointerdown', onPointer)
      observer.disconnect()
    }
  }, [])
}
