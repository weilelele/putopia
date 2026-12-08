import { beforeEach, describe, expect, it, vi } from 'vitest'

const state=vi.hoisted(()=>({caller:{role:'architect',account_kind:'human'},publicRole:'architect',writes:[] as Record<string,unknown>[],after:vi.fn(),notify:vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}))
vi.mock('next/server',()=>({after:state.after}))
vi.mock('@/lib/architect-reply-notifications',()=>({notifyArchitectReply:state.notify}))
vi.mock('@/lib/supabase/server',()=>({
  createClient:async()=>({auth:{getUser:async()=>({data:{user:{id:'actor'}}})},from:()=>{
    const q={select:()=>q,eq:()=>q,single:async()=>({data:{...state.caller,display_name:'Actor',avatar_url:null},error:null})};return q
  }}),
  createAdminClient:()=>({from:(table:string)=>{
    let writing=false
    const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{id:'npc',display_name:'NPC',avatar_url:null,account_kind:'npc',role:state.publicRole},error:null}),
      insert:(row:Record<string,unknown>)=>{writing=true;state.writes.push(row);return q},
      single:async()=>({data:writing ? {id:'saved-reply',...state.writes.at(-1)} : {id:'parent',subject_type:'intel',subject_id:'INT-1'},error:null})};
    if(!['comments','voyager_profiles'].includes(table))throw new Error('Unexpected test table')
    return q
  }}),
}))
import { postComment } from './comments'
beforeEach(()=>{vi.clearAllMocks();state.writes=[];state.caller={role:'architect',account_kind:'human'};state.publicRole='architect'})
describe('comment notification dispatch (isolated)',()=>{
  it.each(['architect','voyager'])('delegates final NPC %s eligibility to the persisted-author notifier',async role=>{
    state.publicRole=role
    expect((await postComment('intel','INT-1','Reply',{parentId:'parent',asProfileId:'npc'})).error).toBeNull()
    expect(state.writes[0]).toMatchObject({author_id:'npc',posted_by_id:'actor',parent_id:'parent'})
    expect(state.after).toHaveBeenCalledOnce()
    await state.after.mock.calls[0][0]()
    expect(state.notify).toHaveBeenCalledExactlyOnceWith({kind:'comment',id:'saved-reply'})
  })
  it('also delegates ordinary-member replies while keeping publishing permissions intact',async()=>{
    state.caller.role='applicant'
    expect((await postComment('intel','INT-1','Reply',{parentId:'parent'})).error).toBeNull()
    expect(state.after).toHaveBeenCalledOnce()
    expect((await postComment('intel','INT-1','Forbidden',{parentId:'parent',asProfileId:'npc'})).error).toBeTruthy()
    expect(state.writes).toHaveLength(1)
  })
  it('does not dispatch reply notifications for root comments',async()=>{
    expect((await postComment('intel','INT-1','Root comment')).error).toBeNull()
    expect(state.after).not.toHaveBeenCalled()
  })
})
