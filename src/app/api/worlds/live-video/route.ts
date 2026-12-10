import { getDreamcatcherLiveVideoLibrary } from '@/lib/dreamcatcher-live-source'

export async function GET() {
  try {
    const library = await getDreamcatcherLiveVideoLibrary()
    return Response.json(library, { headers: { 'Cache-Control': 'private, max-age=60' } })
  } catch {
    console.warn('[worlds/live] Console state video library unavailable')
    return Response.json(null, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
