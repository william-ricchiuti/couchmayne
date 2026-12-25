import { useCallback, useState } from 'react'
import { store, stored } from '../storage'

export type PictureMode = 'off' | 'crt' | 'vhs' | 'crt-vhs'

export const PICTURE_NAMES: Record<PictureMode, string> = {
  off: 'Clean',
  crt: 'CRT',
  vhs: 'VHS',
  'crt-vhs': 'CRT + VHS',
}

const PICTURE_KEY = 'couchmayne-picture'
const OSD_KEY = 'couchmayne-osd'
const MODES: PictureMode[] = ['off', 'crt', 'vhs', 'crt-vhs']

export function usePictureMode() {
  const [mode, setMode] = useState<PictureMode>(() => {
    const saved = stored(PICTURE_KEY)
    return MODES.find((m) => m === saved) ?? 'off'
  })

  const cycle = useCallback(() => {
    const next = MODES[(MODES.indexOf(mode) + 1) % MODES.length]
    setMode(next)
    store(PICTURE_KEY, next)
  }, [mode])

  return { mode, cycle }
}

export function useOsd() {
  const [osd, setOsd] = useState(() => stored(OSD_KEY) === '1')

  const toggle = useCallback(() => {
    setOsd((v) => {
      store(OSD_KEY, v ? '0' : '1')
      return !v
    })
  }, [])

  return { osd, toggle }
}
