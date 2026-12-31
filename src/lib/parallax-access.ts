import 'server-only'
import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getMyDigitalAccessRole } from '@/lib/actions/digital-access'
import { getRequestIdentity } from '@/lib/request-auth'
import type { RoundViewer } from './dreamcatcher-round-model'

/** Round participation belongs to completed accounts independently of membership. */
export const getRegisteredParallaxViewer = cache(async (): Promise<RoundViewer> => {
  const { data: { user }, profile } = await getRequestIdentity()
  if (!user || user.is_anonymous || !profile?.registered_at) return null
  const role = await getMyDigitalAccessRole().catch(() => 'applicant' as const)
  return { id: user.id, role }
})

export async function getActiveParallaxWorld(userId: string): Promise<string | null> {
  const admin = createAdminClient() as SupabaseClient
  const { data, error } = await admin.from('dreamcatcher_jobs')
    .select('world_id')
    .eq('submitted_by', userId).eq('orchestration', 'dreamcatcher_rounds')
    .not('status', 'in', '(completed,withdrawn)')
    .order('queued_at').order('id').limit(1).maybeSingle<{ world_id: string }>()
  if (error) throw new Error('Your observation status is temporarily unavailable.')
  if (data?.world_id) return data.world_id
  const staged = await admin.from('explore_replay_queue').select('world_id,worlds!inner(submitted_by)')
    .is('admitted_at', null).eq('worlds.submitted_by', userId).order('submitted_at').order('world_id')
    .limit(1).maybeSingle<{ world_id: string }>()
  if (staged.error && !['42P01', 'PGRST205'].includes(staged.error.code)) throw new Error('Your observation status is temporarily unavailable.')
  return staged.data?.world_id ?? null
}

export const getPendingReplayWorldIds = cache(async (worldId?: string) => {
  const admin = createAdminClient() as SupabaseClient
  const pending = admin.from('explore_replay_queue').select('world_id').is('admitted_at', null)
  const { data, error } = await (worldId ? pending.eq('world_id', worldId) : pending)
  if (error && !['42P01', 'PGRST205'].includes(error.code)) throw new Error('Explore replay status is unavailable.')
  return new Set((data ?? []).map(row => row.world_id as string))
})
