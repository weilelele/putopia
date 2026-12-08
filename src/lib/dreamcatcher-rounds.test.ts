import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
const state = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createAdminClient: () => state.client }))
import { getRoundInvestigations } from './dreamcatcher-rounds'

const opened = '2020-01-01T00:00:00Z'
const closed = '2020-01-02T00:00:00Z'
const records = {
  dreamcatcher_rounds: [{id:'round',world_id:'world',dreamcatcher_id:'room',initiator_id:'owner',round_number:2,status:'voting_open',task_id:'task',opened_at:opened,closes_at:closed}],
  worlds: [{id:'world',name:'Dream',description:'A long original dream description, preserved beyond the short title.\nA second line.',discoverer_name:'Owner',discoverer_id:'changed-owner',vote_scope:'voters',lifecycle_state:'syncing'}],
  voyager_profiles: [{id:'changed-owner',display_name:'Current nickname',avatar_url:'https://example.com/avatar.webp'}],
  signal_tasks: [{id:'task',thread_id:'thread',prompt:'Choose a signal'}],
  signal_task_assets: [{id:'asset',task_id:'task',media:'image',processed_url:'https://example.com/image.webp',display_url:null,asset_role:'option',display_order:0}],
  signal_responses: [] as {task_id:string;user_id:string;selected_asset_id:string}[],
}
function mockClient(responses: typeof records.signal_responses = [], overrides: Partial<Record<keyof typeof records, unknown[]>> = {}) {
  const calls: string[] = []
  state.client = createClient('https://database.invalid', 'test-only', {
    auth: { persistSession:false,autoRefreshToken:false },
    global: { fetch: async (input) => {
      const url=new URL(String(input)); const table=url.pathname.split('/').at(-1) as keyof typeof records
      calls.push(table)
      const rows=overrides[table] ?? (table==='signal_responses'?responses:records[table])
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
    mockClient([], {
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
  })
  it('does not load archived assets or votes when no round can be visible', async () => {
    const calls = mockClient()
    expect(await getRoundInvestigations({ id: 'owner', role: 'applicant' })).toEqual([])
    expect(calls).toEqual(['dreamcatcher_rounds'])
  })
  it('removes zero-response rounds from everyone except the original submitter',async()=>{
    expect(await getRoundInvestigations(null)).toEqual([])
    expect(await getRoundInvestigations({id:'admin',role:'architect'})).toEqual([])
    expect(await getRoundInvestigations({id:'owner',role:'applicant'})).toEqual([])
    const own=await getRoundInvestigations({id:'owner',role:'voyager'})
    expect(own[0].days[0].task.canRespond).toBe(true)
    expect(own[0].days[0].task.initiatorOnly).toBe(true)
  })
  it('preserves read-only history and does not serialize internal identifiers',async()=>{
    const rows=await getRoundInvestigations(null,'world',true)
    expect(rows[0].description).toBe(records.worlds[0].description)
    expect(rows[0].discovererName).toBe('Current nickname')
    expect(rows[0].discovererAvatar).toBe('https://example.com/avatar.webp')
    expect(rows[0]).not.toHaveProperty('discoverer_id')
    expect(rows[0].days[0].task.closed).toBe(true)
    expect(rows[0].days[0].task.canRespond).toBe(false)
    expect(rows[0].days[0].task.assets[0]).not.toHaveProperty('task_id')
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
