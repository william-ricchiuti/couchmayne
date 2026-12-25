import { useCallback, useEffect, useRef, useState } from 'react'
import type { Airing } from '../playback'
import { createPlayerControl, type PlayerControl, type PlayerStatus } from '../player-control'
import { rememberVolume } from '../player-volume'

const OFF: PlayerStatus = { phase: 'idle', badge: 'none' }

/** Keeps the <video> on the given airing. The element must stay mounted throughout. */
export function usePlayback(videoRef: React.RefObject<HTMLVideoElement | null>, airing: Airing | null) {
  const control = useRef<PlayerControl | null>(null)
  const [status, setStatus] = useState<PlayerStatus>(OFF)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const forget = rememberVolume(video)
    const c = createPlayerControl(video, { page: document, network: window }, setStatus)
    control.current = c
    return () => {
      control.current = null
      c.destroy()
      forget()
    }
  }, [videoRef])

  // `airing` is a new object every clock tick; its key only changes with the programme.
  const key = airing?.key ?? null
  useEffect(() => {
    control.current?.tune(airing)
  }, [key])

  const goLive = useCallback(() => control.current?.goLive(), [])
  const startOver = useCallback(() => control.current?.startOver(), [])
  return { ...status, goLive, startOver }
}
