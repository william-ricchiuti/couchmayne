import { useCallback, useRef } from 'react'

/** A short "tuner click" (square blip + noise burst) via Web Audio. No asset file. */
export function useTunerSound() {
  const ctxRef = useRef<AudioContext | null>(null)

  return useCallback(() => {
    try {
      const AC: typeof AudioContext | undefined =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      if (!ctxRef.current) ctxRef.current = new AC()
      const ctx = ctxRef.current
      if (ctx.state === 'suspended') void ctx.resume()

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
      oscGain.connect(ctx.destination)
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
      noiseGain.connect(ctx.destination)
      src.start(t)
    } catch {
      /* audio unavailable — ignore */
    }
  }, [])
}
