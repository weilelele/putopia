import type { Metadata } from 'next'
import { WorldsLiveRoom } from './worlds-live-room'
import { listDreamcatcherRooms } from '@/lib/dreamcatchers'
import { getInvestigationFeed } from '@/lib/actions/signal-tasks'
import { DREAMCATCHER_LIVE_VIDEO_SOURCE, getDreamcatcherLiveVideoLibrary } from '@/lib/dreamcatcher-live-source'
import { getMyDigitalAccessRole } from '@/lib/actions/digital-access'
import { hasVoyagerAccess } from '@/lib/digital-access'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Worlds Live Room — Multiverse Collective',
  description: 'View Parallax Array feeds and Signal Dispatch. Voyagers can submit observations.',
}

export default async function WorldsLivePage({ searchParams }: {
  searchParams?: Promise<{ report?: string | string[] }>
}) {
  // Media metadata is independent of room state and participation. Stream it
  // to the video boundary instead of holding every location's page behind it.
  const liveVideoLibrary = getDreamcatcherLiveVideoLibrary().catch(() => {
    console.warn('[worlds/live] Console state video library unavailable')
    return null
  })
  const [rooms, feed, accessRole, params] = await Promise.all([
    listDreamcatcherRooms(),
    getInvestigationFeed().catch(() => ({ investigations: [], role: null, loggedIn: false })),
    getMyDigitalAccessRole().catch(() => null),
    searchParams,
  ])
  const canUseArray = hasVoyagerAccess(accessRole)
  const reportSlug = canUseArray && rooms.find(room => room.slug === params?.report && room.status !== 'offline')?.slug || undefined
  return (
    <WorldsLiveRoom
      key={`${rooms.map(room => room.id).join(',')}:${reportSlug ?? ''}`}
      reportSlug={reportSlug}
      investigations={feed.investigations}
      liveVideoLibrary={liveVideoLibrary}
      liveVideoRoomSlug={DREAMCATCHER_LIVE_VIDEO_SOURCE.roomSlug}
      loggedIn={feed.loggedIn}
      canUseArray={canUseArray}
      rooms={rooms}
    />
  )
}
