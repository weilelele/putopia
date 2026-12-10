import 'server-only'

import { createHash } from 'node:crypto'
import { cache } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { deviceQueueOrder, isActiveDeviceSearch, isDeviceQueueEntry } from './dreamcatcher-queue-policy'
import { getActiveParallaxWorld } from './parallax-access'
import { parallaxArrayName } from './parallax-brand'
import { createAdminClient } from '@/lib/supabase/server'
import { publicDreamcatchers } from '@/lib/dreamcatcher-publication'
import { BAY_AREA_PARALLAX, getReleasedSearchAssets } from './dreamcatcher-search-previews'

export { BAY_AREA_PARALLAX }

export type DreamcatcherStatus = 'processing' | 'paused' | 'idle' | 'offline' | 'awaiting_signal'
export type DreamcatcherJobStatus = 'queued' | 'processing' | 'awaiting_dispatch' | 'awaiting_vote' | 'returning' | 'completed' | 'withdrawn' | 'failed'

export type DreamcatcherJob = {
  id: string
  worldId: string
  title: string
  status: DreamcatcherJobStatus
  queuedAt?: string
  queueOrderId?: string
  roundStatus?: string
  sharedQueue?: boolean
  priorityReport?: boolean
  searchStartedAt?: string
}

export type DreamcatcherRoom = {
  id: string
  slug: string
  code: string
  name: string
  city: string
  location: string
  timeZone: string
  status: DreamcatcherStatus
  roundDurationMinutes: number
  queueCapacity: number
  cameraImagePath: string
  queue: DreamcatcherJob[]
  myObservations?: DreamcatcherJob[]
  observedAt: number
  awaitingWorldLab?: boolean
}

