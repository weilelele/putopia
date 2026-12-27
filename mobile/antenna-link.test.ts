import { expect, it } from 'vitest'
import { antennaCardRoute } from './antenna-link'

it('opens the card in the app without capturing NFC, sign-in links or other hosts', () => {
  const url = 'https://www.multiverseco.org/welcome?from=antenna-card'
  expect(antennaCardRoute(url)).toBe('/welcome?from=antenna-card&source=ios_app')
  expect(antennaCardRoute('https://www.multiverseco.org/a?from=card')).toBe('/a?from=card&source=ios_app')
  for (const other of [
    'https://www.multiverseco.org/welcome', 'https://www.multiverseco.org/welcome?source=pwa',
    'https://www.multiverseco.org/welcome?from=other', 'https://www.multiverseco.org.example/welcome?from=antenna-card',
    null, 'https://www.multiverseco.org/a?v=01', 'https://www.multiverseco.org/login',
    'https://www.multiverseco.org.example/a?from=card', 'multiverse://a?from=card',
    url + '&next=https://example.org', url.replace('https:', 'http:'),
  ]) expect(antennaCardRoute(other)).toBeNull()
})
