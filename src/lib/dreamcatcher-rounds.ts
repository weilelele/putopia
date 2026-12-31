import 'server-only'
import { createAdminClient } from '@/lib/supabase/server'
import { candidateRoundWorldIds, roundVoteAccess, type RoundStatus, type RoundViewer } from './dreamcatcher-round-model'
import type { PublicInvestigation, PublicSignalAsset } from '@/lib/actions/signal-tasks'
import { getPendingReplayWorldIds } from './parallax-access'
import { readExploreSubmitters, type ExploreSubmitter } from './explore-submitters'

// The additive migration is not represented in the generated database types yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = () => createAdminClient() as any
export interface RoundRecord {
  id: string
  world_id: string
  dreamcatcher_id: string
  initiator_id: string
  round_number: number
  status: RoundStatus
  task_id: string | null
  opened_at: string | null
  closes_at: string | null
  explore_cycle?: number
  explore_rules?: number
}
type WorldRow = { id: string; name: string; description: string | null; discoverer_name: string; discoverer_id: string | null; submitted_by: string | null; vote_scope: 'self' | 'all' | 'voters'; lifecycle_state: string }
type TaskRow = { id: string; thread_id: string; prompt: string | null }
type ResponseRow = { task_id: string; user_id: string; selected_asset_id: string }
type AssetRow = PublicSignalAsset & { task_id: string }

async function readRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += 500) {
    const { data, error } = await page(from, from + 499)
    if (error) throw new Error('Parallax Array records are temporarily unavailable')
    rows.push(...(data ?? []))
    if (!data || data.length < 500) return rows
  }
}
function groupByTask<T extends { task_id: string }>(rows: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const row of rows) {
    const group = map.get(row.task_id) ?? []
    group.push(row)
    map.set(row.task_id, group)
  }
  return map
}

