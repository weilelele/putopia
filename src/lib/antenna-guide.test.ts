import { describe, expect, it } from 'vitest'
import { antennaGuide, antennaPath, isAntennaThread, validObservationImages } from './antenna-guide'

describe('Antenna archive', () => {
  it('keeps a single common file for unknown, repeated and reserved variants', () => {
    const shared = antennaGuide(undefined)
    expect(shared.title).toBe('Antenna')
    for (const key of ['', '00', '1', '03', '04', '05', '__proto__', 'constructor', ['01', '02']]) {
      expect(antennaGuide(key)).toBe(shared)
      if (typeof key === 'string') expect(isAntennaThread(key)).toBe(false)
    }
  })

  it('leaves the world image unset until screenshots are supplied, including the card fallback', () => {
    for (const id of [undefined, '01', '02', '03', '04', 'unknown']) {
      expect(antennaGuide(id).worldScreenshot).toBeNull()
    }
  })

  it('keeps separate logs and login return paths without disclosing discovery sites', () => {
    expect(antennaGuide('01').source).toContain('heat')
    expect(antennaGuide('02').signal).toContain('water')
    for (const id of ['common', '01', '02']) {
      expect(antennaGuide(id)).toMatchObject({ id, discovery: null })
      expect(isAntennaThread(id)).toBe(true)
      expect(antennaPath(id)).toBe(id === 'common' ? '/a' : '/a?v=' + id)
    }
    expect(antennaPath('03')).toBe('/a')
  })

  it('accepts text alone or up to three photos uploaded by this account', () => {
    const origin = 'https://storage.example.org'
    const photo = origin + '/storage/v1/object/public/comment-images/user/944414949-x3p6.jpg'
    const valid = (paths: unknown) => validObservationImages(paths, origin, 'user')
    expect(valid([])).toBe(true)
    expect(valid([photo])).toBe(true)
    expect(valid([photo, photo, photo, photo])).toBe(false)
    expect(valid([photo.replace('/user/', '/someone/'), photo])).toBe(false)
    expect(valid([photo.replace('9444', '../9444')])).toBe(false)
    expect(valid(['https://elsewhere.example/img.png'])).toBe(false)
    expect(valid([null])).toBe(false)
  })
})
