import { store, stored } from './storage'

const VOLUME_KEY = 'couchmayne-volume'

export interface Volume {
  level: number
  muted: boolean
}

export function parseVolume(raw: string | null): Volume | null {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<Volume> | null
    if (typeof v?.level !== 'number' || !(v.level >= 0 && v.level <= 1)) return null
    return { level: v.level, muted: v.muted === true }
  } catch {
    return null
  }
}

/** The last volume on this page, for when storage is blocked: the guide view takes the TV away. */
let latest: Volume | null = null

/** Set the TV to the volume it was left at, and remember changes. Returns the clean-up. */
export function rememberVolume(video: HTMLVideoElement): () => void {
  const saved = parseVolume(stored(VOLUME_KEY)) ?? latest
  if (saved) {
    video.volume = saved.level
    video.muted = saved.muted
  }
  const save = () => {
    latest = { level: video.volume, muted: video.muted }
    store(VOLUME_KEY, JSON.stringify(latest))
  }
  video.addEventListener('volumechange', save)
  return () => video.removeEventListener('volumechange', save)
}
