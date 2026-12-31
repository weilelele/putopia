// Only the shared printed card is an App entry. NFC links remain web files.
export const ANTENNA_CARD_URL = 'https://www.multiverseco.org/welcome?from=antenna-card'
const ARCHIVE_CARD_URL = 'https://www.multiverseco.org/a?from=card'

export function antennaCardRoute(url: string | null) {
  // Resolve the printed URL on the site on every open, including cold launches.
  if (url === ANTENNA_CARD_URL) return '/welcome?from=antenna-card&source=ios_app'
  return url === ARCHIVE_CARD_URL ? '/a?from=card&source=ios_app' : null
}
