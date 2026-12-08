import 'server-only'
import { createAdminClient } from '@/lib/supabase/server'
import { getWorldExpansions } from '@/lib/cosmo'
import { resolveCosmoSignalAsset } from './cosmo-assets'
import { selectRoundBatch } from './dreamcatcher-cosmo-model'

/** Reuse Dispatch's Supabase command inbox + read-only Cosmo Mongo connection.
 * This is an application cron adapter, not a new external worker protocol.
 * Network reads stay outside transactions; command emission and result receipt
 * are fenced/idempotent RPCs so overlapping cron runs cannot purchase twice.
 */
export async function syncDreamcatcherCosmo(existingOnly = false) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any
  const pending = admin.from('dreamcatcher_generation_requests')
    .select('id,status,cosmo_request_id,baseline_sessions,created_at,dreamcatcher_rounds!inner(world_id,status)')
    .in('status', ['pending', 'running', 'failed'])
    .not('dreamcatcher_rounds.status', 'in', '(settled,cancelled)')
    .lte('available_at', new Date().toISOString())
    .order('last_polled_at', { ascending: true, nullsFirst: true }).order('created_at').limit(20)
  const { data, error } = await (existingOnly
    ? pending.not('cosmo_request_id', 'is', null).is('worldlab_recovered_at', null)
    : pending)
  if (error) throw new Error(error.message)
  type Row = { id: string; status: string; cosmo_request_id: number | null; baseline_sessions: string[]; created_at: string; dreamcatcher_rounds: { world_id: string } }
  const rows = (data ?? []) as Row[]
  if (!rows.length) return []
  const results: { requestId: string; status: string }[] = []
  // Bounded work per run; rotate unfinished worlds so one cannot starve others.
  const deadline = Date.now() + 35_000
  for (const q of rows) {
    if (Date.now() >= deadline) break
    const worldId = q.dreamcatcher_rounds.world_id
    const touch = admin.from('dreamcatcher_generation_requests').update({ last_polled_at: new Date().toISOString() }).eq('id', q.id)
    const { error: touchError } = await (existingOnly ? touch.is('worldlab_recovered_at', null) : touch)
    if (touchError) throw new Error(touchError.message)
    try {
      // Submit through the existing command inbox without waiting for bootstrap.
      // Snapshot existing sessions first so an older batch cannot satisfy this round.
      // A world not linked in Cosmo yet correctly returns an empty snapshot.
      const expansions = await getWorldExpansions(worldId)
      if (q.cosmo_request_id === null) {
        const { data: commandId, error: dispatchError } = await admin.rpc('dispatch_dreamcatcher_generation', {
          p_request: q.id, p_sessions: [...new Set(expansions.map(e => e.sessionId))],
        })
        if (dispatchError) throw new Error(dispatchError.message)
        results.push({ requestId: q.id, status: commandId === null ? 'superseded' : 'requested' })
        continue
      }
      const batch = selectRoundBatch(expansions, q.baseline_sessions)
      if (!batch) {
        if (Date.now() - Date.parse(q.created_at) >= 72 * 3_600_000) {
          const stalled = admin.from('dreamcatcher_generation_requests').update({
            status: 'failed', last_error: 'No complete new Cosmo batch after 72 hours; inspect the existing request before regenerating',
            available_at: new Date(Date.now() + 300_000).toISOString(),
          }).eq('id', q.id).in('status', ['running', 'failed'])
          const { error: stalledError } = await (existingOnly ? stalled.is('worldlab_recovered_at', null) : stalled)
          if (stalledError) throw new Error(stalledError.message)
        }
        results.push({ requestId: q.id, status: 'awaiting-assets' })
        continue
      }
      const assets = await Promise.all(batch.clips.map(async (clip, order) => ({
        ...await resolveCosmoSignalAsset(admin, clip), order,
      })))
      const { data: accepted, error: receiveError } = await admin.rpc('complete_dreamcatcher_generation', {
        p_request: q.id, p_result: { sessionId: batch.sessionId, assets },
      })
      if (receiveError) throw new Error(receiveError.message)
      results.push({ requestId: q.id, status: accepted ? 'ready' : 'superseded' })
    } catch (cause) {
      // Preserve the command ID. Retrying a read never emits another expansion.
      const message = cause instanceof Error ? cause.message : 'Cosmo sync failed'
      const failed = admin.from('dreamcatcher_generation_requests').update({
        status: 'failed', last_error: message.slice(0, 500), available_at: new Date(Date.now() + 300_000).toISOString(),
      }).eq('id', q.id).in('status', ['pending', 'running', 'failed'])
      const { error: recordError } = await (existingOnly ? failed.is('worldlab_recovered_at', null) : failed)
      if (recordError) throw new Error(recordError.message)
      results.push({ requestId: q.id, status: 'retry-sync' })
    }
  }
  return results
}
