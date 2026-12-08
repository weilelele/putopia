import { VoyagerHub } from './voyager-hub'
import { getInitialVoyagerFeed } from '@/lib/voyager-feed-initial'
export default async function VoyagersPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams
  if (tab === 'members' || tab === 'logs') return <VoyagerHub tab={tab} />
  // Start the authenticated feed read on the server instead of waiting for
  // hydration, browser auth and then a separate server-action round trip.
  const initialFeed = await getInitialVoyagerFeed().catch(() => undefined)
  return <VoyagerHub tab="feed" initialFeed={initialFeed} />
}
