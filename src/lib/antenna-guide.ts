import { ANTENNA } from './antenna-copy'

export type AntennaVariant = '01' | '02' | '03' | '04'

export type AntennaGuide = {
  title: string
  image: string
  imageAlt: string
  description: string
  note: string
}

const commonGuide: AntennaGuide = {
  title: ANTENNA.name,
  image: '/assets/device-landing/antennas/sector-world-v3.webp',
  imageAlt: 'A round Antenna fitted to the top right of a Multiverse Console.',
  description: 'Each type of Antenna picks up a different kind of signal from parallel worlds.',
  note: 'We’re still learning what comes through on this one.',
}

// Only populate a slot once the physical labels and its public copy are confirmed.
// The sample hardware shown on Devices does not determine a variant.
const published: Record<AntennaVariant, AntennaGuide | null> = {
  '01': null,
  '02': null,
  '03': null,
  '04': null,
}

export function antennaGuide(variant: string | string[] | undefined): AntennaGuide {
  if (variant === '01' || variant === '02' || variant === '03' || variant === '04') {
    return published[variant] ?? commonGuide
  }
  return commonGuide
}
