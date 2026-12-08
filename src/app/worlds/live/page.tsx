import type { Metadata } from 'next'
import { WorldsLiveRoom } from './worlds-live-room'
import { listDreamcatcherRooms } from '@/lib/dreamcatchers'
import { getInvestigationFeed } from '@/lib/actions/signal-tasks'
import { DREAMCATCHER_LIVE_VIDEO_SOURCE, getDreamcatcherLiveVideoLibrary } from '@/lib/dreamcatcher-live-source'
import { getActiveParallaxWorld, getRegisteredParallaxViewer } from '@/lib/parallax-access'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Worlds Live Room — Multiverse Collective',
  description: 'View Parallax Array feeds and Signal Dispatch. Registered users can submit observations and vote.',
}

export default async function WorldsLivePage({ searchParams }: {
  searchParams?: Promise<{ report?: string | string[]; vote?: string | string[]; observation?: string | string[] }>
}) {
  // Optional media metadata streams independently of core room content.
  const liveVideoLibrary = getDreamcatcherLiveVideoLibrary().catch(() => {
    console.warn('[worlds/live] Console state video library unavailable')
    return null
  })
  const viewerPromise = getRegisteredParallaxViewer()
  const activeWorldPromise = viewerPromise.then(viewer => viewer
    ? getActiveParallaxWorld(viewer.id).catch(() => undefined) : null)
  const [rooms, feed, viewer, activeWorld, params] = await Promise.all([
    listDreamcatcherRooms(),
    getInvestigationFeed(true).catch(() => null),
    viewerPromise,
    activeWorldPromise,
    searchParams,
  ])
  const reportSlug = viewer && activeWorld === null
    ? rooms.find(room => typeof params?.report === 'string' && room.status !== 'offline')?.slug
    : undefined
  const voteTaskId = typeof params?.vote === 'string' ? params.vote : undefined
  const requestedObservation = typeof params?.observation === 'string' ? params.observation : undefined
  const observationId = !reportSlug && !voteTaskId && requestedObservation && (
    requestedObservation === activeWorld || rooms.some(room => [...room.queue, ...(room.myObservations ?? [])].some(job => job.worldId === requestedObservation))
    || feed?.investigations.some(item => item.roundBased && item.worldId === requestedObservation)
  ) ? requestedObservation : undefined
  return (
    <WorldsLiveRoom
      key={`${rooms.map(room => room.id).join(',')}:${reportSlug ?? ''}:${voteTaskId ?? ''}:${observationId ?? ''}`}
      reportSlug={reportSlug}
      investigations={feed?.investigations ?? []}
      signalsAvailable={!!feed}
      liveVideoLibrary={liveVideoLibrary}
      liveVideoRoomSlugs={DREAMCATCHER_LIVE_VIDEO_SOURCE.roomSlugs}
      loggedIn={feed?.loggedIn ?? !!viewer}
      canUseArray={!!viewer}
      activeWorld={activeWorld}
      rooms={rooms}
      voteTaskId={voteTaskId}
      observationId={observationId}
    />
  )
}
