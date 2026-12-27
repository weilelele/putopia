// Only the shared card is a Universal Link. NFC taps keep opening the web archive.
export const dynamic = 'force-static'

export function GET() {
  return Response.json({
    applinks: {
      details: [{
        appIDs: ['UT6KL9Y9X6.org.multiversecollective.app'],
        components: [
          { '/': '/welcome', '?': { from: 'antenna-card' } },
          { '/': '/a', '?': { from: 'card' } },
        ],
      }],
    },
  })
}
