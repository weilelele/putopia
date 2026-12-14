import 'server-only'
import { createAdminClient } from '@/lib/supabase/server'
import { sendEmail } from '@/lib/email'
import { resolveUserEmail } from './world-confirmed-email'
import { buildDreamcatcherEmail, buildObservationRevisionEmail } from './dreamcatcher-email'

/** Deliver durable owner-only notices after their corresponding state change. */
export async function sendDreamcatcherNotifications() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any
  const result = { sent: 0, failed: 0 }
  const deadline = Date.now() + 35_000
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://multiverseco.org'
  for (let i = 0; i < 3 && Date.now() < deadline; i++) {
    const published = await admin.rpc('claim_dreamcatcher_notification')
    if (published.error) throw new Error(published.error.message)
    const revision = published.data ? null : await admin.rpc('claim_dreamcatcher_revision_mail')
    if (revision?.error) throw new Error(revision.error.message)
    const notice = published.data ?? revision?.data
    if (!notice) break
    const isRevision = !!revision?.data
    let failure: string | null = null
    let provider: string | null = null
    try {
      const to = await resolveUserEmail(admin, notice.initiatorId)
      if (!to) throw new Error('Original submitter has no deliverable email')
      if (!isRevision && notice.kind !== 'owner_reminder' && notice.kind !== 'search_paused' && Date.parse(notice.closesAt) <= Date.now()) throw new Error('Feedback window closed before delivery')
      const copy = isRevision ? buildObservationRevisionEmail({ ...notice, siteUrl }) : buildDreamcatcherEmail({ ...notice, siteUrl })
      const key = isRevision ? `dreamcatcher-input-revision/${notice.reviewId}`
        : `dreamcatcher-${notice.kind === 'search_paused' ? 'search-paused' : notice.kind === 'owner_reminder' ? 'owner-reminder' : 'ready'}/${notice.roundId}`
      const sent = await sendEmail({
        to, ...copy, idempotencyKey: key, timeoutMs: 15_000,
      })
      failure = sent.error
      provider = sent.id ?? null
    } catch (cause) {
      failure = cause instanceof Error ? cause.message : 'Notification failed'
    }
    const outcome = { p_lease: notice.leaseToken, p_provider: provider, p_error: failure }
    const { error: finishError } = isRevision
      ? await admin.rpc('finish_dreamcatcher_revision_mail', { p_review: notice.reviewId, ...outcome })
      : await admin.rpc('finish_dreamcatcher_notification', { p_round: notice.roundId, ...outcome })
    if (finishError) throw new Error(finishError.message)
    if (failure) result.failed++
    else result.sent++
  }
  return result
}
