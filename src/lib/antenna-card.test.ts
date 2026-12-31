import { expect, it } from 'vitest'
import { CARD_DESTINATIONS, cardLanding, cardRedirect } from './antenna-card'
import { allowsUnregisteredViewer } from './access-policy'

const printed = new URL('https://www.multiverseco.org/welcome?from=antenna-card')

it('recognizes the printed card separately from welcome, installation and NFC visits', () => {
  expect(cardLanding(printed.pathname, printed.searchParams)).toBe('welcome')
  for (const path of ['/welcome', '/welcome?source=pwa', '/welcome?from=antenna-card&from=other',
    '/a?v=01', '/a?v=02', '/a?from=card', '/login?from=antenna-card']) {
    const url = new URL(path, printed)
    expect(cardLanding(url.pathname, url.searchParams)).toBeUndefined()
  }
})

it('leaves welcome in place when reset, offline or given an unknown destination', () => {
  for (const value of ['welcome', null, undefined, 'toString', '/admin', '//example.org', 'https://example.org']) {
    expect(cardRedirect(value, printed.searchParams)).toBeNull()
  }
})

it('only targets public pages, preserving the marker and dropping injected parameters', () => {
  const params = new URLSearchParams('from=antenna-card&next=https://example.org&v=01&launch=cold')
  for (const target of CARD_DESTINATIONS.slice(1)) {
    const path = cardRedirect(target.id, params)
    expect(path).toBe(target.path + '?from=antenna-card')
    expect(allowsUnregisteredViewer(target.path)).toBe(true)
    expect(cardLanding(target.path, new URL(path!, printed).searchParams)).toBe(target.id)
  }
})

it('keeps the iOS launch context when the archive is selected', () => {
  const params = new URLSearchParams('from=antenna-card&source=ios_app&launch=cold')
  expect(cardRedirect('archive', params)).toBe('/a?from=antenna-card&source=ios_app&launch=cold')
})
