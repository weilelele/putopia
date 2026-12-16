import type { ImageSourcePropType } from 'react-native'
import type { Family } from './store'

export type AntennaType = {
  key: Family
  name: string
  retail: boolean
  image: ImageSourcePropType
}

// Order: the four retail cap families, then WiFi. Images extracted from the
// hardware BOM (bom-antenna-v3.xlsx), mapped by STL name + Pantone color.
export const ANTENNA_TYPES: AntennaType[] = [
  { key: 'facet', name: 'Facet', retail: true, image: require('../assets/antennas/facet.png') },
  { key: 'sector', name: 'Sector', retail: true, image: require('../assets/antennas/sector.png') },
  { key: 'quadrant', name: 'Quadrant', retail: true, image: require('../assets/antennas/quadrant.png') },
  { key: 'paradox', name: 'Paradox', retail: true, image: require('../assets/antennas/paradox.png') },
  { key: 'wifi', name: 'WiFi', retail: false, image: require('../assets/antennas/wifi.png') },
]

export const typeOf = (key: Family): AntennaType =>
  ANTENNA_TYPES.find((t) => t.key === key) ?? ANTENNA_TYPES[0]
