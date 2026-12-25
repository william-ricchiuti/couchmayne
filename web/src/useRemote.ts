import { useEffect, useMemo, useRef, useState } from 'react'
import { createDial, createRepeatLimit, keyAction } from './keys'
import type { DialFace } from './keys'

interface Remote {
  /** Every channel number that can be tuned, listed on screen or not. */
  numbers: number[]
  onTune: (number: number) => void
  onSurf: (step: -1 | 1) => void
  onFavorite: () => void
  onSearch: () => void
  onEscape: () => void
  /** Enter with no number typed and no button focused. */
  onEnter: () => void
}

/** The keyboard as a remote control. Returns the channel number being typed. */
export function useRemote(remote: Remote): DialFace | null {
  const [face, setFace] = useState<DialFace | null>(null)
  // The listener stays put while the page redraws, or a half-typed number would be lost.
  const latest = useRef(remote)
  latest.current = remote

  const dial = useMemo(
    () =>
      createDial({
        numbers: () => latest.current.numbers,
        onTune: (n) => latest.current.onTune(n),
        onFace: setFace,
      }),
    [],
  )

  useEffect(() => {
    const allowSurf = createRepeatLimit()
    const onKey = (e: KeyboardEvent) => {
      const action = keyAction(e)
      if (!action || latest.current.numbers.length === 0) return
      if (action.type === 'surf') {
        e.preventDefault()
        dial.clear()
        if (allowSurf(e.repeat, performance.now())) latest.current.onSurf(action.step)
        return
      }
      if (e.repeat && action.type !== 'enter') return
      switch (action.type) {
        case 'digit':
          dial.digit(action.digit)
          break
        case 'enter':
          // Otherwise Enter would also press whatever button has focus.
          if (dial.enter()) e.preventDefault()
          else if (!e.repeat && !(e.target instanceof Element && e.target.closest('button, a, input, video'))) latest.current.onEnter()
          break
        case 'favorite':
          latest.current.onFavorite()
          break
        case 'search':
          e.preventDefault()
          dial.clear()
          latest.current.onSearch()
          break
        case 'escape':
          dial.clear()
          latest.current.onEscape()
      }
    }
    window.addEventListener('keydown', onKey)
    // A half-typed number must not take over from a channel picked by mouse.
    window.addEventListener('click', dial.clear)
    return () => {
      window.removeEventListener('click', dial.clear)
      window.removeEventListener('keydown', onKey)
      dial.clear()
    }
  }, [dial])

  return face
}
