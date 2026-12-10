import type { Metadata } from 'next'
import { WorldsLiveRoom } from './worlds-live-room'
import { getDreamcatcherSearchPreviews, listDreamcatcherRooms } from '@/lib/dreamcatchers'
import { getInvestigationFeed } from '@/lib/actions/signal-tasks'
import { DREAMCATCHER_LIVE_VIDEO_SOURCE } from '@/lib/dreamcatcher-live-source'
import { getActiveParallaxWorld, getRegisteredParallaxViewer } from '@/lib/parallax-access'
import { getRequestUser } from '@/lib/request-auth'
import { getRoundInvestigations } from '@/lib/dreamcatcher-rounds'
import { EXPLORE_VOTES_FOCUS } from '@/lib/worlds-navigation'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Worlds Live Room — Multiverse Collective',
  description: 'View Parallax Array feeds and Signal Dispatch. Registered users can submit observations and vote.',
}

export default async function WorldsLivePage({ searchParams }: {
  searchParams: Promise<{ report?: string | string[]; vote?: string | string[]; observation?: string | string[]; focus?: string | string[] }>
}) {
  const identityPromise = getRequestUser()
  const roomsPromise = listDreamcatcherRooms()
  const viewerPromise = getRegisteredParallaxViewer()
  const activeWorldPromise = viewerPromise.then(viewer => viewer
    ? getActiveParallaxWorld(viewer.id).catch(() => undefined) : null)
  const searchPreviews = roomsPromise.then(getDreamcatcherSearchPreviews).catch(() => null)

  const params = await searchParams
  const voteTaskId = typeof params.vote === 'string' ? params.vote : undefined
  // Old deep links can refer to archived rounds or legacy tasks.
  const linkedFeed = voteTaskId ? getInvestigationFeed(true).catch(() => null) : null
  const investigations = Promise.all([viewerPromise, roomsPromise]).then(([viewer, rooms]) =>
    rooms.length ? getRoundInvestigations(viewer, undefined, false,
      new Set(rooms.flatMap(room => (room.myObservations ?? []).map(job => job.worldId)))) : []).catch(() => null)
  const [rooms, viewer, activeWorld, identity, linked] =
    await Promise.all([roomsPromise, viewerPromise, activeWorldPromise, identityPromise, linkedFeed])
  const reportSlug = viewer && activeWorld === null
    ? rooms.find(room => typeof params.report === 'string' && room.status !== 'offline')?.slug
    : undefined
  const focusExploreVotes = params.focus === EXPLORE_VOTES_FOCUS && !reportSlug && !voteTaskId && !params.observation
  return (
    <WorldsLiveRoom
      key={`${viewer?.id ?? 'guest'}:${rooms.map(room => room.id).join(',')}:${reportSlug ?? ''}:${voteTaskId ?? ''}:${focusExploreVotes}`}
      reportSlug={reportSlug}
      investigations={investigations}
      linkedInvestigations={linked?.investigations}
      searchPreviews={searchPreviews}
      liveVideoRoomSlugs={DREAMCATCHER_LIVE_VIDEO_SOURCE.roomSlugs}
      loggedIn={!!identity.data.user}
      canUseArray={!!viewer}
      activeWorld={activeWorld}
      rooms={rooms}
      voteTaskId={voteTaskId}
      focusExploreVotes={focusExploreVotes}
    />
  )
}
