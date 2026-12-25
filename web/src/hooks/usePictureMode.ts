import { useCallback, useState } from 'react'

export type PictureMode = 'off' | 'crt' | 'vhs' | 'crt-vhs'

export const PICTURE_NAMES: Record<PictureMode, string> = {
  off: 'Clean',
  crt: 'CRT',
  vhs: 'VHS',
  'crt-vhs': 'CRT + VHS',
}

const PICTURE_KEY = 'couchmayne-picture'
const MODES: PictureMode[] = ['off', 'crt', 'vhs', 'crt-vhs']

function isPictureMode(v: string | null): v is PictureMode {
  return v === 'off' || v === 'crt' || v === 'vhs' || v === 'crt-vhs'
}

export function usePictureMode() {
  const [mode, setModeState] = useState<PictureMode>(() => {
    try {
      const v = localStorage.getItem(PICTURE_KEY)
      if (isPictureMode(v)) return v
    } catch {
      /* storage blocked */
    }
    return 'off'
  })

  const setMode = useCallback((m: PictureMode) => {
    setModeState(m)
    try {
      localStorage.setItem(PICTURE_KEY, m)
    } catch {
      /* storage blocked */
    }
  }, [])

  const cycle = useCallback(() => {
    setMode(MODES[(MODES.indexOf(mode) + 1) % MODES.length])
  }, [mode, setMode])

  return { mode, setMode, cycle }
}

export function useOsd() {
  const OSD_KEY = 'couchmayne-osd'
  const [osd, setOsdState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(OSD_KEY) === '1'
    } catch {
      return false
    }
  })

  const toggle = useCallback(() => {
    setOsdState((v) => {
      try {
        localStorage.setItem(OSD_KEY, v ? '0' : '1')
      } catch {
        /* storage blocked */
      }
      return !v
    })
  }, [])

  return { osd, toggle }
}
