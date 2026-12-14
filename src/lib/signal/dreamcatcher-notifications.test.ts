import { beforeEach, describe, expect, it, vi } from 'vitest'
const state = vi.hoisted(() => ({ rpc: vi.fn(), send: vi.fn(), resolve: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createAdminClient: () => ({ rpc: state.rpc }) }))
vi.mock('@/lib/email', () => ({ sendEmail: state.send }))
vi.mock('./world-confirmed-email', () => ({ resolveUserEmail: state.resolve }))
import { sendDreamcatcherNotifications } from './dreamcatcher-notifications'
import { buildDreamcatcherEmail } from './dreamcatcher-email'
const notice = { roundId: 'round', initiatorId: 'original', worldId: 'world', worldName: '<Dream>', roundNumber: 2, leaseToken: 'lease', closesAt: '2099-01-02T00:00:00Z' }
beforeEach(() => {
  vi.resetAllMocks()
  state.rpc.mockResolvedValue({ data: null, error: null })
  state.resolve.mockResolvedValue('owner@example.invalid')
  state.send.mockResolvedValue({ id: 'provider-id', error: null })
})
describe('only notify the original submitter when a round is published', () => {
  it('does not email when no eligible publication exists', async () => {
    expect(await sendDreamcatcherNotifications()).toEqual({ sent: 0, failed: 0 })
    expect(state.send).not.toHaveBeenCalled()
  })
  it('resolves only the immutable initiator and uses one stable provider key per round', async () => {
    state.rpc.mockResolvedValueOnce({ data: notice, error: null })
    expect(await sendDreamcatcherNotifications()).toEqual({ sent: 1, failed: 0 })
    expect(state.resolve.mock.calls[0][1]).toBe('original')
    expect(state.send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: 'owner@example.invalid', idempotencyKey: 'dreamcatcher-ready/round' }))
    expect(state.rpc).toHaveBeenCalledWith('finish_dreamcatcher_notification', expect.objectContaining({ p_round: 'round', p_lease: 'lease', p_provider: 'provider-id', p_error: null }))
  })
  it('records failure instead of falsely marking an undelivered email sent', async () => {
    state.rpc.mockResolvedValueOnce({ data: notice, error: null })
    state.send.mockResolvedValue({ error: 'Resend unavailable' })
    expect(await sendDreamcatcherNotifications()).toEqual({ sent: 0, failed: 1 })
    expect(state.rpc).toHaveBeenCalledWith('finish_dreamcatcher_notification', expect.objectContaining({ p_error: 'Resend unavailable' }))
  })
  it('sends a private revision CTA with one delivery key per rejection', async () => {
    state.rpc.mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: { ...notice, reviewId: 'review', closesAt: null }, error: null })
    expect(await sendDreamcatcherNotifications()).toEqual({ sent: 1, failed: 0 })
    expect(state.resolve.mock.calls[0][1]).toBe('original')
    expect(state.send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      to: 'owner@example.invalid', subject: 'Your Observation Needs a Revision', idempotencyKey: 'dreamcatcher-input-revision/review',
      html: expect.stringContaining('REVIEW OBSERVATION'), text: expect.stringContaining('/worlds/revision?observation=world'),
    }))
    expect(state.rpc).toHaveBeenCalledWith('finish_dreamcatcher_revision_mail', expect.objectContaining({ p_review: 'review', p_lease: 'lease' }))
  })
  it('sends a single author progress update for an off-queue provider review', async () => {
    state.rpc.mockResolvedValueOnce({ data: { ...notice, kind: 'search_paused', taskId: null, closesAt: null }, error: null })
    expect(await sendDreamcatcherNotifications()).toEqual({ sent: 1, failed: 0 })
    expect(state.resolve.mock.calls[0][1]).toBe('original')
    expect(state.send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      to: 'owner@example.invalid', subject: 'An Update on Your Observation', idempotencyKey: 'dreamcatcher-search-paused/round',
      text: expect.stringContaining('No action is needed. We’ll email you once voting opens.'),
      html: expect.stringContaining('/worlds/revision?observation=world'),
    }))
    expect(state.rpc).toHaveBeenCalledWith('finish_dreamcatcher_notification', expect.objectContaining({ p_round: 'round', p_lease: 'lease' }))
  })
  it('escapes world names and produces a result link without leaking unpublished media', () => {
    const copy = buildDreamcatcherEmail({ ...notice, siteUrl: 'https://example.com' })
    expect(copy.html).toContain('&lt;Dream&gt;')
    expect(copy.html).not.toContain('<Dream>')
    expect(copy.text).toContain('https://example.com/worlds?observation=world')
    expect(copy.html.match(/<img /g)).toHaveLength(2)
    expect(copy.html).toContain('/assets/vi-icon.png')
    expect(copy.html).toContain('/assets/vi-wordmark.png')
    expect(copy.html).not.toContain('source_asset_id')
    const branded = buildDreamcatcherEmail({ ...notice, arrayName: 'London Dreamcatcher', siteUrl: 'https://example.com' })
    expect(branded.text).toContain('The London Parallax Array has received')
    expect(branded.subject).toBe('Your Observation Has Returned a Signal — Round 2')
    expect(branded.html).not.toContain('Dreamcatcher')
  })
  it('describes recorded clips and adds a round suffix only after the first ballot', () => {
    const first = buildDreamcatcherEmail({ ...notice, roundNumber: 1, siteUrl: 'https://example.com' })
    expect(first.subject).toBe('Your Observation Has Returned a Signal')
    expect(first.html).not.toContain('ROUND 1')
    expect(first.text).toContain('Watch the captured clips')
    expect(first.html).toContain('Watch the captured clips')
    const fifth = buildDreamcatcherEmail({ ...notice, roundNumber: 5, siteUrl: 'https://example.com' })
    expect(fifth.subject).toBe('Your Observation Has Returned a Signal — Round 5')
  })
})
