import { isDeviceQueueEntry } from './dreamcatcher-queue-policy'
import { createClient } from '@/lib/supabase/server'
import { parallaxArrayName } from './parallax-brand'
import { createAdminClient } from '@/lib/supabase/server'
import { publicDreamcatchers } from '@/lib/dreamcatcher-publication'

export type DreamcatcherStatus = 'processing' | 'paused' | 'idle' | 'offline' | 'awaiting_signal'
export type DreamcatcherJobStatus = 'queued' | 'processing' | 'awaiting_dispatch' | 'awaiting_vote' | 'returning' | 'completed' | 'withdrawn' | 'failed'

export type DreamcatcherJob = {
  id: string
  worldId: string
  title: string
  description: string
  submitter: string
  status: DreamcatcherJobStatus
  queuedAt?: string
  queueOrderId?: string
  roundNumber: number
  roundStatus?: string
  generationStatus?: string
  searchMinutes?: number
  sharedQueue?: boolean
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

export const BAY_AREA_PARALLAX = 'bay-area-01'

export async function listDreamcatcherRooms(): Promise<DreamcatcherRoom[]> {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  const observedAt = Date.now()
  const admin = createAdminClient()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (admin.from('dreamcatchers') as any)
    .select('id, slug, code, name, city, location, time_zone, status, round_duration_minutes, queue_capacity, camera_image_path, is_public')
    .eq('is_public', true)
    .order('created_at', { ascending: true })
  if (error) throw new Error('The Parallax Array registry is temporarily unavailable.')
  const rooms = publicDreamcatchers((data ?? []) as Array<Record<string, unknown> & { id: string; is_public: boolean }>)
  if (!rooms.length) return []
  // The historical rows remain on their source array until their replay reaches the head.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const staged = await (admin as any).from('explore_replay_queue')
    .select('world_id,submitted_at,search_minutes,worlds(name,submitted_by)')
    .is('admitted_at', null).order('submitted_at').order('world_id')
  if (staged.error && !['42P01', 'PGRST205'].includes(staged.error.code)) throw new Error('Explore replay queue is unavailable.')
  type StagedWorld = { world_id: string; submitted_at: string; search_minutes: number; worlds: { name: string; submitted_by: string } | null }
  const stagedRows = (staged.data ?? []) as StagedWorld[]
  const stagedIds = new Set(stagedRows.map(row => row.world_id))
  const stagedJobs = stagedRows.map((row): DreamcatcherJob => ({
    id: row.world_id, worldId: row.world_id, title: row.worlds?.name ?? 'Untitled proposal', description: '', submitter: '',
    status: 'awaiting_dispatch', roundStatus: 'waiting_capacity', roundNumber: 1,
    searchMinutes: row.search_minutes, sharedQueue: true, queuedAt: row.submitted_at,
  }))

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: jobs, error: jobsError } = await (admin.from('dreamcatcher_jobs') as any)
    .select('id, dreamcatcher_id, world_id, submitted_by, status, round_number, queued_at, worlds(name, description, discoverer_name)')
    .in('dreamcatcher_id', rooms.map((room: { id: string }) => room.id))
    .in('status', ['queued', 'processing', 'awaiting_dispatch', 'awaiting_vote', 'returning'])
    .order('queued_at', { ascending: true })
  if (jobsError) throw new Error('The Parallax Array queue is temporarily unavailable.')

  const { data: roundRows, error: roundError } = await (admin as any).from('dreamcatcher_rounds') // eslint-disable-line @typescript-eslint/no-explicit-any
    .select('*,dreamcatcher_generation_requests(status)')
    .in('dreamcatcher_id', rooms.map((room: { id: string }) => room.id)).not('status','in','(settled,cancelled)')
  if (roundError) throw new Error('Parallax Array round status is unavailable.')
  const roundMap = new Map<string, { id: string; queued_at: string | null; requested_at?: string; status: string; round_number: number; explore_rules?: number; search_minutes?: number; dreamcatcher_generation_requests: {status:string}[] | {status:string} }>((roundRows ?? []).map((r: {job_id:string}) => [r.job_id,r]))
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
    myObservations: user ? [
      ...rooms.flatMap(item => mapJobs(item.id, user.id)).filter(job => !stagedIds.has(job.worldId)),
      ...stagedJobs.filter((_, index) => stagedRows[index].worlds?.submitted_by === user.id),
    ] : [],
  }))
  return mappedRooms

  function mapJobs(roomId: string, userId?: string): DreamcatcherJob[] {
    return (jobs ?? [])
      .filter((job: { dreamcatcher_id: string; submitted_by: string }) => job.dreamcatcher_id === roomId && (!userId || job.submitted_by === userId))
      .map((job: Record<string, unknown>) => {
        const world = job.worlds as { name?: string; description?: string; discoverer_name?: string } | null
        const generation = roundMap.get(job.id as string)?.dreamcatcher_generation_requests
        const round = roundMap.get(job.id as string)
        return {
          id: job.id as string,
          worldId: job.world_id as string,
          title: world?.name ?? 'Untitled world',
          description: world?.description ?? '',
          submitter: world?.discoverer_name ?? 'Unknown operative',
          status: job.status as DreamcatcherJobStatus,
          queuedAt: round?.queued_at ?? round?.requested_at ?? job.queued_at as string,
          queueOrderId: round?.id ?? job.id as string,
          roundNumber: round?.round_number ?? job.round_number as number,
          roundStatus: round?.status,
          searchMinutes: round?.search_minutes,
          sharedQueue: round?.explore_rules === 2,
          generationStatus: Array.isArray(generation) ? generation[0]?.status : generation?.status,
        }
      })
  }
}
