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
  discovery: string | null
  signal: string
  observations: readonly Observation[]
}

const commonGuide: AntennaGuide = {
  title: ANTENNA.name,
  discovery: null,
  signal: 'Each type of Antenna picks up different signals from parallel worlds. We’re still learning what comes through on this one.',
  observations: [],
}

// The public variant is an editorial key, never a serial number or proof of ownership.
// Leave discovery sites undisclosed until the Collective releases them.
const variants: Record<AntennaVariant, AntennaGuide | null> = {
  '01': {
    title: 'Thermal Antenna',
    discovery: null,
    signal: 'Could we observe a world without seeing it? This Antenna may let us follow the traces of heat left behind.',
    observations: [],
  },
  '02': {
    title: 'Ocean Antenna',
    discovery: null,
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
