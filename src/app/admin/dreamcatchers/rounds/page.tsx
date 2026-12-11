import { requireDreamcatcherArchitect } from '@/lib/dreamcatcher-admin'
import { createAdminClient } from '@/lib/supabase/server'
import { recoverDreamcatcherWithWorldLab, retryDreamcatcherGeneration } from '@/lib/actions/dreamcatcher-admin'
import { ArchiveButton } from '@/components/archive-button'
import { ArchiveLinkButton } from '@/components/archive-link-button'
import { WorldObservationLink } from '@/components/world-observation-link'
import { ArchiveCard } from '@/components/archive-card'
import { readInputReviewFindings } from '@/lib/observation-input-review'
export const dynamic = 'force-dynamic'

export default async function DreamcatcherRoundsAdminPage() {
  await requireDreamcatcherArchitect()
  const worldlabEnabled = process.env.PARALLAX_GENERATION_PROVIDER === 'worldlab'
  const recoveryEnabled = worldlabEnabled && !!process.env.DREAMCATCHER_WORLDLAB_TOKEN?.trim() && process.env.VERCEL_ENV !== 'preview'
  const generationColumns = worldlabEnabled ? ',cosmo_request_id,worldlab_recovered_at' : ''
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any
  const [{ data, error }, { data: reviews, error: reviewError }] = await Promise.all([
    db.from('dreamcatcher_generation_requests')
      .select(`id,status,attempt,last_error,created_at,dreamcatcher_rounds!inner(world_id,round_number,status)${generationColumns}`)
      .neq('dreamcatcher_rounds.status', 'input_rejected').order('created_at', { ascending: false }).limit(100),
    db.from('dreamcatcher_input_reviews').select('id,request_id,findings,needs_revision,mail_status,dreamcatcher_rounds!inner(world_id,round_number)')
      .eq('dreamcatcher_rounds.status', 'input_rejected').is('resolved_at', null).order('needs_revision').order('created_at'),
  ])
  if (error) throw new Error('Parallax Array migration or round records are unavailable')
  if (reviewError && !['42P01', 'PGRST205'].includes(reviewError.code)) throw new Error('WorldLab input reviews are unavailable')
  type Review = { id: string; request_id: string; findings: unknown; needs_revision: boolean; mail_status: string;
    dreamcatcher_rounds: { world_id: string; round_number: number } }
  const openReviews = (reviews ?? []) as Review[]
  const rows = (data ?? []) as {
    id: string; status: string; attempt: number; last_error: string | null;
    cosmo_request_id?: number | null; worldlab_recovered_at?: string | null;
    dreamcatcher_rounds: { world_id: string; round_number: number; status: string };
  }[]
  return <main className="main pilot-archive-page archive-detail-page">
    <h1>Parallax Array rounds</h1>
    <ArchiveLinkButton href="/admin/dreamcatchers" variant="ghost">BACK TO DEVICES</ArchiveLinkButton>
    {worldlabEnabled && !recoveryEnabled && <p>WorldLab generation is unavailable in this environment.</p>}
    {recoveryEnabled && <p>Before moving a failed Cosmo round to WorldLab, check its existing request. Moving it starts a new generation.</p>}
    {openReviews.length > 0 && <section aria-labelledby="input-reviews-heading">
      <h2 id="input-reviews-heading">WorldLab input reviews</h2>
      {openReviews.map(review => {
        const findings = readInputReviewFindings(review.findings)
        return <ArchiveCard key={review.id} className="archive-inline-panel">
          <WorldObservationLink worldId={review.dreamcatcher_rounds.world_id} className="archive-button archive-button--ghost archive-button--default">{review.dreamcatcher_rounds.world_id} · ROUND {review.dreamcatcher_rounds.round_number}</WorldObservationLink>
          <p>{review.needs_revision ? `Author revision requested · Email ${review.mail_status}` : 'Operator review required'}</p>
          {review.needs_revision && findings.some(finding => finding.source !== 'worldDescription') && <p>System input also requires operator review.</p>}
          <p>WorldLab request {review.request_id}</p>
          {findings.length ? <ul>{findings.map((finding, index) => <li key={`${finding.checkId}-${index}`}>
            {finding.field} · {finding.rule}{finding.checkId ? ` · ${finding.checkId}` : ''}<p>{finding.reason}</p>
          </li>)}</ul> : <p>WorldLab returned no review details.</p>}
        </ArchiveCard>
      })}
    </section>}
    {rows.map(row => <ArchiveCard key={row.id} className="archive-inline-panel">
      <WorldObservationLink worldId={row.dreamcatcher_rounds.world_id} className="archive-button archive-button--ghost archive-button--default">{row.dreamcatcher_rounds.world_id} · ROUND {row.dreamcatcher_rounds.round_number}</WorldObservationLink>
      <p>Device: {row.dreamcatcher_rounds.status} · Generation: {row.status} · Attempt {row.attempt}</p>
      {row.last_error && <p>{row.last_error}</p>}
      {row.status === 'failed' && row.attempt < 9 && <form action={retryDreamcatcherGeneration}><input type="hidden" name="requestId" value={row.id} /><ArchiveButton type="submit">RECHECK GENERATION</ArchiveButton></form>}
      {recoveryEnabled && row.cosmo_request_id && !row.worldlab_recovered_at && row.status === 'failed' && row.dreamcatcher_rounds.status === 'awaiting_assets' && <>
        <p>Legacy Cosmo request #{row.cosmo_request_id}</p>
        <form action={recoverDreamcatcherWithWorldLab}><input type="hidden" name="requestId" value={row.id} /><ArchiveButton type="submit">MOVE TO WORLDLAB</ArchiveButton></form>
      </>}
    </ArchiveCard>)}
    {!rows.length && <p>No round generation requests yet.</p>}
  </main>
}
