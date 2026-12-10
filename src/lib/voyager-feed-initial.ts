import 'server-only'
import { getVoyagerFeed } from '@/lib/actions/voyager-feed'
import type { FeedSnapshot } from '@/lib/feed-page-cache'

export async function getInitialVoyagerFeed(): Promise<FeedSnapshot> {
  const page = await getVoyagerFeed()
  return { page, loadedAt: Date.now() }
}
