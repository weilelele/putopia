'use client'

import { useEffect, useState } from 'react'
import { ArchiveButton } from './archive-button'
import { ArchiveSelect, ArchiveTextarea } from './archive-input'
import { ArchiveField } from './archive-field'
import { InvestigationCard } from './investigation-card'
import { WorldScanHero } from './world-scan-hero'
import { useAuth } from '@/lib/auth-context'
import { rescanWorld } from '@/lib/actions/worlds'
import { setWorldVoteScope, type PublicInvestigation } from '@/lib/actions/signal-tasks'
import { scanComplete, worldScanState } from '@/lib/signal/scan'
import { resolveWorldScan } from '@/lib/signal/scan-resolve'
import type { World, WorldVoteScope } from '@/types/database'

export function LegacyObservationTools({ world, investigation, refresh, onCompositionChange }: {
  world: World
  investigation?: PublicInvestigation | null
  refresh: () => void
  onCompositionChange: (kind: 'rescan', dirty: boolean, busy: boolean) => void
}) {
  const { user } = useAuth()
  const owner = !!user.id && (user.id === world.submitted_by || user.id === world.discoverer_id)
  const [scope, setScope] = useState(world.vote_scope)
  const [retry, setRetry] = useState(false)
  const [draft, setDraft] = useState(world.description)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const scan = !world.dreamcatcher_id && !investigation ? worldScanState(world.scan_until, false) : null
  const dirty = retry && draft !== world.description

  useEffect(() => {
    onCompositionChange('rescan', dirty, busy)
  }, [dirty, busy, onCompositionChange])

  const { id, scan_until: scanUntil, scan_resolved_at: resolvedAt } = world
  useEffect(() => {
    if (scanUntil && !resolvedAt && scanComplete(scanUntil)) void resolveWorldScan(id).catch(() => {})
  }, [id, scanUntil, resolvedAt])

  async function saveScope(value: WorldVoteScope) {
    setBusy(true); setError('')
    try {
      if ((await setWorldVoteScope(world.id, value)).ok) { setScope(value); refresh() }
      else setError('Voting settings could not be saved.')
    } catch { setError('Voting settings could not be saved.') }
    finally { setBusy(false) }
  }

  async function startScan() {
    setBusy(true); setError('')
    try {
      if ((await rescanWorld(world.id, { description: draft })).ok) { setRetry(false); refresh() }
      else setError('The observation could not be rescanned.')
    } catch { setError('The observation could not be rescanned.') }
    finally { setBusy(false) }
  }

  async function finishScan() {
    try { await resolveWorldScan(world.id) } finally { refresh() }
  }

  return <>
    {(scan === 'scanning' || scan === 'failed') && <WorldScanHero
      displayName={world.name_en || world.name} gradientFrom={world.gradient_from} gradientTo={world.gradient_to}
      scanUntil={world.scan_until} variant={scan} onComplete={() => { void finishScan().catch(() => {}) }}
      onRetry={owner ? () => { setDraft(world.description); setRetry(true) } : undefined} />}
    {retry && <div>
      <ArchiveField htmlFor="world-rescan-notes" label="Revise field notes">
        <ArchiveTextarea id="world-rescan-notes" value={draft} onChange={event => setDraft(event.target.value)} rows={5} disabled={busy} />
      </ArchiveField>
      <ArchiveButton loading={busy} disabled={draft.trim().length < 20} onClick={() => void startScan()}>Re-scan</ArchiveButton>
      <ArchiveButton variant="ghost" disabled={busy} onClick={() => { setRetry(false); setError('') }}>Cancel</ArchiveButton>
    </div>}
    {owner && investigation && <details>
      <summary>Voting settings</summary>
      <ArchiveField htmlFor="observation-vote-scope" label="Who can vote">
        <ArchiveSelect id="observation-vote-scope" value={scope} disabled={busy} onChange={event => void saveScope(event.target.value as WorldVoteScope)}>
          <option value="all">Open to everyone</option><option value="voters">Voyagers only</option><option value="self">Just me (private)</option>
        </ArchiveSelect>
      </ArchiveField>
    </details>}
    {error && <p role="alert">{error}</p>}
    {investigation && !investigation.roundBased && <InvestigationCard investigation={investigation} onFiled={refresh} showTitle={false} />}
  </>
}