async function listLegacyDreamcatcherRooms(viewerId: string | null): Promise<DreamcatcherRoom[]> {
  const observedAt = Date.now()
  const admin = createAdminClient()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (admin.from('dreamcatchers') as any)
    .select('id, slug, code, name, city, location, time_zone, status, round_duration_minutes, queue_capacity, camera_image_path, is_public')
    .eq('is_public', true).order('created_at', { ascending: true })
  if (error) throw new Error('The Parallax Array registry is temporarily unavailable.')
  const rooms = publicDreamcatchers((data ?? []) as Array<Record<string, unknown> & { id: string; is_public: boolean }>)
  if (!rooms.length) return []
  // The historical rows remain on their source array until their replay reaches the head.
  const [staged, { data: jobs, error: jobsError }, { data: roundRows, error: roundError }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (admin as any).from('explore_replay_queue')
      .select('*,worlds(name,submitted_by)')
      .is('admitted_at', null).order('submitted_at').order('world_id'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (admin.from('dreamcatcher_jobs') as any)
      .select('id, dreamcatcher_id, world_id, submitted_by, status, queued_at, worlds(name)')
      .in('dreamcatcher_id', rooms.map((room: { id: string }) => room.id))
      .in('status', ['queued', 'processing', 'awaiting_dispatch', 'awaiting_vote', 'returning'])
      .order('queued_at', { ascending: true }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (admin as any).from('dreamcatcher_rounds')
      .select('id, job_id, queued_at, requested_at, processing_started_at, status, explore_rules')
      .in('dreamcatcher_id', rooms.map((room: { id: string }) => room.id)).not('status','in','(settled,cancelled)'),
  ])
  if (staged.error && !['42P01', 'PGRST205'].includes(staged.error.code)) throw new Error('Explore replay queue is unavailable.')
  type StagedWorld = { world_id: string; submitted_at: string; priority_report?: boolean; worlds: { name: string; submitted_by: string } | null }
  const stagedRows = (staged.data ?? []) as StagedWorld[]
  const stagedIds = new Set(stagedRows.map(row => row.world_id))
  const stagedJobs = stagedRows.map((row): DreamcatcherJob => ({
    id: row.world_id, worldId: row.world_id, title: row.worlds?.name ?? 'Untitled proposal',
    status: 'awaiting_dispatch', roundStatus: 'waiting_capacity',
    sharedQueue: true, queuedAt: row.submitted_at, priorityReport: row.priority_report,
  }))

  if (jobsError) throw new Error('The Parallax Array queue is temporarily unavailable.')
  if (roundError) throw new Error('Parallax Array round status is unavailable.')
  const roundMap = new Map<string, { id: string; queued_at: string | null; requested_at?: string; processing_started_at?: string | null; status: string; explore_rules?: number }>((roundRows ?? []).map((r: {job_id:string}) => [r.job_id,r]))
  const publicQueue = rooms.flatMap(room => mapJobs(room.id)).filter(job => !stagedIds.has(job.worldId) && isDeviceQueueEntry(job))
  const bay = rooms.find(room => room.slug === BAY_AREA_PARALLAX)
  if (!bay) return []
  const mappedRooms: DreamcatcherRoom[] = [bay].map((room: Record<string, unknown>) => ({
    id: room.id as string,
    slug: room.slug as string,
    code: room.code as string,
    name: parallaxArrayName(room.name as string),
    city: room.city as string,
    location: room.location as string,
    timeZone: room.time_zone as string,
    status: room.status as DreamcatcherStatus,
    roundDurationMinutes: room.round_duration_minutes as number,
    queueCapacity: room.queue_capacity as number,
    cameraImagePath: (room.camera_image_path as string | null) ?? '/assets/concepts/dreamcatcher-live-feed.png',
    observedAt,
    queue: [...publicQueue, ...stagedJobs],
    awaitingWorldLab: publicQueue.some(job => job.sharedQueue && job.roundStatus === 'awaiting_assets')
      || (stagedJobs.length > 0 && !publicQueue.some(job => job.sharedQueue && job.roundStatus === 'processing')),
    myObservations: viewerId ? [
      ...rooms.flatMap(item => mapJobs(item.id, viewerId)).filter(job => !stagedIds.has(job.worldId)),
      ...stagedJobs.filter((_, index) => stagedRows[index].worlds?.submitted_by === viewerId),
    ] : [],
  }))
  return mappedRooms

  function mapJobs(roomId: string, userId?: string): DreamcatcherJob[] {
    return (jobs ?? [])
      .filter((job: { dreamcatcher_id: string; submitted_by: string }) => job.dreamcatcher_id === roomId && (!userId || job.submitted_by === userId))
      .map((job: Record<string, unknown>) => {
        const world = job.worlds as { name?: string } | null
        const round = roundMap.get(job.id as string)
        return {
          id: job.id as string,
          worldId: job.world_id as string,
          title: world?.name ?? 'Untitled world',
          status: job.status as DreamcatcherJobStatus,
          queuedAt: round?.queued_at ?? round?.requested_at ?? job.queued_at as string,
          queueOrderId: round?.id ?? job.id as string,
          roundStatus: round?.status,
          sharedQueue: round?.explore_rules === 2,
          searchStartedAt: round && ['processing', 'awaiting_assets'].includes(round.status) ? round.processing_started_at ?? undefined : undefined,
        }
      })
  }
}

export type ParallaxQueue = {
  version: string
  changed: boolean
  entries: DreamcatcherJob[]
  total: number
  processing: number
  current: DreamcatcherJob | null
  next: DreamcatcherJob | null
  awaitingWorldLab: boolean
}

export type ParallaxQueueSnapshot = {
  room: Omit<DreamcatcherRoom, 'queue' | 'myObservations' | 'awaitingWorldLab'>
  queue: ParallaxQueue
  viewerId: string | null
  myObservations: DreamcatcherJob[]
  observationQueued: boolean
  activeWorld: string | null | undefined
}

type QueueRpc = ParallaxQueue & {
  room: { id: string; slug: string; code: string; name: string; city: string; location: string; time_zone: string;
    status: DreamcatcherStatus; round_duration_minutes: number; queue_capacity: number; camera_image_path: string | null } | null
  myObservations: DreamcatcherJob[]
  observationQueued: boolean
  activeWorld: string | null
}

export const PARALLAX_QUEUE_PREVIEW = 3
export const PARALLAX_QUEUE_PAGE_SIZE = 20

export const readParallaxQueue = cache(async (
  viewerId: string | null = null, observationId: string | null = null, offset = 0, expectedVersion: string | null = null,
): Promise<ParallaxQueueSnapshot | null> => {
  const limit = offset ? PARALLAX_QUEUE_PAGE_SIZE : PARALLAX_QUEUE_PREVIEW
  const db = createAdminClient() as SupabaseClient
  const { data, error } = await db.rpc('read_parallax_queue', {
    p_viewer: viewerId, p_observation: observationId, p_offset: offset, p_limit: limit, p_version: expectedVersion,
  })
  if (error?.code === 'PGRST202') {
    // A code-only preview may point at a database where migration 149 has not
    // been applied. Keep that deployment usable, with the same small DTO.
    const [[legacy], activeWorld] = await Promise.all([
      listLegacyDreamcatcherRooms(viewerId),
      viewerId && !offset ? getActiveParallaxWorld(viewerId).catch(() => undefined) : null,
    ])
    if (!legacy) return null
    const { queue: jobs, myObservations = [], awaitingWorldLab = false, ...room } = legacy
    const ordered = deviceQueueOrder(jobs)
    const active = ordered.filter(isActiveDeviceSearch).length
    const processing = active || (awaitingWorldLab && ordered.length ? 1 : 0)
    const digest = createHash('sha256').update(ordered.map(job => `${job.id}:${job.queueOrderId}:${job.queuedAt}`).join(',')).digest('hex')
    const changed = expectedVersion !== null && expectedVersion !== digest
    const queue = { version: digest, changed, entries: changed ? [] : ordered.slice(offset, offset + limit),
      total: ordered.length, processing, current: processing ? ordered[0] : null, next: ordered[processing] ?? null, awaitingWorldLab }
    return { room, queue, viewerId, activeWorld, myObservations,
      observationQueued: !!observationId && [...ordered, ...myObservations].some(job => job.worldId === observationId) }
  }
  if (error || !data) throw new Error('The Parallax Array queue is temporarily unavailable.')
  const { room: row, myObservations, activeWorld, observationQueued, ...queue } = data as QueueRpc
  if (!row) return null
  const room = {
    id: row.id, slug: row.slug, code: row.code, name: parallaxArrayName(row.name), city: row.city, location: row.location,
    timeZone: row.time_zone, status: row.status, roundDurationMinutes: row.round_duration_minutes,
    queueCapacity: row.queue_capacity, cameraImagePath: row.camera_image_path ?? '/assets/concepts/dreamcatcher-live-feed.png',
    observedAt: Date.now(),
  }
  return { room, queue, viewerId, myObservations, activeWorld, observationQueued }
})

export async function getDreamcatcherSearchPreviews(snapshot: ParallaxQueueSnapshot | null) {
  const current = snapshot?.queue.current
  if (!current?.sharedQueue || !current.searchStartedAt || !current.queueOrderId) return null
  const roundId = current.queueOrderId
  const assets = await getReleasedSearchAssets(roundId, createAdminClient())
  return { roundId, urls: assets.map((_, slot) => `/api/signals/search-preview/${roundId}/${slot}`) }
}
