import sharp from 'sharp'
import { createAdminClient } from '@/lib/supabase/server'
import { getReleasedSearchAssets } from '@/lib/dreamcatcher-search-previews'

export const runtime = 'nodejs'
const headers = { 'Cache-Control': 'no-store' }

export async function GET(_request: Request, { params }: { params: Promise<{ roundId: string; slot: string }> }) {
  const { roundId, slot } = await params
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(roundId) || !/^[0-3]$/.test(slot)) {
    return new Response(null, { status: 404, headers })
  }
  try {
    const admin = createAdminClient()
    const assets = await getReleasedSearchAssets(roundId, admin)
    const assetId = assets[Number(slot)]?.assetId
    if (!assetId || !/^vid_[a-f0-9]{12}$/.test(assetId)) return new Response(null, { status: 404, headers })
    const { data, error } = await admin.storage.from('signal-assets').download(`worldlab/${assetId}/still.webp`)
    if (error || !data) return new Response(null, { status: 404, headers })
    const still = await sharp(Buffer.from(await data.arrayBuffer()))
      .resize(48, 36, { fit: 'cover' }).blur(1.2).webp({ quality: 55 }).toBuffer()
    return new Response(new Uint8Array(still), {
      headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=300' },
    })
  } catch {
    return new Response(null, { status: 503, headers })
  }
}
