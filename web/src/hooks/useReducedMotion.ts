import { useEffect, useState } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'
const query = () => (typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null)

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => query()?.matches ?? false)
  useEffect(() => {
    const q = query()
    if (!q) return
    const onChange = () => setReduced(q.matches)
    q.addEventListener('change', onChange)
    return () => q.removeEventListener('change', onChange)
  }, [])
  return reduced
}
