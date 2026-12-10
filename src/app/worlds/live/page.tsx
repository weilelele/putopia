import type { Metadata } from 'next'
import { WorldsLiveRoom } from './worlds-live-room'
import { getDreamcatcherSearchPreviews, readParallaxQueue } from '@/lib/dreamcatchers'
import { getInvestigationFeed } from '@/lib/actions/signal-tasks'
import { getRoundInvestigations } from '@/lib/dreamcatcher-rounds'
import { DREAMCATCHER_LIVE_VIDEO_SOURCE } from '@/lib/dreamcatcher-live-source'
import { getRegisteredParallaxViewer } from '@/lib/parallax-access'
import { getRequestUser } from '@/lib/request-auth'
import { EXPLORE_VOTES_FOCUS } from '@/lib/worlds-navigation'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Worlds Live Room — Multiverse Collective',
  description: 'View Parallax Array feeds and Signal Dispatch. Registered users can submit observations and vote.',
}

type Params = { report?: string | string[]; vote?: string | string[]; observation?: string | string[]; focus?: string | string[] }

export default async function WorldsLivePage({ searchParams }: { searchParams?: Promise<Params> }) {
  const identityPromise = getRequestUser()
  const viewerPromise = getRegisteredParallaxViewer()
  const params = await searchParams
  const voteTaskId = typeof params?.vote === 'string' ? params.vote : undefined
  const requestedObservation = typeof params?.observation === 'string' ? params.observation : undefined
  const snapshotPromise = identityPromise.then(({ data }) => readParallaxQueue(data.user?.id ?? null, requestedObservation ?? null))
  const searchPreviews = snapshotPromise.then(getDreamcatcherSearchPreviews).catch(() => null)
  // Explicit links can point to an older round. Preserve their full-history lookup.
  const linkedFeed = voteTaskId || requestedObservation ? getInvestigationFeed(true).catch(() => null) : null
  const investigations = linkedFeed
    ? linkedFeed.then(feed => feed?.investigations ?? null)
    : Promise.all([viewerPromise, snapshotPromise]).then(([viewer, snapshot]) => {
      const ownWorldIds = new Set(snapshot?.myObservations.map(job => job.worldId))
      return getRoundInvestigations(viewer, undefined, false, ownWorldIds)
    }).catch(() => null)
  const [snapshot, viewer, identity, linked] = await Promise.all([snapshotPromise, viewerPromise, identityPromise, linkedFeed])
  const reportSlug = viewer && snapshot?.activeWorld === null && snapshot.room.status !== 'offline' && typeof params?.report === 'string'
    ? snapshot.room.slug : undefined
  const observationId = !reportSlug && !voteTaskId && requestedObservation && (
    requestedObservation === snapshot?.activeWorld || snapshot?.observationQueued
    || linked?.investigations.some(item => item.roundBased && item.worldId === requestedObservation)
  ) ? requestedObservation : undefined
  const focusExploreVotes = params?.focus === EXPLORE_VOTES_FOCUS && !reportSlug && !voteTaskId && !observationId
  return (
    <WorldsLiveRoom
      key={`${viewer?.id ?? 'guest'}:${snapshot?.room.id ?? ''}:${reportSlug ?? ''}:${voteTaskId ?? ''}:${observationId ?? ''}:${focusExploreVotes}`}
      reportSlug={reportSlug}
      investigations={investigations}
      linkedInvestigations={linked?.investigations}
      liveVideoRoomSlugs={DREAMCATCHER_LIVE_VIDEO_SOURCE.roomSlugs}
      searchPreviews={searchPreviews}
      loggedIn={!!identity.data.user}
      canUseArray={!!viewer}
      snapshot={snapshot}
      voteTaskId={voteTaskId}
      observationId={observationId}
      focusExploreVotes={focusExploreVotes}
    />
  )
}
