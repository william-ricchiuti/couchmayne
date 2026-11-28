import { useEffect, useRef } from 'react'
import { NoiseSource, tileNoise } from './noise'

/**
 * Grain + tracking-band noise on a canvas while `active` is true.
 * The canvas element has a fixed internal resolution (set via attributes) and
 * is scaled by CSS; noise doesn't need to match the source resolution.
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
    let bandOffset = 0

    const loop = (now: number) => {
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

      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [active, canvasRef])
}

/**
 * Full-frame static burst on `burstKey` change (skips the first run), fading
 * over ~280ms. Used as the channel-change transition regardless of picture mode.
 */
export function useStaticBurst(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  burstKey: string | null,
): void {
  const first = useRef(true)

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const w = canvas.width
    const h = canvas.height
    const noise = new NoiseSource(128)
    let raf = 0
    const start = performance.now()
    const dur = 280

    const loop = (now: number) => {
      const p = 1 - (now - start) / dur
      if (p <= 0) {
        ctx.clearRect(0, 0, w, h)
        return
      }
      noise.randomize()
      ctx.clearRect(0, 0, w, h)
      tileNoise(ctx, noise, w, h, Math.min(1, p * 1.6))
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [burstKey])
}
