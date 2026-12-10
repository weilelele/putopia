import { requireDreamcatcherArchitect } from '@/lib/dreamcatcher-admin'
import { createAdminClient } from '@/lib/supabase/server'
import { recoverDreamcatcherWithWorldLab, retryDreamcatcherGeneration } from '@/lib/actions/dreamcatcher-admin'
import { ArchiveButton } from '@/components/archive-button'
import { ArchiveLinkButton } from '@/components/archive-link-button'
import { WorldObservationLink } from '@/components/world-observation-link'
import { ArchiveCard } from '@/components/archive-card'
export const dynamic = 'force-dynamic'

export default async function DreamcatcherRoundsAdminPage() {
  await requireDreamcatcherArchitect()
  const worldlabEnabled = process.env.PARALLAX_GENERATION_PROVIDER === 'worldlab'
  const recoveryEnabled = worldlabEnabled && !!process.env.DREAMCATCHER_WORLDLAB_TOKEN?.trim() && process.env.VERCEL_ENV !== 'preview'
  const generationColumns = worldlabEnabled ? ',cosmo_request_id,worldlab_recovered_at' : ''
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (createAdminClient() as any).from('dreamcatcher_generation_requests')
    .select(`id,status,attempt,last_error,created_at,dreamcatcher_rounds(world_id,round_number,status)${generationColumns}`)
    .order('created_at', { ascending: false }).limit(100)
  if (error) throw new Error('Parallax Array migration or round records are unavailable')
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