/** Public after publication. An observation paused for an author vote is private to its initiator. */
export async function getRoundInvestigations(
  viewer: RoundViewer,
  worldId?: string,
  includeHistory = false,
  overviewWorldIds?: ReadonlySet<string>,
  ballotTaskId?: string,
): Promise<PublicInvestigation[]> {
  const admin = db()
  const readRounds = readRows<RoundRecord>((from, to) => {
    let query = admin.from('dreamcatcher_rounds')
      .select('id,world_id,dreamcatcher_id,initiator_id,round_number,status,task_id,opened_at,closes_at,explore_cycle,explore_rules')
      .order('round_number').order('id').range(from, to)
    if (worldId) query = query.eq('world_id', worldId)
    return query
  })
  const [rounds, scopedPending] = await Promise.all([readRounds, worldId ? getPendingReplayWorldIds(worldId) : null])
  const now = Date.now()
  if (!rounds.length) return []
  const staged = scopedPending ?? await getPendingReplayWorldIds()
  const latestCycle = new Map<string, number>()
  const firstPublished = new Map<string, { openedAt: string; id: string; initiatorId: string }>()
  for (const round of rounds) {
    latestCycle.set(round.world_id, Math.max(latestCycle.get(round.world_id) ?? 1, round.explore_cycle ?? 1))
    if (!round.task_id || !round.opened_at) continue
    const first = firstPublished.get(round.world_id)
    if (!first || round.opened_at < first.openedAt || (round.opened_at === first.openedAt && round.id < first.id)) {
      firstPublished.set(round.world_id, { openedAt: round.opened_at, id: round.id, initiatorId: round.initiator_id })
    }
  }
  const visibleRounds = rounds.filter(round => round.task_id && round.opened_at && !staged.has(round.world_id) && (round.explore_cycle ?? 1) === latestCycle.get(round.world_id))
  const candidates = includeHistory ? null : candidateRoundWorldIds(visibleRounds, viewer, now)
  // The room overview displays only the latest round. The Mine rows also
  // need the status of closed rounds for observations still on the device.
  const latestPublished = overviewWorldIds ? new Map(visibleRounds.map(round => [round.world_id, round.id])) : null
  const publishedRounds = visibleRounds.filter(round => {
    if (latestPublished && latestPublished.get(round.world_id) !== round.id) return false
    return !candidates || candidates.has(round.world_id) || overviewWorldIds?.has(round.world_id)
  })
  if (ballotTaskId && !publishedRounds.some(round => round.task_id === ballotTaskId)) return []
  const investigations = new Map<string, PublicInvestigation>()
  const waitingForAuthor = new Set<string>()
  // Bound PostgREST URL sizes and page every dataset, including vote counts.
  for (let offset = 0; offset < publishedRounds.length; offset += 100) {
    const batch = publishedRounds.slice(offset, offset + 100)
    const taskIds = batch.map(r => r.task_id).filter((id): id is string => !!id)
    const worldIds = [...new Set(batch.map(r => r.world_id))]
    const assetTaskIds = ballotTaskId ? taskIds.filter(id => id === ballotTaskId) : taskIds
    // Another round only needs responses if it could make the latest round
    // private to its author. Keep that visibility check even on a historical link.
    const responseTaskIds = ballotTaskId ? [...new Set([
      ...assetTaskIds,
      ...batch.flatMap(round => round.task_id && roundVoteAccess({
        status: round.status, openedAt: round.opened_at, closesAt: round.closes_at,
        initiatorId: round.initiator_id, participantCount: 0, voteScope: 'all',
        discovererId: null, viewer, now,
      }).initiatorOnly ? [round.task_id] : []),
    ])] : taskIds
    const [worlds, tasks, assets, responses] = await Promise.all([
      readRows<WorldRow>((from, to) => admin.from('worlds').select('id,name,description,discoverer_name,discoverer_id,submitted_by,vote_scope,lifecycle_state').in('id', worldIds).order('id').range(from, to)),
      readRows<TaskRow>((from, to) => admin.from('signal_tasks').select('id,thread_id,prompt').in('id', taskIds).eq('is_published', true).order('id').range(from, to)),
      assetTaskIds.length ? readRows<AssetRow>((from, to) => admin.from('signal_task_assets').select('id,task_id,media,processed_url,display_url,asset_role,display_order').in('task_id', assetTaskIds).eq('is_selected', true).order('display_order').order('id').range(from, to)) : [],
      responseTaskIds.length ? readRows<ResponseRow>((from, to) => admin.from('signal_responses').select('task_id,user_id,selected_asset_id').in('task_id', responseTaskIds).order('id').range(from, to)) : [],
    ])
    const worldMap = new Map(worlds.map(w => [w.id, w]))
    const submitterId = (round: RoundRecord) => worldMap.get(round.world_id)?.submitted_by
      ?? firstPublished.get(round.world_id)?.initiatorId ?? round.initiator_id
    const creatorIds = [...new Set(worlds.map(w => w.discoverer_id).filter((id): id is string => !!id))]
    const [creators, submitters] = await Promise.all([
      creatorIds.length ? readRows<{ id: string; display_name: string | null; avatar_url: string | null }>(
        (from, to) => admin.from('voyager_profiles').select('id,display_name,avatar_url').in('id', creatorIds).order('id').range(from, to),
      ) : [],
      readExploreSubmitters(batch.map(submitterId)).catch(() => new Map<string, ExploreSubmitter>()),
    ])
    const creatorMap = new Map(creators.map(person => [person.id, person]))
    const taskMap = new Map(tasks.map(t => [t.id, t]))
    const assetMap = groupByTask(assets)
    const responseMap = groupByTask(responses)
    for (const r of batch) {
      const w = worldMap.get(r.world_id)
      const task = r.task_id ? taskMap.get(r.task_id) : undefined
      if (!w || !task) continue
      const resp = responseMap.get(task.id) ?? []
      const access = roundVoteAccess({
        status: w.lifecycle_state === 'syncing' ? r.status : 'cancelled',
        openedAt: r.opened_at, closesAt: r.closes_at, participantCount: resp.length,
        initiatorId: r.initiator_id, discovererId: w.discoverer_id,
        voteScope: w.vote_scope, viewer, now,
      })
      // Rounds are read in ascending order, so the latest published round controls visibility.
      if (access.initiatorOnly && !access.canVote) waitingForAuthor.add(w.id)
      else waitingForAuthor.delete(w.id)
      let inv = investigations.get(w.id)
      if (!inv) {
        inv = {
          id: task.thread_id, worldId: w.id, title: w.name, description: w.description,
          discovererName: creatorMap.get(w.discoverer_id ?? '')?.display_name?.trim() || w.discoverer_name,
          discovererAvatar: creatorMap.get(w.discoverer_id ?? '')?.avatar_url ?? null,
          originalSubmitter: submitters.get(submitterId(r)) ?? null,
          type: 'visual_match', voteScope: w.vote_scope, canParticipate: false, lockReason: null,
          days: [], searching: null, dreamcatcherId: r.dreamcatcher_id, roundBased: true,
          exploreRules: r.explore_rules,
        }
        investigations.set(w.id, inv)
      }
      const mySelection = resp.find(s => s.user_id === viewer?.id)?.selected_asset_id ?? null
      const distribution: Record<string, number> = {}
      resp.forEach(s => { distribution[s.selected_asset_id] = (distribution[s.selected_asset_id] ?? 0) + 1 })
      inv.days.push({
        dayIndex: r.round_number - 1, revealAt: r.opened_at, revealed: true,
        task: {
          id: task.id, type: 'visual_match', prompt: task.prompt,
          assets: (assetMap.get(task.id) ?? []).map(a => ({ id: a.id, media: a.media, processed_url: a.processed_url, display_url: a.display_url, asset_role: a.asset_role, display_order: a.display_order })),
          participantCount: resp.length, mySelection,
          distribution: mySelection || !access.publicOpen || viewer?.role === 'architect' ? distribution : null,
          closed: !access.publicOpen && !access.canVote, closeAt: r.closes_at, thread: null,
          roundNumber: r.round_number, canRespond: access.canVote, initiatorOnly: access.initiatorOnly,
        },
      })
      inv.canParticipate = access.canVote
      inv.lockReason = !viewer ? 'Log in with a registered account to vote.'
        : access.initiatorOnly ? 'Voting closed — only the original submitter can continue.' : null
    }
  }
  return [...investigations.entries()].flatMap(([worldId, inv]) =>
    !waitingForAuthor.has(worldId) && (includeHistory || overviewWorldIds?.has(worldId) || inv.days.some(d => !d.task.closed)) ? [inv] : [])
}

export async function advanceDreamcatcherRounds() {
  const { error } = await db().rpc('advance_dreamcatcher_rounds')
  if (error) throw new Error(error.message)
}
