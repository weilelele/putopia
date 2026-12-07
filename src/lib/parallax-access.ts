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
  return data?.world_id ?? null
}
