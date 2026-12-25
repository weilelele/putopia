import { requireDreamcatcherArchitect } from '@/lib/dreamcatcher-admin'
import { createAdminClient } from '@/lib/supabase/server'
import { recoverDreamcatcherWithWorldLab, retryDreamcatcherGeneration, retryWorldLabOutage } from '@/lib/actions/dreamcatcher-admin'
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
  const [{ data, error }, { data: reviews, error: reviewError }, { data: batchReviews, error: batchReviewError }] = await Promise.all([
    db.from('dreamcatcher_generation_requests')
      .select(`id,status,attempt,last_error,created_at,dreamcatcher_rounds!inner(world_id,round_number,status)${generationColumns}`)
      .not('dreamcatcher_rounds.status', 'in', '(input_rejected,provider_review)').order('created_at', { ascending: false }).limit(100),
    db.from('dreamcatcher_input_reviews').select('id,request_id,findings,needs_revision,mail_status,dreamcatcher_rounds!inner(world_id,round_number)')
      .eq('dreamcatcher_rounds.status', 'input_rejected').is('resolved_at', null).order('needs_revision').order('created_at'),
    worldlabEnabled ? db.from('dreamcatcher_generation_requests')
      .select('id,status,recovery:worldlab_state->outageRetry,retried:worldlab_state->retry->>sent,receipt_status:worldlab_state->receipt->>status,reason:worldlab_state->>reviewReason,batch_id:worldlab_state->>batchId,targets:worldlab_state->payload->targets,videos:worldlab_state->receipt->videos,assets:result->assets,dreamcatcher_rounds!inner(world_id,round_number,status)')
      .or('worldlab_state->>reviewPaused.eq.true,and(status.eq.ready,worldlab_state->receipt->>status.eq.needs_review)')
      .neq('status', 'cancelled')
      .order('ready_at', { ascending: false, nullsFirst: true }).order('created_at', { ascending: false }).limit(100) : { data: [], error: null },
  ])
  if (error) throw new Error('Parallax Array migration or round records are unavailable')
  if (reviewError && !['42P01', 'PGRST205'].includes(reviewError.code)) throw new Error('WorldLab input reviews are unavailable')
  if (batchReviewError) throw new Error('WorldLab batch reviews are unavailable')
  type Review = { id: string; request_id: string; findings: unknown; needs_revision: boolean; mail_status: string;
    dreamcatcher_rounds: { world_id: string; round_number: number } }
  const openReviews = (reviews ?? []) as Review[]
  const providerReviews = ((batchReviews ?? []) as {
    recovery: unknown; retried: string | null; receipt_status: string | null
    id: string; status: string; reason: string | null; batch_id: string | null; targets: { candidateId: string }[] | null; assets: { candidateId: string }[] | null;
    videos: { candidateId: string; videoId: string; status: string; retryable: boolean; waived: boolean; error?: { code?: string; stage?: string; message?: string }; errorCode?: string }[] | null;
    dreamcatcher_rounds: { world_id: string; round_number: number; status: string };
  }[]).filter(review => review.status === 'ready' || review.dreamcatcher_rounds.status === 'provider_review')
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
    {providerReviews.length > 0 && <section aria-labelledby="batch-reviews-heading">
      <h2 id="batch-reviews-heading">WorldLab batches awaiting provider review</h2>
      {providerReviews.map(review => {
        const selected = new Set(review.assets?.map(asset => asset.candidateId))
        const remaining = (review.targets ?? []).filter(target => !selected.has(target.candidateId))
        const unavailable = review.videos?.filter(v => v.status === 'failed' && v.retryable && !v.waived
          && v.error?.code === 'VIDEO_TASK_FAILED' && v.error.stage === 'video_poll'
          && v.error.message?.includes('upstream_unavailable')).length ?? 0
        const paused = review.dreamcatcher_rounds.status === 'provider_review'
        return <ArchiveCard key={review.id} className="archive-inline-panel">
          <WorldObservationLink worldId={review.dreamcatcher_rounds.world_id} className="archive-button archive-button--ghost archive-button--default">{review.dreamcatcher_rounds.world_id} · ROUND {review.dreamcatcher_rounds.round_number}</WorldObservationLink>
          {paused && review.reason && <p role="alert">{review.reason === 'search_timeout' ? 'Search timed out' : 'Generation failed'} · Request {review.id}</p>}
          <p>{review.batch_id ? `WorldLab batch ${review.batch_id}` : 'No batch ID received'} · {paused ? (review.status === 'failed' ? 'Search paused' : 'Rechecking the original batch') : `${selected.size} candidates archived for voting`}</p>
          {remaining.length ? <ul>{remaining.map(({ candidateId }) => {
            const video = review.videos?.find(item => item.candidateId === candidateId)
            const code = video?.error?.code ?? video?.errorCode
            return <li key={candidateId}>{candidateId} · {video?.status === 'done' && !paused ? 'Media not archived' : video?.status ?? 'No result'}{video?.videoId ? ` · ${video.videoId}` : ''}{code ? ` · ${code}` : ''}</li>
          })}</ul> : paused ? <p>No candidate results available.</p> : <p>All candidates are available. The provider flagged the batch for review.</p>}
          {paused && unavailable >= 2 && <p role="alert">Video service unavailable for {unavailable} candidates.</p>}
          {recoveryEnabled && process.env.VERCEL_ENV === 'production' && paused && review.status === 'failed'
            && review.receipt_status === 'failed' && review.retried === 'true' && !review.recovery
            && review.dreamcatcher_rounds.round_number === 1 && unavailable >= 2 && <form action={retryWorldLabOutage}>
              <input type="hidden" name="requestId" value={review.id} />
              <p>Retry one batch after service recovery. This can incur generation charges.</p>
              <ArchiveButton type="submit">RETRY {unavailable} FAILED VIDEOS</ArchiveButton>
            </form>}
          {recoveryEnabled && paused && review.status === 'failed' && <form action={retryDreamcatcherGeneration}><input type="hidden" name="requestId" value={review.id} /><ArchiveButton type="submit">RECHECK GENERATION</ArchiveButton></form>}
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
