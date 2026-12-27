import { ANTENNA } from './antenna-copy'

type AntennaVariant = '01' | '02' | '03' | '04'
type AntennaGuide = {
  id: 'common' | AntennaVariant
  title: string
  category: string
  discovery: string | null
  source: string
  signal: string
  // A confirmed frame from this file's world. The shared card art is unrelated.
  worldScreenshot: { src: string; alt: string } | null
}

const commonGuide: AntennaGuide = {
  id: 'common',
  title: ANTENNA.name,
  category: 'Signal receiver',
  discovery: null,
  source: 'Parallel worlds',
  signal: 'Somewhere between two frequencies, the static begins to take shape.',
  worldScreenshot: null,
}

// The public variant is an editorial key, never a serial number or proof of ownership.
const variants: Record<AntennaVariant, AntennaGuide | null> = {
  '01': {
    id: '01',
    title: 'Thermal Antenna',
    category: 'Thermal imaging',
    discovery: null,
    source: 'Traces of heat',
    signal: 'Can we observe a world without seeing it? Something has left a warm trail.',
    worldScreenshot: null,
  },
  '02': {
    id: '02',
    title: 'Ocean Antenna',
    category: 'Water detection',
    discovery: null,
    source: 'Oceans and coastlines',
    signal: 'Water. Endless water. From different worlds, different planets, perhaps even different universes.',
    worldScreenshot: null,
  },
  '03': null,
  '04': null,
}

export function antennaGuide(variant: string | string[] | undefined): AntennaGuide {
  if (variant === '01' || variant === '02' || variant === '03' || variant === '04') {
    return variants[variant] ?? commonGuide
  }
  return commonGuide
}

export function isAntennaThread(id: string) {
  return typeof id === 'string' && antennaGuide(id).id === id
}

export function antennaPath(id: string) {
  const file = antennaGuide(id)
  return file.id === 'common' ? '/a' : '/a?v=' + file.id
}

// Match only the public object URLs issued by /api/comments/upload-image for this member.
export function validObservationImages(paths: unknown, storage: string | undefined, userId: string) {
  if (!Array.isArray(paths) || paths.length > 3) return false
  if (!paths.length) return true
  if (!storage) return false
  const prefix = storage.replace(/\/$/, '') + '/storage/v1/object/public/comment-images/' + userId + '/'
  return paths.every(path =>
    typeof path === 'string' && path.startsWith(prefix) &&
    /^\d+-[a-z0-9]{1,4}\.(?:png|jpg|webp)$/.test(path.slice(prefix.length))
  )
}
