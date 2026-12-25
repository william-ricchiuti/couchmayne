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

/** Set the TV to the volume it was left at, and remember changes. Returns the clean-up. */
export function rememberVolume(video: HTMLVideoElement): () => void {
  try {
    const saved = parseVolume(localStorage.getItem(VOLUME_KEY))
    if (saved) {
      video.volume = saved.level
      video.muted = saved.muted
    }
  } catch {
    /* storage blocked */
  }
  const save = () => {
    try {
      localStorage.setItem(VOLUME_KEY, JSON.stringify({ level: video.volume, muted: video.muted }))
    } catch {
      /* storage blocked */
    }
  }
  video.addEventListener('volumechange', save)
  return () => video.removeEventListener('volumechange', save)
}
