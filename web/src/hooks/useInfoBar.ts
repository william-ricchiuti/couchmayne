import { useCallback, useEffect, useRef, useState } from 'react'

const SHOW_MS = 4000

/** The info bar: up for a few seconds on tuning, on any touch, and on the I key. */
export function useInfoBar(channelId: string | null) {
  const [visible, setVisible] = useState(true)
  const visibleRef = useRef(true)
  const timer = useRef<number | undefined>(undefined)

  const set = useCallback((v: boolean) => {
    visibleRef.current = v
    setVisible(v)
  }, [])

  const show = useCallback(() => {
    set(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => set(false), SHOW_MS)
  }, [set])

  useEffect(() => {
    show()
    return () => window.clearTimeout(timer.current)
  }, [channelId, show])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== 'i') return
      if (visibleRef.current) set(false)
      else show()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [set, show])

  return { visible, show }
}
