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
  searchParams?: Promise<{ report?: string | string[]; vote?: string | string[] }>
} = {}) {
  const [rooms, feed, viewer, liveVideoLibrary, params] = await Promise.all([
    listDreamcatcherRooms(),
    getInvestigationFeed(true).catch(() => ({ investigations: [], role: null, loggedIn: false })),
    getRegisteredParallaxViewer(),
    getDreamcatcherLiveVideoLibrary().catch(() => {
      console.warn('[worlds/live] Console state video library unavailable')
      return null
    }),
    searchParams,
  ])
  const activeWorld = viewer ? await getActiveParallaxWorld(viewer.id).catch(() => undefined) : null
  const reportSlug = viewer && activeWorld === null
    ? rooms.find(room => typeof params?.report === 'string' && room.status !== 'offline')?.slug
    : undefined
  const voteTaskId = typeof params?.vote === 'string' ? params.vote : undefined
  return (
    <WorldsLiveRoom
      key={`${rooms.map(room => room.id).join(',')}:${reportSlug ?? ''}:${voteTaskId ?? ''}`}
      reportSlug={reportSlug}
      investigations={feed.investigations}
      liveVideoLibrary={liveVideoLibrary}
      liveVideoRoomSlugs={DREAMCATCHER_LIVE_VIDEO_SOURCE.roomSlugs}
      loggedIn={feed.loggedIn}
      canUseArray={!!viewer}
      activeWorld={activeWorld}
      rooms={rooms}
      voteTaskId={voteTaskId}
    />
  )
}
