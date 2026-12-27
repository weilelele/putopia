import { expect, it } from 'vitest'
import { antennaCardRoute } from './antenna-link'

it('opens the card in the app without capturing NFC, sign-in links or other hosts', () => {
  const url = 'https://www.multiverseco.org/a?from=card'
  expect(antennaCardRoute(url)).toBe('/a?from=card&source=ios_app')
  for (const other of [
    null, 'https://www.multiverseco.org/a?v=01', 'https://www.multiverseco.org/login',
    'https://www.multiverseco.org.example/a?from=card', 'multiverse://a?from=card',
    url + '&next=https://example.org', url.replace('https:', 'http:'),
  ]) expect(antennaCardRoute(other)).toBeNull()
})
