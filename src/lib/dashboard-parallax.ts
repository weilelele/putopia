import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { stillImage, type CoverAsset } from './dashboard-media'
import { deviceQueueOrder } from './dreamcatcher-queue-policy'
import { listDreamcatcherRooms } from './dreamcatchers'
import { createAdminClient } from './supabase/server'

async function recentFrames(roomId: string) {
  const db = createAdminClient() as SupabaseClient
  const rounds = await db.from('dreamcatcher_rounds').select('task_id')
    .eq('dreamcatcher_id', roomId).not('opened_at', 'is', null).not('task_id', 'is', null)
    .order('opened_at', { ascending: false }).order('id', { ascending: false })
    .limit(8).returns<{ task_id: string }[]>()
  if (rounds.error) throw rounds.error
  const tasks = rounds.data.map(round => round.task_id)
  if (!tasks.length) return []

  const assets = await db.from('signal_task_assets')
    .select('id,task_id,media,processed_url,display_url,display_order,signal_tasks!inner(is_published)')
    .eq('signal_tasks.is_published', true).eq('is_selected', true).in('task_id', tasks)
    .order('display_order').order('id').returns<(CoverAsset & { task_id: string })[]>()
  if (assets.error) throw assets.error
  const images = tasks.flatMap(taskId => assets.data.filter(asset => asset.task_id === taskId)
    .flatMap(asset => stillImage(asset.media, asset.processed_url, asset.display_url) ?? []))
  return [...new Set(images)].slice(0, 6)
}

export async function readDashboardParallax() {
  const [room] = await listDreamcatcherRooms()
  if (!room) return null
  const jobs = deviceQueueOrder(room.queue)
  const inProgress = jobs.filter(job => (job.roundStatus ?? job.status) === 'processing')
  const next = jobs[inProgress.length]
  const frames = await recentFrames(room.id).catch(error => {
    console.warn('[dashboard/parallax] Published observation images unavailable', error)
    return []
  })
  return {
    slug: room.slug,
    status: room.status,
    current: inProgress[0]?.title,
    next: next?.title,
    processing: inProgress.length,
    waiting: jobs.length - inProgress.length,
    frames,
  }
}
