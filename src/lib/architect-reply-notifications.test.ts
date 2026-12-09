import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  rows: {} as Record<string, Record<string, unknown>[]>,
  email: vi.fn(), push: vi.fn(), user: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/tracked-email', () => ({ sendTrackedEmail: state.email }))
vi.mock('@/lib/push/apns', () => ({ sendPushToUser: state.push }))
vi.mock('@/lib/supabase/server', () => ({ createAdminClient: () => ({
  from: (table: string) => {
    const filters: [string, unknown][] = []
    const query = {
      select: () => query,
      eq: (key: string, value: unknown) => { filters.push([key, value]); return query },
      maybeSingle: async () => ({ data: state.rows[table]?.find(row => filters.every(([key, value]) => row[key] === value)) ?? null, error: null }),
    }
    return query
  },
  auth: { admin: { getUserById: state.user } },
}) }))
import { notifyArchitectReply } from './architect-reply-notifications'

beforeEach(() => {
  vi.resetAllMocks()
  state.rows = {
    comments: [
      { id: 'reply', author_id: 'architect', parent_id: 'parent', body: '<hello> & goodbye', subject_type: 'intel', subject_id: 'INT-1', is_visible: true },
      { id: 'parent', author_id: 'member', subject_type: 'intel', subject_id: 'INT-1', is_visible: true },
    ],
    voyager_profiles: [
      { id: 'architect', role: 'architect', account_kind: 'human', display_name: 'Weile' },
      { id: 'member', role: 'applicant', account_kind: 'human', display_name: '<Member>', email: 'old@example.invalid' },
      { id: 'npc', role: 'architect', account_kind: 'npc', display_name: 'Ryo' },
    ],
  }
  state.email.mockResolvedValue({ error: null, sent: true, skipped: false })
  state.push.mockResolvedValue({ delivered: 1 })
  state.user.mockResolvedValue({ data: { user: { email: 'current@example.invalid' } } })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('independent Architect reply notifications', () => {
  it('sends email even when push succeeds, using the current Auth email and reply-specific key', async () => {
    expect(await notifyArchitectReply({ kind: 'comment', id: 'reply' })).toEqual({ email: 'sent', push: 'sent' })
    expect(state.email).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      subject: 'Architect Weile replied to your comment',
      eventKey: 'architect-reply/comment/reply', recipient: 'current@example.invalid', userId: 'member', category: 'architect_reply',
    }))
    expect(state.email.mock.calls[0][0].html).toContain('&lt;hello&gt; &amp; goodbye')
    expect(state.email.mock.calls[0][0].html).toContain('&lt;Member&gt;')
    expect(state.email.mock.calls[0][0].text).toContain('/intel/INT-1')
    expect(state.email.mock.calls[0][0].html).toContain('Architect Weile replied to your comment')
    expect(state.email.mock.calls[0][0].text).toContain('Architect Weile replied to your comment')
    expect(state.push).toHaveBeenCalledWith('member', expect.objectContaining({ title: 'Architect Weile replied' }))
  })
  it('starts email without waiting for an unresolved push', async () => {
    let finishPush!: (value: { delivered: number }) => void
    state.push.mockReturnValue(new Promise(resolve => { finishPush = resolve }))
    const result = notifyArchitectReply({ kind: 'comment', id: 'reply' })
    await vi.waitFor(() => expect(state.email).toHaveBeenCalledOnce())
    finishPush({ delivered: 1 })
    expect((await result).email).toBe('sent')
  })
  it('does not let a push exception suppress email', async () => {
    state.push.mockRejectedValue(new Error('APNs unavailable'))
    expect(await notifyArchitectReply({ kind: 'comment', id: 'reply' })).toEqual({ email: 'sent', push: 'failed' })
  })
  it('records email failure without losing push or rejecting the already-published reply', async () => {
    state.email.mockResolvedValue({ error: 'Provider unavailable', sent: false, skipped: false })
    expect(await notifyArchitectReply({ kind: 'comment', id: 'reply' })).toEqual({ email: 'failed', push: 'sent' })
  })
  it('handles a duplicate tracked email as skipped', async () => {
    state.email.mockResolvedValue({ error: null, sent: false, skipped: true })
    expect((await notifyArchitectReply({ kind: 'comment', id: 'reply' })).email).toBe('skipped')
  })
  it('notifies a Feed post author using its thread URL', async () => {
    state.rows.voyager_feed_entries = [
      { id: 'reply', author_id: 'architect', creator_id: 'architect', parent_id: 'post', body: 'A short reply.' },
      { id: 'post', author_id: 'member', parent_id: null },
    ]
    await notifyArchitectReply({ kind: 'feed', id: 'reply' })
    expect(state.email).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ subject: 'Architect Weile replied to your post', eventKey: 'architect-reply/feed/reply', text: expect.stringContaining('/voyagers/posts/post') }))
  })
  it('preserves human Architect publishing through an NPC identity', async () => {
    Object.assign(state.rows.comments[0], { author_id: 'npc', posted_by_id: 'architect' })
    await notifyArchitectReply({ kind: 'comment', id: 'reply' })
    expect(state.email.mock.calls[0][0].subject).toBe('Architect Ryo replied to your comment')
  })
  it.each(['applicant', 'voyager', 'guest'])('does not notify for public role %s even when a human Architect publishes', async role => {
    Object.assign(state.rows.comments[0], { author_id: 'npc', posted_by_id: 'architect' })
    Object.assign(state.rows.voyager_profiles[2], { role, display_name: 'Luke' })
    expect((await notifyArchitectReply({ kind: 'comment', id: 'reply' })).reason).toBe('Public author is not an Architect')
    expect(state.email).not.toHaveBeenCalled(); expect(state.push).not.toHaveBeenCalled()
  })
  it('uses the confirmed role when the author has no display name', async () => {
    state.rows.voyager_profiles[0].display_name = null
    await notifyArchitectReply({ kind: 'comment', id: 'reply' })
    expect(state.email.mock.calls[0][0].subject).toBe('Architect replied to your comment')
  })
  it.each(['human', 'npc'])('notifies when the public Architect account kind is %s', async account_kind => {
    state.rows.voyager_profiles[0].account_kind = account_kind
    expect(await notifyArchitectReply({ kind: 'comment', id: 'reply' })).toEqual({ email:'sent', push:'sent' })
  })
  it('notifies for a direct Ryo reply without a separate human publisher', async () => {
    Object.assign(state.rows.comments[0], { author_id:'npc', posted_by_id:null })
    await notifyArchitectReply({kind:'comment',id:'reply'})
    expect(state.email).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({subject:'Architect Ryo replied to your comment',userId:'member'}))
  })
  it('does not let the actual publisher role or kind override the public Architect', async () => {
    Object.assign(state.rows.comments[0], { author_id:'npc', posted_by_id:'architect' })
    Object.assign(state.rows.voyager_profiles[0], { role:'voyager',account_kind:'npc' })
    expect((await notifyArchitectReply({kind:'comment',id:'reply'})).email).toBe('sent')
    expect(state.email.mock.calls[0][0].subject).toBe('Architect Ryo replied to your comment')
  })
  it('treats self-replies by public author, so Ryo can notify the human who published for him', async () => {
    Object.assign(state.rows.comments[0], { author_id:'npc',posted_by_id:'architect' })
    state.rows.comments[1].author_id='architect'
    expect((await notifyArchitectReply({kind:'comment',id:'reply'})).email).toBe('sent')
    expect(state.email.mock.calls[0][0].userId).toBe('architect')
  })
  it.each(['self', 'hidden', 'mismatched', 'deleted', 'top-level'])('skips invalid reply context: %s', async kind => {
    if (kind === 'self') state.rows.comments[1].author_id = 'architect'
    if (kind === 'hidden') state.rows.comments[1].is_visible = false
    if (kind === 'mismatched') state.rows.comments[1].subject_id = 'INT-2'
    if (kind === 'deleted') state.rows.comments.pop()
    if (kind === 'top-level') state.rows.comments[0].parent_id = null
    expect((await notifyArchitectReply({ kind: 'comment', id: 'reply' })).email).toBe('skipped')
    expect(state.email).not.toHaveBeenCalled()
  })
  it('uses the profile email if the Auth lookup is unavailable', async () => {
    state.user.mockRejectedValue(new Error('Auth unavailable'))
    await notifyArchitectReply({ kind: 'comment', id: 'reply' })
    expect(state.email.mock.calls[0][0].recipient).toBe('old@example.invalid')
  })
  it('still sends push when the recipient has no email', async () => {
    state.rows.voyager_profiles[1].email = null
    state.user.mockResolvedValue({ data: { user: {} } })
    expect(await notifyArchitectReply({ kind: 'comment', id: 'reply' })).toEqual({ email: 'skipped', push: 'sent' })
    expect(state.email).not.toHaveBeenCalled()
  })
})


