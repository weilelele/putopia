import { describe, expect, it } from 'vitest'
import { antennaGuide } from './antenna-guide'

describe('Antenna guide', () => {
  it('keeps a shared link independent of the label and the entry point', () => {
    const shared = antennaGuide(undefined)
    expect(shared.title).toBe('Antenna')
    for (const unknown of ['', '00', '1', '05', '__proto__', 'constructor', ['01', '02']]) {
      expect(antennaGuide(unknown)).toEqual(shared)
    }
  })

  it.each(['01', '02', '03', '04'])('uses the common guide until %s is published', variant => {
    expect(antennaGuide(variant)).toEqual(antennaGuide(undefined))
  })
})
