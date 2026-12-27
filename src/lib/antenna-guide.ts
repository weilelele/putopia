import { ANTENNA } from './antenna-copy'

type AntennaVariant = '01' | '02' | '03' | '04'

// Only published, Voyager-submitted photos belong here. Concept art is never an observation.
type Observation = {
  photo: string
  alt: string
  voyager: string
}

type AntennaGuide = {
  title: string
  discovery: string
  signal: string
  observations: readonly Observation[]
}

const commonGuide: AntennaGuide = {
  title: ANTENNA.name,
  discovery: 'Where this Antenna was found is still unknown.',
  signal: 'Each type of Antenna picks up different signals from parallel worlds. We’re still learning what comes through on this one.',
  observations: [],
}

// The public variant is an editorial key, never a serial number or proof of ownership.
// Discovery stories are for preview until approved. Keep the physical label mapping separate.
const variants: Record<AntennaVariant, AntennaGuide | null> = {
  '01': {
    title: 'Thermal Antenna',
    discovery: 'We found it in an observation room where the heat had been off for years. One chair was still warm.',
    signal: 'This Antenna may let us observe worlds through the heat things leave behind, even in total darkness.',
    observations: [],
  },
  '02': {
    title: 'Ocean Antenna',
    discovery: 'We found it at the top of a lighthouse, hundreds of miles inland.',
    signal: 'Water. Endless water. It seems to come from different worlds, different planets, perhaps even different universes.',
    observations: [],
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