describe('Feed comment recipient binding', () => {
  beforeEach(() => {
    state.rows.voyager_feed_entries = [
      { id:'reply',author_id:'npc',creator_id:'architect',parent_id:'post',reply_to_id:'question',body:'Specific answer.' },
      { id:'post',author_id:'architect',parent_id:null },
      { id:'question',author_id:'member',parent_id:'post',body:'Specific question.' },
    ]
  })
  it('uses the comment author even when the Architect owns the root post', async () => {
    expect(await notifyArchitectReply({kind:'feed',id:'reply'})).toEqual({email:'sent',push:'sent'})
    expect(state.email).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({userId:'member',subject:'Architect Ryo replied to your comment',text:expect.stringContaining('/voyagers/posts/post')}))
    expect(state.push).toHaveBeenCalledWith('member',expect.objectContaining({route:'/voyagers/posts/post'}))
  })
  it.each(['deleted','different-post','root','self'])('never falls back to the root recipient for %s targets', async kind => {
    state.rows.voyager_feed_entries[1].author_id='member'
    if(kind==='deleted') state.rows.voyager_feed_entries.pop()
    if(kind==='different-post') state.rows.voyager_feed_entries[2].parent_id='other-post'
    if(kind==='root') state.rows.voyager_feed_entries[2].parent_id=null
    if(kind==='self') state.rows.voyager_feed_entries[2].author_id='npc'
    expect((await notifyArchitectReply({kind:'feed',id:'reply'})).email).toBe('skipped')
    expect(state.email).not.toHaveBeenCalled();expect(state.push).not.toHaveBeenCalled()
  })
})


it('notifies for a Feed NPC Architect author even when the creator is that NPC', async () => {
  state.rows.voyager_feed_entries=[
    {id:'reply',author_id:'npc',creator_id:'npc',parent_id:'post',reply_to_id:'question',body:'Specific answer.'},
    {id:'post',author_id:'architect',parent_id:null},
    {id:'question',author_id:'member',parent_id:'post'},
  ]
  expect((await notifyArchitectReply({kind:'feed',id:'reply'})).email).toBe('sent')
  expect(state.email.mock.calls[0][0]).toMatchObject({userId:'member',subject:'Architect Ryo replied to your comment'})
})

it('does not email an NPC recipient', async () => {
  state.rows.comments[1].author_id='npc'
  expect((await notifyArchitectReply({kind:'comment',id:'reply'})).reason).toBe('No human recipient')
  expect(state.email).not.toHaveBeenCalled();expect(state.push).not.toHaveBeenCalled()
})
