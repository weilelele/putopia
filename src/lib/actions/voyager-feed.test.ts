import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FeedViewer } from '@/lib/voyager-feed'

type Row = { id: string; author_id: string; creator_id?: string; parent_id: string | null; reply_to_id?: string | null; body: string }
const state = vi.hoisted(() => ({ rows: [] as Row[], writes: [] as Row[], viewer: null as FeedViewer | null, after: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/server', () => ({ after: state.after }))
vi.mock('@/lib/architect-reply-notifications', () => ({ notifyArchitectReply: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/npc-repository', () => ({ getAllNpcIdentities: vi.fn() }))
vi.mock('@/lib/publishing-identity', () => ({ resolvePublishingIdentity: vi.fn() }))
vi.mock('@/lib/voyager-feed-server', () => ({ feedSession: async () => ({ viewer: state.viewer, db: {
  from: () => {
    const filters: [string, unknown][] = []
    const query = {
      select: () => query,
      eq: (key: string, value: unknown) => { filters.push([key,value]); return query },
      is: (key: string, value: unknown) => { filters.push([key,value]); return query },
      maybeSingle: async () => ({data:state.rows.find(row=>filters.every(([key,value])=>row[key as keyof Row]===value))??null,error:null}),
      insert: (row: Row) => { state.writes.push(row); return {select: () => ({single: async () => ({data:{id:row.id},error:null})})} },
    }
    return query
  },
} }) }))
import { createVoyagerPost } from './voyager-feed'
const actor='10000000-0000-4000-8000-000000000001', root='20000000-0000-4000-8000-000000000001', target='20000000-0000-4000-8000-000000000002', request='20000000-0000-4000-8000-000000000003'
function form(overrides: Partial<Record<string,string>> = {}) {
  const f=new FormData()
  for(const [key,value] of Object.entries({id:request,parentId:root,replyToId:target,body:'Specific answer',...overrides})) if (value !== undefined) f.set(key,value)
  return f
}
beforeEach(() => {
  vi.clearAllMocks();state.writes=[]
  state.viewer={id:actor,role:'architect',account_kind:'human',registered_at:'2026-01-01',display_name:'Architect',avatar_url:null}
  state.rows=[{id:root,author_id:actor,parent_id:null,body:'Root'},{id:target,author_id:'member',parent_id:root,body:'Question'}]
})
describe('Feed reply action boundaries (no external services)', () => {
  it('publishes as the verified person and binds both discussion and comment', async () => {
    expect(await createVoyagerPost(form())).toMatchObject({error:null,id:request})
    expect(state.writes).toEqual([expect.objectContaining({id:request,author_id:actor,creator_id:actor,parent_id:root,reply_to_id:target,body:'Specific answer'})])
    expect(state.after).toHaveBeenCalledOnce()
  })
  it.each(['missing','different-root'])('rejects a %s target before attempting a write', async kind => {
    if(kind==='missing') state.rows.pop();else state.rows[1].parent_id='other'
    expect((await createVoyagerPost(form())).outcome).toBe('rejected')
    expect(state.writes).toHaveLength(0);expect(state.after).not.toHaveBeenCalled()
  })
  it.each([{parentId:''},{replyToId:root},{replyToId:request},{replyToId:'invalid'},{authorId:'10000000-0000-4000-8000-000000000005'}])('rejects invalid target or author input %j',async extra=>{
    expect((await createVoyagerPost(form(extra))).error).toBeTruthy();expect(state.writes).toHaveLength(0)
  })
  it('confirms only the exact persisted request and does not send notifications again', async () => {
    state.rows.push({id:request,author_id:actor,creator_id:actor,parent_id:root,reply_to_id:target,body:'Specific answer'})
    expect(await createVoyagerPost(form())).toEqual({error:null,id:request})
    expect(state.writes).toHaveLength(0);expect(state.after).not.toHaveBeenCalled()
    for(const extra of [{replyToId:''},{parentId:'20000000-0000-4000-8000-000000000009'},{body:'Changed answer'}]) {
      expect((await createVoyagerPost(form(extra))).error).toBeTruthy()
    }
  })
  it('keeps ordinary post replies compatible and lets registered Applicants reply', async () => {
    state.viewer!.role='applicant'
    expect((await createVoyagerPost(form({replyToId:''}))).error).toBeNull()
    expect(state.writes[0]).toMatchObject({parent_id:root,reply_to_id:null,author_id:actor})
    // The shared notifier re-reads the persisted author and skips non-Architects.
    expect(state.after).toHaveBeenCalledOnce()
  })
  it('queues a direct NPC Architect reply without changing its public or creator identity', async () => {
    state.viewer!.account_kind='npc'
    expect((await createVoyagerPost(form())).error).toBeNull()
    expect(state.writes[0]).toMatchObject({author_id:actor,creator_id:actor})
    expect(state.after).toHaveBeenCalledOnce()
  })
  it('rejects guests and incomplete registration', async () => {
    state.viewer!.registered_at=null
    expect((await createVoyagerPost(form())).error).toBeTruthy()
    state.viewer=null
    expect((await createVoyagerPost(form())).error).toBeTruthy()
    expect(state.writes).toHaveLength(0)
  })
})
