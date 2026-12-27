// Shared by the proxy, the admin selector and landing analytics. Only these
// public, same-site routes are valid. Neither the QR nor the DB supplies a URL.
export const CARD_DESTINATIONS = [
  { id: 'welcome', label: 'Welcome', path: '/welcome' },
  { id: 'archive', label: 'Antenna Archive', path: '/a' },
  { id: 'worlds', label: 'Worlds', path: '/worlds' },
  { id: 'intel', label: 'Intel', path: '/intel' },
  { id: 'devices', label: 'Devices', path: '/devices' },
  { id: 'install', label: 'Install', path: '/install' },
] as const

export function cardDestination(value: unknown) {
  return CARD_DESTINATIONS.find(item => item.id === value)
}

export function cardLanding(pathname: string, params: URLSearchParams) {
  const from = params.getAll('from')
  if (from.length !== 1 || from[0] !== 'antenna-card') return
  return CARD_DESTINATIONS.find(item => item.path === pathname)?.id
}

export function cardRedirect(value: unknown, params: URLSearchParams) {
  const target = cardDestination(value)
  if (!target || target.id === 'welcome') return null
  const query = new URLSearchParams({ from: 'antenna-card' })
  if (params.get('source') === 'ios_app') {
    query.set('source', 'ios_app')
    if (params.get('launch') === 'cold') query.set('launch', 'cold')
  }
  return target.path + '?' + query.toString()
}
