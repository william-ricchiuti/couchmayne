import { useCallback, useEffect, useRef, useState } from 'react'

const CLICK_KEY = 'couchmayne-tuner-click'

// One for the whole page: browsers allow only a handful at a time.
let shared: AudioContext | null = null

function audioContext(): AudioContext | null {
  const AC: typeof AudioContext | undefined =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return null
  if (!shared) shared = new AC()
  if (shared.state === 'suspended') void shared.resume()
  return shared
}

/** A short "tuner click" (square blip + noise burst) via Web Audio. No asset file. */
function playClick(level: number): void {
  try {
    const ctx = audioContext()
    if (!ctx) return
    const out = ctx.createGain()
    out.gain.value = level
    out.connect(ctx.destination)

    const t = ctx.currentTime

    // Square-wave blip that drops in pitch (the "clunk").
    const osc = ctx.createOscillator()
    const oscGain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(1400, t)
    osc.frequency.exponentialRampToValueAtTime(280, t + 0.06)
    oscGain.gain.setValueAtTime(0.12, t)
    oscGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09)
    osc.connect(oscGain)
    oscGain.connect(out)
    osc.start(t)
    osc.stop(t + 0.1)

    // Short noise burst (the "static click").
    const dur = 0.07
    const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * dur)), ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const noiseGain = ctx.createGain()
    noiseGain.gain.setValueAtTime(0.1, t)
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(noiseGain)
    noiseGain.connect(out)
    src.start(t)
  } catch {
    /* audio unavailable, ignore */
  }
}

/** Clicks when `channelId` changes to another channel, at the TV's own volume. */
export function useTunerSound(
  channelId: string | null,
  videoRef: React.RefObject<HTMLVideoElement | null>,
) {
  const [clickOn, setClickOn] = useState<boolean>(() => {
    try {
      return localStorage.getItem(CLICK_KEY) !== '0'
    } catch {
      return true
    }
  })
  const last = useRef(channelId)

  useEffect(() => {
    if (!channelId || channelId === last.current) return
    const first = last.current === null
    last.current = channelId
    const video = videoRef.current
    if (first || !clickOn || !video || video.muted || video.volume === 0) return
    playClick(video.volume)
  }, [channelId, clickOn, videoRef])

  const toggleClick = useCallback(() => {
    const next = !clickOn
    setClickOn(next)
    try {
      localStorage.setItem(CLICK_KEY, next ? '1' : '0')
    } catch {
      /* storage blocked */
    }
  }, [clickOn])

  return { clickOn, toggleClick }
}
