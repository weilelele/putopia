import { describe, expect, it } from 'vitest'
import { rasterSignalStill } from './signal-still-raster'

describe('rasterSignalStill', () => {
  it('keeps the grid size and is deterministic', () => {
    const size = 104
    const sample = new Uint8Array(size * size * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 7) % 256))
    const a = rasterSignalStill(sample, size, size, 'vote')
    const b = rasterSignalStill(sample, size, size, 'vote')
    expect(a.length).toBe(sample.length)
    expect(a).toEqual(b)
    expect(a).not.toEqual(new Uint8ClampedArray(sample))
  })

  it('rejects a mismatched buffer', () => {
    expect(() => rasterSignalStill(new Uint8Array(10), 4, 4, 'vote')).toThrow()
  })
})
