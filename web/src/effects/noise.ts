// Canvas noise primitives used by the CRT/VHS effect layers.
// These draw their *own* pixels (never read the <video>), so they are
// CORS-safe and work regardless of the source's CORS headers.

export class NoiseSource {
  readonly canvas: HTMLCanvasElement
  readonly size: number
  private img: ImageData
  private ctx: CanvasRenderingContext2D

  constructor(size = 128) {
    this.size = size
    this.canvas = document.createElement('canvas')
    this.canvas.width = size
    this.canvas.height = size
    const ctx = this.canvas.getContext('2d')
    if (!ctx) throw new Error('2d canvas unsupported')
    this.ctx = ctx
    this.img = this.ctx.createImageData(size, size)
  }

  /** Refill the tile with fresh random grayscale noise. */
  randomize(alpha = 255): void {
    const d = this.img.data
    for (let i = 0; i < d.length; i += 4) {
      const v = (Math.random() * 256) | 0
      d[i] = v
      d[i + 1] = v
      d[i + 2] = v
      d[i + 3] = alpha
    }
    this.ctx.putImageData(this.img, 0, 0)
  }
}

/** Tile a noise source across a canvas region at a given opacity. */
export function tileNoise(
  ctx: CanvasRenderingContext2D,
  source: NoiseSource,
  w: number,
  h: number,
  alpha: number,
): void {
  ctx.save()
  ctx.globalAlpha = alpha
  const s = source.size
  for (let y = 0; y < h; y += s) {
    for (let x = 0; x < w; x += s) {
      ctx.drawImage(source.canvas, x, y, s, s)
    }
  }
  ctx.restore()
}
