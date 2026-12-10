import { SIGNAL_STILL_SETTINGS, type SignalStillTreatment } from './signal-still-canvas'

/**
 * Server-side twin of `paintSignalStill` for a static frame. `sample` is an
 * RGBA buffer already cropped and reduced to the treatment's pixel grid, so a
 * shared card shows the same low-pixel signal as the vote dialog, never the
 * clean generated source.
 */
export function rasterSignalStill(sample: Uint8Array, width: number, height: number, treatment: SignalStillTreatment): Uint8ClampedArray {
  if (sample.length !== width * height * 4) throw new Error('Signal still sample has the wrong size')
  const { bars, shift, alpha, noise = 0 } = SIGNAL_STILL_SETTINGS[treatment]
  const source = new Uint8ClampedArray(sample)
  if (noise) {
    let seed = 17
    for (let i = 0; i < source.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const grain = ((seed >>> 24) / 255 * 2 - 1) * noise
      for (let c = 0; c < 3; c++) source[i + c] = source[i + c] + grain
    }
  }
  const target = new Uint8ClampedArray(source)
  for (let i = 0; i < bars; i++) {
    const y = Math.floor(height * (.13 + i * .73 / bars))
    const x = Math.floor(width * (.09 + (i * 19 % 42) / 100))
    const span = Math.floor(width * (.36 + (i * 13 % 18) / 100))
    const rows = i % 3 === 0 ? 2 : 1
    const offset = (i % 2 ? -1 : 1) * shift
    for (let row = y; row < Math.min(height, y + rows); row++) {
      for (let col = x; col < x + span; col++) {
        const to = col + offset
        if (col >= width || to < 0 || to >= width) continue
        const from = (row * width + col) * 4
        const at = (row * width + to) * 4
        for (let c = 0; c < 4; c++) target[at + c] = source[from + c]
      }
    }
    const tint = i % 3 === 0 ? [227, 82, 5] : [8, 12, 32]
    if (y >= height) continue
    for (let col = Math.max(0, x + offset); col < Math.min(width, x + offset + span); col++) {
      const at = (y * width + col) * 4
      for (let c = 0; c < 3; c++) target[at + c] = target[at + c] * (1 - alpha) + tint[c] * alpha
    }
  }
  return target
}
