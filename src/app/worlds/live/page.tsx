import type { Metadata } from 'next'
import { WorldsLiveRoom } from './worlds-live-room'
import { getDreamcatcherSearchPreviews, listDreamcatcherRooms } from '@/lib/dreamcatchers'
import { getInvestigationFeed } from '@/lib/actions/signal-tasks'
import { getRoundInvestigations } from '@/lib/dreamcatcher-rounds'
import { DREAMCATCHER_LIVE_VIDEO_SOURCE, getDreamcatcherLiveVideoLibrary } from '@/lib/dreamcatcher-live-source'
import { getActiveParallaxWorld, getRegisteredParallaxViewer } from '@/lib/parallax-access'
import { getRequestUser } from '@/lib/request-auth'
import { EXPLORE_VOTES_FOCUS } from '@/lib/worlds-navigation'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Worlds Live Room — Multiverse Collective',
  description: 'View Parallax Array feeds and Signal Dispatch. Registered users can submit observations and vote.',
}

type Params = { report?: string | string[]; vote?: string | string[]; observation?: string | string[]; focus?: string | string[] }

export default async function WorldsLivePage({ searchParams }: { searchParams?: Promise<Params> }) {
  const roomsPromise = listDreamcatcherRooms()
  const viewerPromise = getRegisteredParallaxViewer()
  const activeWorldPromise = viewerPromise.then(viewer => viewer
    ? getActiveParallaxWorld(viewer.id).catch(() => undefined) : null)
  const liveVideoLibrary = getDreamcatcherLiveVideoLibrary().catch(() => {
    console.warn('[worlds/live] Console state video library unavailable')
    return null
  })
  const searchPreviews = roomsPromise.then(getDreamcatcherSearchPreviews).catch(() => null)
  const params = await searchParams
  const voteTaskId = typeof params?.vote === 'string' ? params.vote : undefined
  const requestedObservation = typeof params?.observation === 'string' ? params.observation : undefined
  // Explicit links can point to an older round. Preserve their full-history lookup.
  const linkedFeed = voteTaskId || requestedObservation ? getInvestigationFeed(true).catch(() => null) : null
  const investigations = linkedFeed
    ? linkedFeed.then(feed => feed?.investigations ?? null)
    : Promise.all([viewerPromise, roomsPromise]).then(([viewer, rooms]) => {
      const ownWorldIds = new Set(rooms.flatMap(room => (room.myObservations ?? []).map(job => job.worldId)))
      return getRoundInvestigations(viewer, undefined, false, ownWorldIds)
    }).catch(() => null)
  const [rooms, viewer, activeWorld, identity, linked] = await Promise.all([
    roomsPromise, viewerPromise, activeWorldPromise, getRequestUser(), linkedFeed,
  ])
  const reportSlug = viewer && activeWorld === null
    ? rooms.find(room => typeof params?.report === 'string' && room.status !== 'offline')?.slug
    : undefined
  const observationId = !reportSlug && !voteTaskId && requestedObservation && (
    requestedObservation === activeWorld || rooms.some(room => [...room.queue, ...(room.myObservations ?? [])].some(job => job.worldId === requestedObservation))
    || linked?.investigations.some(item => item.roundBased && item.worldId === requestedObservation)
  ) ? requestedObservation : undefined
  const focusExploreVotes = params?.focus === EXPLORE_VOTES_FOCUS && !reportSlug && !voteTaskId && !observationId
  return (
    <WorldsLiveRoom
      key={`${viewer?.id ?? 'guest'}:${rooms.map(room => room.id).join(',')}:${reportSlug ?? ''}:${voteTaskId ?? ''}:${observationId ?? ''}:${focusExploreVotes}`}
      reportSlug={reportSlug}
      investigations={investigations}
      linkedInvestigations={linked?.investigations}
      liveVideoLibrary={liveVideoLibrary}
      liveVideoRoomSlugs={DREAMCATCHER_LIVE_VIDEO_SOURCE.roomSlugs}
      searchPreviews={searchPreviews}
      loggedIn={!!identity.data.user}
      canUseArray={!!viewer}
      activeWorld={activeWorld}
      rooms={rooms}
      voteTaskId={voteTaskId}
      observationId={observationId}
      focusExploreVotes={focusExploreVotes}
    />
  )
}
