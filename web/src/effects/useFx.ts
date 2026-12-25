import { useEffect, useRef } from 'react'
import { NoiseSource, tileNoise } from './noise'

/** About 20 pictures a second: as fuzzy as 60, for a third of the work. */
const FRAME_MS = 50
/** Two full-screen flashes a second at most, however fast someone surfs. */
const BURST_GAP_MS = 500
const BURST_MS = 280

/**
 * Grain + tracking-band noise on a canvas while `active` is true.
 * The canvas element has a fixed internal resolution (set via attributes) and
 * is scaled by CSS; noise doesn't need to match the source resolution.
 * Browsers stop calling requestAnimationFrame in a hidden tab, so this rests there too.
 */
export function useNoise(canvasRef: React.RefObject<HTMLCanvasElement | null>, active: boolean): void {
  useEffect(() => {
    if (!active) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const w = canvas.width
    const h = canvas.height
    const grain = new NoiseSource(96)
    const tracking = new NoiseSource(128)
    let raf = 0
    let lastJump = 0
    let lastDraw = -Infinity
    let bandOffset = 0

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      if (now - lastDraw < FRAME_MS) return
      lastDraw = now
      const bandH = Math.max(4, Math.floor(h * 0.1))
      if (now - lastJump > 1200) {
        lastJump = now
        bandOffset = Math.floor(Math.random() * 3) * Math.floor(h * 0.04)
      }

      ctx.clearRect(0, 0, w, h)

      // Film grain.
      grain.randomize()
      tileNoise(ctx, grain, w, h, 0.06)

      // Tracking band near the bottom, occasionally jumping.
      tracking.randomize()
      const bandY = h - bandH - bandOffset
      ctx.save()
      ctx.globalAlpha = 0.45
      ctx.drawImage(tracking.canvas, 0, bandY, w, bandH)
      ctx.restore()
    }

    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      ctx.clearRect(0, 0, w, h)
    }
  }, [active, canvasRef])
}

/**
 * Full-frame static burst when `channelId` changes to another channel, fading over
 * ~280ms. The channel-change transition regardless of picture mode.
 */
export function useStaticBurst(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  channelId: string | null,
  enabled: boolean,
): void {
  const last = useRef(channelId)
  const lastBurst = useRef(-Infinity)
  const raf = useRef(0)

  useEffect(() => {
    if (!channelId || channelId === last.current) return
    const first = last.current === null
    last.current = channelId
    const start = performance.now()
    if (first || !enabled || start - lastBurst.current < BURST_GAP_MS) return
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    lastBurst.current = start

    const w = canvas.width
    const h = canvas.height
    const noise = new NoiseSource(128)

    const loop = (now: number) => {
      const p = 1 - (now - start) / BURST_MS
      ctx.clearRect(0, 0, w, h)
      if (p <= 0) return
      noise.randomize()
      tileNoise(ctx, noise, w, h, Math.min(1, p * 1.6))
      raf.current = requestAnimationFrame(loop)
    }
    raf.current = requestAnimationFrame(loop)
  }, [channelId, enabled, canvasRef])

  // Only on leaving: a burst cut short by the next channel would freeze on screen.
  useEffect(() => () => cancelAnimationFrame(raf.current), [])
}
