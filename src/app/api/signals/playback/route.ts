import { signalPlaybackSource } from '@/lib/signal-playback'
import { getSignalPlayback } from '@/lib/signal-playback-server'

export const runtime = 'nodejs'
export const maxDuration = 60

export async function GET(request: Request) {
  const source = signalPlaybackSource(new URL(request.url).searchParams.get('src') ?? '', process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')
  if (!source) return new Response('Signal video unavailable', { status: 400, headers: { 'Cache-Control': 'no-store' } })
  try {
    const url = await getSignalPlayback(source)
    return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'public, max-age=31536000, immutable' } })
  } catch {
    // A failed encoder/cache must never silently fall back to downloading the original.
    return new Response('Signal video is temporarily unavailable', { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' } })
  }
}
