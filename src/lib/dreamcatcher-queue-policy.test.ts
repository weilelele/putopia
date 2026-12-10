import { describe, expect, it } from 'vitest'
import { deviceQueueOrder, isActiveDeviceSearch, isDeviceQueueEntry } from './dreamcatcher-queue-policy'
describe('public device queue', () => {
  it('keeps device work, including subsequent rounds', () => {
    for (const roundStatus of ['queued', 'processing']) expect(isDeviceQueueEntry({status: 'queued', roundStatus})).toBe(true)
  })
  it('removes finished device work even when generation is delayed or votes are pending', () => {
    for (const roundStatus of ['awaiting_assets', 'voting_open', 'awaiting_initiator_feedback', 'settled', 'cancelled', 'waiting_capacity']) expect(isDeviceQueueEntry({status: 'processing', roundStatus})).toBe(false)
  })
  it('keeps legacy waiting work but excludes legacy result and voting waits', () => {
    expect(isDeviceQueueEntry({status:'returning'})).toBe(true)
    expect(isDeviceQueueEntry({status:'awaiting_dispatch'})).toBe(false)
    expect(isDeviceQueueEntry({status:'awaiting_vote'})).toBe(false)
  })
  it('keeps a shared search active while its signals are outstanding', () => {
    const head = { status: 'awaiting_dispatch', roundStatus: 'awaiting_assets', sharedQueue: true }
    expect(isDeviceQueueEntry(head)).toBe(true)
    expect(isActiveDeviceSearch(head)).toBe(true)
    expect(isActiveDeviceSearch({ ...head, roundStatus: 'waiting_capacity' })).toBe(false)
  })
})


describe('queue overview order', () => {
  const jobs = [
    { id: 'new', status: 'queued', queuedAt: '2026-09-29T03:00:00Z' },
    { id: 'old', status: 'queued', queuedAt: '2026-09-29T01:00:00Z' },
    { id: 'middle', status: 'returning', roundStatus: 'queued', queuedAt: '2026-09-29T02:00:00Z' },
    { id: 'active', status: 'processing', roundStatus: 'processing', queuedAt: '2026-09-29T04:00:00Z' },
    { id: 'done', status: 'processing', roundStatus: 'awaiting_assets', queuedAt: '2026-09-29T00:00:00Z' },
  ]
  it('shows the current round and next two, excluding delayed signals', () => {
    expect(deviceQueueOrder(jobs).slice(0, 3).map(job => job.id)).toEqual(['active', 'old', 'middle'])
    expect(jobs[0].id).toBe('new')
  })
  it('shows the first three in actual queue order when idle', () => {
    expect(deviceQueueOrder(jobs.filter(job => job.id !== 'active')).slice(0, 3).map(job => job.id)).toEqual(['old', 'middle', 'new'])
  })
  it('lets incoming reports go next in arrival order without displacing the search already in progress', () => {
    const first = { id: 'first-report', status: 'awaiting_dispatch', roundStatus: 'waiting_capacity', sharedQueue: true, priorityReport: true, queuedAt: '2026-09-29T05:00:00Z' }
    const second = { ...first, id: 'second-report', queuedAt: '2026-09-29T06:00:00Z' }
    expect(deviceQueueOrder([second, ...jobs, first]).map(job => job.id)).toEqual(['active', 'first-report', 'second-report', 'old', 'middle', 'new'])
  })
  it('follows curated ranks ahead of unranked work, with new reports after the next highlight', () => {
    const staged = (id: string, queueRank: number | null, queuedAt: string, priorityReport = false) =>
      ({ id, status: 'awaiting_dispatch', roundStatus: 'waiting_capacity', sharedQueue: true, queueRank, queuedAt, priorityReport })
    const queue = [
      staged('ordinary-early', 2000, '2026-06-01T00:00:00Z'),
      staged('next-highlight', 1000, '2026-11-01T00:00:00Z'),
      staged('new-report', 1001, '2026-12-10T00:00:00Z', true),
      staged('unranked', null, '2026-05-01T00:00:00Z'),
      { id: 'round-two', status: 'awaiting_dispatch', roundStatus: 'waiting_capacity', sharedQueue: true, queuedAt: '2026-12-09T00:00:00Z' },
      jobs[3],
    ]
    expect(deviceQueueOrder(queue).map(job => job.id)).toEqual(['active', 'next-highlight', 'new-report', 'ordinary-early', 'unranked', 'round-two'])
  })
  it('preserves database timestamp precision within a millisecond', () => {
    expect(deviceQueueOrder([{id:'a', status:'queued', queuedAt:'2026-09-29T01:00:00.000200+00:00'}, {id:'b', status:'queued', queuedAt:'2026-09-29T01:00:00.000100+00:00'}]).map(job => job.id)).toEqual(['b', 'a'])
  })
  it('uses round id to break timestamp ties like the scheduler', () => {
    expect(deviceQueueOrder([{ id: 'a', status: 'queued', queuedAt: jobs[0].queuedAt, queueOrderId: 'z' }, { id: 'b', status: 'queued', queuedAt: jobs[0].queuedAt, queueOrderId: 'a' }]).map(job => job.id)).toEqual(['b', 'a'])
  })
})
