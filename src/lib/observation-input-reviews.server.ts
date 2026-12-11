import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/server'
import { originalReportReasons, readInputReviewFindings, type ObservationInputReview } from './observation-input-review'

export async function getOwnedObservationInputReviews(ownerId: string, worldId?: string) {
  const db = createAdminClient() as SupabaseClient
  let query = db.from('dreamcatcher_input_reviews')
    .select('id,findings,dreamcatcher_rounds!inner(world_id)')
    .eq('needs_revision', true).is('resolved_at', null)
    .eq('dreamcatcher_rounds.initiator_id', ownerId).eq('dreamcatcher_rounds.status', 'input_rejected')
  if (worldId) query = query.eq('dreamcatcher_rounds.world_id', worldId)
  const { data, error } = await query.returns<{ id: string; findings: unknown; dreamcatcher_rounds: { world_id: string } }[]>()
  if (error && !['42P01', 'PGRST205'].includes(error.code)) throw new Error('Observation review status is unavailable')
  return new Map<string, ObservationInputReview>((data ?? []).map(row => [row.dreamcatcher_rounds.world_id, {
    id: row.id, reasons: originalReportReasons(readInputReviewFindings(row.findings)),
  }]))
}
