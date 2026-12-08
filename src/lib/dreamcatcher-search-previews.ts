import 'server-only'
import { createAdminClient } from '@/lib/supabase/server'
import { releasedSearchPreviewCount } from './dreamcatcher-search-progress'

export const BAY_AREA_PARALLAX = 'bay-area-01'

type ReadySearch = {
  ready_at: string | null
  result: { assets?: { assetId?: string }[] } | null
  dreamcatcher_rounds: { presentation_ready_at: string | null }
}

/** Only archived, released slots on the public array's running round. */
export async function getReleasedSearchAssets(roundId: string, admin = createAdminClient()) {
  // Explore's orchestration tables are not represented in the generated types.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (admin as any).from('dreamcatcher_generation_requests')
    .select('ready_at,result,dreamcatcher_rounds!inner(presentation_ready_at,dreamcatchers!inner(slug,is_public,status))')
    .eq('round_id', roundId).eq('status', 'ready')
    .eq('dreamcatcher_rounds.explore_rules', 2)
    .in('dreamcatcher_rounds.status', ['processing', 'awaiting_assets'])
    .eq('dreamcatcher_rounds.dreamcatchers.slug', BAY_AREA_PARALLAX)
    .eq('dreamcatcher_rounds.dreamcatchers.is_public', true)
    .not('dreamcatcher_rounds.dreamcatchers.status', 'in', '(paused,offline)')
    .maybeSingle()
  if (error) throw new Error('Released search previews are unavailable')
  const search = data as ReadySearch | null
  const endsAt = search?.dreamcatcher_rounds.presentation_ready_at
  const assets = search?.result?.assets
  if (!search?.ready_at || !endsAt || !Array.isArray(assets)) return []
  const count = releasedSearchPreviewCount(assets.length, search.ready_at, endsAt, Date.now())
  return assets.slice(0, count)
}
