import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/server'
import { stillImage, type CoverAsset } from './dashboard-media'

/** Read stills from the exact published ballots shown on the rail. */
export async function readDashboardCovers(taskIds: string[]): Promise<Map<string, string[]>> {
  const covers = new Map<string, string[]>()
  if (!taskIds.length) return covers
  const db = createAdminClient() as SupabaseClient
  const { data, error } = await db.from('signal_task_assets')
    .select('id,task_id,media,processed_url,display_url,display_order')
    .in('task_id', taskIds).eq('is_selected', true).eq('asset_role', 'option')
    .order('display_order').order('id').returns<(CoverAsset & { task_id: string })[]>()
  if (error) throw error
  for (const asset of data ?? []) {
    const still = stillImage(asset.media, asset.processed_url, asset.display_url)
    const images = covers.get(asset.task_id) ?? []
    if (!still || images.length === 4) continue
    images.push(still)
    covers.set(asset.task_id, images)
  }
  return covers
}
