import { describe, expect, it } from 'vitest'
import { antennaGuide } from './antenna-guide'

describe('Antenna guide', () => {
  it('keeps the common guide for unknown, repeated and reserved variants', () => {
    const shared = antennaGuide(undefined)
    expect(shared.title).toBe('Antenna')
    for (const key of ['', '00', '1', '03', '04', '05', '__proto__', 'constructor', ['01', '02']]) {
      expect(antennaGuide(key)).toBe(shared)
    }
  })

  it('keeps signals and photos separate without disclosing discovery sites', () => {
    const thermal = antennaGuide('01')
    const ocean = antennaGuide('02')
    expect(thermal.signal).toContain('heat')
    expect(ocean.signal).toContain('water')
    expect(thermal.observations).not.toBe(ocean.observations)
    for (const variant of [undefined, '01', '02', '03', '04']) {
      expect(antennaGuide(variant).discovery).toBeNull()
      expect(antennaGuide(variant).observations).toEqual([])
    }
  })
})
