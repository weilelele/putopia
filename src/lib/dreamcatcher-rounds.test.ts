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
  explore_replay_queue: [] as {world_id:string}[],
}
function mockClient(responses: typeof records.signal_responses = [], staged: typeof records.explore_replay_queue = []) {
  const calls: string[] = []
  state.client = createClient('https://database.invalid', 'test-only', {
    auth: { persistSession:false,autoRefreshToken:false },
    global: { fetch: async (input) => {
      const url=new URL(String(input)); const table=url.pathname.split('/').at(-1) as keyof typeof records
      calls.push(table)
      let rows = records[table]
      if (table === 'signal_responses') rows = responses
      if (table === 'explore_replay_queue') rows = staged
      const offset=Number(url.searchParams.get('offset')??0)
      const limit=Number(url.searchParams.get('limit')??500)
      return new Response(JSON.stringify(rows.slice(offset,offset+limit)),{status:200,headers:{'content-type':'application/json'}})
    } },
  })
  return calls
}
beforeEach(()=>mockClient())
describe('public round feed boundaries',()=>{
  it('hides an old ballot while its proposal waits to be replayed', async () => {
    mockClient([], [{world_id:'world'}])
    expect(await getRoundInvestigations({id:'owner',role:'applicant'},'world',true)).toEqual([])
  })
  it('removes zero-response rounds from everyone except the original submitter',async()=>{
    expect(await getRoundInvestigations(null)).toEqual([])
    expect(await getRoundInvestigations({id:'admin',role:'architect'})).toEqual([])
    expect((await getRoundInvestigations({id:'owner',role:'applicant'}))[0].days[0].task.canRespond).toBe(true)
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
