import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
const state = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createAdminClient: () => state.client, createClient: async () => state.client }))
import { getRoundInvestigations } from './dreamcatcher-rounds'

const opened = '2020-01-01T00:00:00Z'
const closed = '2020-01-02T00:00:00Z'
const recordedResponse = { task_id: 'task', user_id: 'voter', selected_asset_id: 'asset' }
const records = {
  dreamcatcher_rounds: [{id:'round',world_id:'world',dreamcatcher_id:'room',initiator_id:'owner',round_number:2,status:'voting_open',task_id:'task',opened_at:opened,closes_at:closed,explore_cycle:1}],
  worlds: [{id:'world',name:'Dream',description:'A long original dream description, preserved beyond the short title.\nA second line.',discoverer_name:'Owner',discoverer_id:'changed-owner',submitted_by:'owner' as string | null,vote_scope:'voters',lifecycle_state:'syncing'}],
  voyager_profiles: [{id:'changed-owner',display_name:'Current nickname',avatar_url:'https://example.com/avatar.webp'},{id:'owner',display_name:'Original nickname',avatar_url:'https://example.com/owner.webp'}],
  account_deletions: [] as {user_id:string}[],
  signal_tasks: [{id:'task',thread_id:'thread',prompt:'Choose a signal'}],
  signal_task_assets: [{id:'asset',task_id:'task',media:'image',processed_url:'https://example.com/image.webp',display_url:null,asset_role:'option',display_order:0}],
  signal_responses: [] as {task_id:string;user_id:string;selected_asset_id:string}[],
  explore_replay_queue: [] as {world_id:string}[],
}
function mockClient(responses: typeof records.signal_responses = [], staged: typeof records.explore_replay_queue = [], deletions: typeof records.account_deletions = [], legacy = false, overrides: Partial<Record<keyof typeof records, unknown[]>> = {}) {
  const calls: string[] = []
  state.client = createClient('https://database.invalid', 'test-only', {
    auth: { persistSession:false,autoRefreshToken:false },
    global: { fetch: async (input) => {
      const url=new URL(String(input)); const table=url.pathname.split('/').at(-1) as keyof typeof records
      calls.push(table)
      let rows = records[table]
      if (table === 'signal_responses') rows = responses
      if (table === 'explore_replay_queue') rows = staged
      if (table === 'account_deletions') rows = deletions
      if (legacy && table === 'worlds') rows = records.worlds.map(world => ({ ...world, submitted_by: null }))
      if (legacy && table === 'dreamcatcher_rounds') {
        const oldest = { ...records.dreamcatcher_rounds[0], opened_at: '2019-01-01T00:00:00Z' }
        rows = [oldest, { ...oldest, id:'replayed', initiator_id:'changed-owner', opened_at:opened, explore_cycle:2 }]
      }
      rows = (overrides[table] ?? rows) as typeof rows
      const taskIds = url.searchParams.get('task_id')?.match(/^in\.\((.*)\)$/)?.[1]?.split(',')
      if (taskIds && (table === 'signal_task_assets' || table === 'signal_responses')) {
        rows = rows.filter(row => 'task_id' in row && taskIds.includes(String(row.task_id))) as typeof rows
      }
      const offset=Number(url.searchParams.get('offset')??0)
      const limit=Number(url.searchParams.get('limit')??500)
      return new Response(JSON.stringify(rows.slice(offset,offset+limit)),{status:200,headers:{'content-type':'application/json'}})
    } },
  })
  return calls
}
beforeEach(()=>mockClient())
describe('public round feed boundaries',()=>{
  it('keeps earlier published days when a world still has an open round', async () => {
    mockClient([], [], [], false, {
      dreamcatcher_rounds: [
        { ...records.dreamcatcher_rounds[0], id: 'past', task_id: 'past-task', round_number: 1, status: 'settled' },
        { ...records.dreamcatcher_rounds[0], closes_at: new Date(Date.now() + 60_000).toISOString() },
      ],
      signal_tasks: [records.signal_tasks[0], { ...records.signal_tasks[0], id: 'past-task' }],
    })
    const rows = await getRoundInvestigations({ id: 'reader', role: 'applicant' })
    expect(rows).toHaveLength(1)
    expect(rows[0].days.map(day => day.task.id)).toEqual(['past-task', 'task'])
    expect(rows[0].days[0].task.closed).toBe(true)
    expect(rows[0].days[1].task.closed).toBe(false)
    expect(rows[0].days[1].task.canRespond).toBe(false)
    const overview = await getRoundInvestigations({ id: 'reader', role: 'applicant' }, undefined, false, new Set())
    expect(overview[0].days.map(day => day.task.id)).toEqual(['task'])
  })
  it('loads assets and vote rows for the requested ballot while retaining round links', async () => {
    const historical = { ...records.dreamcatcher_rounds[0], id: 'past', task_id: 'past-task', round_number: 1, status: 'settled' }
    const current = { ...records.dreamcatcher_rounds[0], closes_at: new Date(Date.now() + 60_000).toISOString() }
    mockClient([recordedResponse, { ...recordedResponse, task_id: 'past-task' }], [], [], false, {
      dreamcatcher_rounds: [historical, current],
      signal_tasks: [{ ...records.signal_tasks[0], id: 'past-task' }, records.signal_tasks[0]],
      signal_task_assets: [{ ...records.signal_task_assets[0], id: 'old-asset', task_id: 'past-task' }, records.signal_task_assets[0]],
    })
    const [ballot] = await getRoundInvestigations({ id: 'voter', role: 'voyager' }, 'world', true, undefined, 'task')
    expect(ballot.days.map(day => day.task.id)).toEqual(['past-task', 'task'])
    expect(ballot.days.map(day => day.task.assets.map(asset => asset.id))).toEqual([[], ['asset']])
    expect(ballot.days.map(day => day.task.participantCount)).toEqual([0, 1])
    expect(ballot.days[1].task.distribution).toEqual({ asset: 1 })
    const [previous] = await getRoundInvestigations(null, 'world', true, undefined, 'past-task')
    expect(previous.days.map(day => day.task.assets.map(asset => asset.id))).toEqual([['old-asset'], []])
  })

  it('keeps the latest author-only round private even when opening a historical ballot', async () => {
    mockClient([], [], [], false, {
      dreamcatcher_rounds: [
        { ...records.dreamcatcher_rounds[0], id: 'past', task_id: 'past-task', round_number: 1, status: 'settled' },
        records.dreamcatcher_rounds[0],
      ],
      signal_tasks: [{ ...records.signal_tasks[0], id: 'past-task' }, records.signal_tasks[0]],
    })
    expect(await getRoundInvestigations(null, 'world', true, undefined, 'past-task')).toEqual([])
    expect(await getRoundInvestigations({ id: 'owner', role: 'voyager' }, 'world', true, undefined, 'past-task')).toHaveLength(1)
  })

  it('does not load archived assets or votes when no round can be visible', async () => {
    const calls = mockClient()
    expect(await getRoundInvestigations({ id: 'reader', role: 'applicant' })).toEqual([])
    expect(calls).toEqual(['dreamcatcher_rounds', 'explore_replay_queue'])
  })
  it('keeps a closed ballot status for an ongoing observation in Mine', async () => {
    mockClient([recordedResponse])
    const viewer = { id: 'owner', role: 'applicant' }
    const overview = await getRoundInvestigations(viewer, undefined, false, new Set(['world']))
    expect(overview[0].days[0].task.closed).toBe(true)
    expect(overview[0].days[0].task.participantCount).toBe(1)
    expect(await getRoundInvestigations(viewer, undefined, false, new Set())).toEqual([])
  })
  it('hides an old ballot while its proposal waits to be replayed', async () => {
    mockClient([], [{world_id:'world'}])
    expect(await getRoundInvestigations({id:'owner',role:'applicant'},'world',true)).toEqual([])
  })
  it('removes zero-response rounds from everyone except the original submitter',async()=>{
    expect(await getRoundInvestigations(null)).toEqual([])
    expect(await getRoundInvestigations({id:'admin',role:'architect'})).toEqual([])
    expect(await getRoundInvestigations(null, 'world', true)).toEqual([])
    expect(await getRoundInvestigations({id:'admin',role:'architect'}, 'world', true)).toEqual([])
    expect((await getRoundInvestigations({id:'owner',role:'applicant'}))[0].days[0].task.canRespond).toBe(true)
    const own=await getRoundInvestigations({id:'owner',role:'voyager'})
    expect(own[0].days[0].task.canRespond).toBe(true)
    expect(own[0].days[0].task.initiatorOnly).toBe(true)
  })
  it('preserves read-only history and does not serialize internal identifiers',async()=>{
    mockClient([recordedResponse])
    const rows=await getRoundInvestigations(null,'world',true)
    expect(rows[0].description).toBe(records.worlds[0].description)
    expect(rows[0].discovererName).toBe('Current nickname')
    expect(rows[0].discovererAvatar).toBe('https://example.com/avatar.webp')
    expect(rows[0].originalSubmitter).toEqual({profileId:'owner',name:'Original nickname',avatar:'https://example.com/owner.webp'})
    expect(rows[0]).not.toHaveProperty('discoverer_id')
    expect(rows[0].days[0].task.closed).toBe(true)
    expect(rows[0].days[0].task.canRespond).toBe(false)
    expect(rows[0].days[0].task.assets[0]).not.toHaveProperty('task_id')
  })
  it('keeps historical votes available when the original author has deleted their profile', async () => {
    mockClient([recordedResponse], [], [{user_id:'owner'}])
    const rows = await getRoundInvestigations(null, 'world', true)
    expect(rows[0].originalSubmitter).toBeNull()
    expect(rows[0].days[0].task.id).toBe('task')
  })
  it('uses the oldest published submitter if a legacy replay has no original submission link', async () => {
    mockClient([recordedResponse], [], [], true)
    const rows = await getRoundInvestigations(null, 'world', true)
    expect(rows[0].originalSubmitter?.profileId).toBe('owner')
    expect(rows[0].days).toHaveLength(1)
  })
  it('counts all responses beyond the API page cap so owner fallback cannot falsely reopen',async()=>{
    const calls=mockClient(Array.from({length:1101},(_,i)=>({task_id:'task',user_id:`voter-${i}`,selected_asset_id:'asset'})))
    const rows=await getRoundInvestigations({id:'owner',role:'applicant'},'world',true)
    expect(rows[0].days[0].task.participantCount).toBe(1101)
    expect(rows[0].days[0].task.initiatorOnly).toBe(false)
    expect(rows[0].days[0].task.distribution).toEqual({asset:1101})
    expect(calls.filter(t=>t==='signal_responses')).toHaveLength(3)
  })
})
