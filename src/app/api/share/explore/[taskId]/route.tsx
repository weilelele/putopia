import { loadExploreShareCard, renderExploreShareImage } from '@/lib/explore-share-image'
import { parseShareFormat } from '@/lib/explore-share-card'

export const runtime = 'nodejs'

/** Share card for one published Explore round: ?format=og (default) | post | story. */
export async function GET(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  const { taskId } = await params
  const url = new URL(request.url)
  const format = parseShareFormat(url.searchParams.get('format'))
  const card = await loadExploreShareCard(taskId).catch(() => null)
  const response = await renderExploreShareImage(card, format, url.origin)
  if (url.searchParams.has('download')) {
    response.headers.set('Content-Disposition', `attachment; filename="explore-${taskId.slice(0, 8)}-${format}.png"`)
  }
  return response
}
