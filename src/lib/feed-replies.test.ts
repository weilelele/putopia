import { describe, expect, it } from 'vitest'
import { groupFeedReplies, loadFeedReplyContext } from './feed-replies'
import type { FeedEntry } from './voyager-feed'

const entry = (id: string, replyTo: string | null = null, day = 1, parent = 'post'): FeedEntry => ({
  id, parent_id: parent, reply_to_id: replyTo, author_id: id, body: id,
  created_at: `2026-12-${String(day).padStart(2, '0')}T00:00:00.000001Z`, updated_at: '',
  display_name: id, avatar_url: null, image_path: null, author_role: 'voyager',
  like_count: 0, reply_count: 0, liked: false, down_count: 0, downvoted: false,
})
const order = (nodes: ReturnType<typeof groupFeedReplies>): string[] => nodes.flatMap(node => [node.entry.id, ...order(node.replies)])

describe('Feed comment threads', () => {
  it('places each of the three answers below its own question, keeping root and reply order like Intel', () => {
    const roots = [entry('a', null, 1), entry('b', null, 2), entry('c', null, 3)]
    const newestFirst = [entry('c-answer', 'c', 8), entry('a-answer-2', 'a', 7), entry('b-answer', 'b', 6), entry('a-answer-1', 'a', 5), ...roots.reverse()]
    const threads = groupFeedReplies(newestFirst)
    expect(order(threads)).toEqual(['c', 'c-answer', 'b', 'b-answer', 'a', 'a-answer-1', 'a-answer-2'])
    expect(newestFirst[0].id).toBe('c-answer')
  })
  it('handles replies to replies without losing the exact target', () => {
    const threads = groupFeedReplies([entry('followup', 'answer', 3), entry('answer', 'question', 2), entry('question')])
    expect(threads[0].replies[0].replies[0].entry.reply_to_id).toBe('answer')
    expect(order(threads)).toEqual(['question', 'answer', 'followup'])
  })
  it('does not hide replies whose target was deleted or attach them to a different post', () => {
    const threads = groupFeedReplies([entry('orphan', 'deleted', 4), entry('cross-post', 'foreign', 3), entry('legacy', null, 2)], [entry('foreign', null, 1, 'other-post')])
    expect(threads.find(node => node.entry.id === 'cross-post')?.replies).toEqual([])
    expect(order(threads)).toContain('orphan')
    expect(order(threads)).toContain('legacy')
  })
  it('keeps every row visible once even with malformed cyclic or self references', () => {
    const entries = [entry('a', 'b'), entry('b', 'a'), entry('self', 'self')]
    expect(order(groupFeedReplies(entries)).sort()).toEqual(['a', 'b', 'self'])
  })
  it('prefers the real cursor row over an older context copy and never duplicates it', () => {
    const question = { ...entry('question'), body: 'Edited', like_count: 3 }
    const threads = groupFeedReplies([entry('answer', 'question', 2), question], [entry('question')])
    expect(order(threads)).toEqual(['question', 'answer'])
    expect(threads[0].entry).toBe(question)
  })
})

describe('paginated reply ancestry (in-memory reads only)', () => {
  it('fetches a shared older parent once for a full page and follows its ancestors', async () => {
    const entries = Array.from({ length: 20 }, (_, n) => entry(`answer-${n}`, 'older-answer', 5))
    const rows = [entry('older-answer', 'question', 2), entry('question')]
    const reads: string[][] = []
    const context = await loadFeedReplyContext(entries, async ids => { reads.push(ids); return rows.filter(row => ids.includes(row.id)) })
    expect(reads).toEqual([['older-answer'], ['question']])
    expect(context.map(row => row.id)).toEqual(['older-answer', 'question'])
    expect(entries).toHaveLength(20)
    expect(groupFeedReplies(entries, context)[0].entry.id).toBe('question')
    expect(order(groupFeedReplies(entries, context))).toHaveLength(22)
  })
  it('does not fetch already-loaded targets and stops at missing targets or cycles', async () => {
    const calls: string[][] = []
    const read = async (ids: string[]) => { calls.push(ids); return [entry('a', 'b'), entry('b', 'a')].filter(row => ids.includes(row.id)) }
    expect(await loadFeedReplyContext([entry('a', 'b'), entry('b', 'a')], read)).toEqual([])
    await loadFeedReplyContext([entry('answer', 'a')], read)
    expect(calls).toEqual([['a'], ['b']])
    calls.length = 0
    expect(await loadFeedReplyContext([entry('orphan', 'missing')], read)).toEqual([])
    expect(calls).toEqual([['missing']])
  })
  it('rejects ancestor rows from another post', async () => {
    expect(await loadFeedReplyContext([entry('answer', 'foreign')], async () => [entry('foreign', null, 1, 'other-post')])).toEqual([])
  })
})
