import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronRight } from 'lucide-react'
import { ArchiveButton } from '@/components/archive-button'
import { ArchiveField } from '@/components/archive-field'
import { ArchiveTextarea } from '@/components/archive-input'
import { ArchiveSheet } from '@/components/archive-sheet'
import { CommentThread } from '@/components/comment-thread'
import { ExploreSignalStill } from '@/components/explore-signal-still'
import { WorldByline } from '@/components/world-byline'
import { EstablishedWorldDetail } from '@/components/established-world-detail'
import { LegacyObservationTools } from '@/components/legacy-observation-tools'
import { getExploreObservationReport, reviseDreamcatcherObservation } from '@/lib/actions/worlds'
import { getWorldInvestigation, type PublicInvestigation } from '@/lib/actions/signal-tasks'
import { stillImage } from '@/lib/dashboard-media'
import type { DreamcatcherJob } from '@/lib/dreamcatchers'
import type { ExploreSubmitter } from '@/lib/explore-submitters'
import { worldObservationHref } from '@/lib/worlds-navigation'
import posthog from 'posthog-js'
import styles from './worlds-room.module.css'

type Report = NonNullable<Awaited<ReturnType<typeof getExploreObservationReport>>>

export type ObservationTarget = {
  worldId: string
  title?: string
  report?: Report
  returnTaskId?: string
}

export function ExploreSubmitterByline({ submitter }: { submitter?: ExploreSubmitter | null }) {
  return <WorldByline label="Original submitter" byline={{ name: submitter?.name ?? 'Unknown submitter',
    profileId: submitter?.profileId ?? null, pending: false }} avatar={submitter?.avatar} />
}

function useObservationReport(worldId: string, initial?: Report, includeWorld = false) {
  const [report, setReport] = useState<Report | null | 'error'>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (initial && (!includeWorld || initial.world)) return
    let active = true
    getExploreObservationReport(worldId, includeWorld).then(value => {
      if (active) setReport(value)
    }).catch(() => {
      if (active) setReport('error')
    })
    return () => { active = false }
  }, [worldId, initial, includeWorld, attempt])

  return { report: report === undefined ? initial : report, retry: () => { setReport(undefined); setAttempt(value => value + 1) } }
}

function ReportText({ report, retry }: ReturnType<typeof useObservationReport>) {
  if (report === undefined) return <p className={styles.observationNote} role="status">Loading original report…</p>
  if (report === 'error') return <div role="alert">
    <p className={styles.observationNote}>The original report could not be loaded.</p>
    <ArchiveButton variant="ghost" size="compact" onClick={retry}>Try again</ArchiveButton>
  </div>
  if (!report?.text) return <p className={styles.observationNote}>The original report is unavailable.</p>
  return <p className={styles.observationText}>{report.text}</p>
}

export function ExploreQueueEntry({ job, status, onOpen }: {
  job: DreamcatcherJob
  status: string
  onOpen: (target: ObservationTarget, opener: HTMLElement) => void
}) {
  const [requested, setRequested] = useState(false)
  return <details className={styles.queueEntry} onToggle={event => {
    if (event.currentTarget.open) setRequested(true)
  }}>
    <summary className={styles.queueSummary}>
      <span className={styles.queueTitle}>{job.title}</span>
      <span className={styles.queueMeta} data-active={status !== 'Queuing'}>{status}</span>
      <ChevronRight aria-hidden size={14} />
    </summary>
    {requested && <QueuedReport job={job} onOpen={onOpen} />}
  </details>
}

function QueuedReport({ job, onOpen }: { job: DreamcatcherJob; onOpen: (target: ObservationTarget, opener: HTMLElement) => void }) {
  const loaded = useObservationReport(job.worldId)
  const report = loaded.report === 'error' ? null : loaded.report
  return <div className={styles.queueDetail}>
    {report && <div className={styles.queueByline}><ExploreSubmitterByline submitter={report.submitter} /></div>}
    <ReportText {...loaded} />
    {report && <div className={styles.queueDetailActions}>
      <ArchiveButton variant="secondary" size="compact" onClick={event => onOpen({ worldId: job.worldId, title: job.title, report }, event.currentTarget)} aria-haspopup="dialog">
        Open Observation
      </ArchiveButton>
    </div>}
  </div>
}

type Composition = { dirty: boolean; busy: boolean }

function RevisionReasons({ reasons, id }: { reasons: string[]; id?: string }) {
  if (reasons.length === 1) return <p id={id} className={styles.revisionReason}>{reasons[0]}</p>
  return <ul id={id} className={styles.revisionReasons}>{reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
}

export function ExploreObservationSheet({ target, investigation, signalsAvailable, loginRedirect, onClose, onOpenVote, onNavigate }: {
  target: ObservationTarget
  investigation?: PublicInvestigation
  /** A standalone entry point can omit this to load the published signals on demand. */
  signalsAvailable?: boolean
  loginRedirect?: string
  onClose: () => void
  onOpenVote?: (investigationId: string, taskId: string) => void
  onNavigate?: (worldId: string) => void
}) {
  const loaded = useObservationReport(target.worldId, target.report, true)
  const report = loaded.report === 'error' ? null : loaded.report
  const title = report?.title || target.title || 'Observation'
  const router = useRouter()
  const revisionField = useId()
  const revisionForm = useId()
  const revisionReason = useId()
  const [draft, setDraft] = useState<string>()
  const [savingRevision, setSavingRevision] = useState(false)
  const [revisionError, setRevisionError] = useState('')
  const [submittedRevision, setSubmittedRevision] = useState<{ id: string; text: string }>()
  const revision = report?.revision?.id !== submittedRevision?.id ? report?.revision : undefined
  const editing = !!revision && draft !== undefined
  const descriptionChanged = editing && draft.trim() !== report?.text.trim()
  const revisionEditor = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (editing) revisionEditor.current?.focus() }, [editing])
  const [fetched, setFetched] = useState<PublicInvestigation | null | 'error'>()
  const wantsSignals = signalsAvailable === undefined && !investigation
  const [signalsAttempt, setSignalsAttempt] = useState(0)
  const worldId = target.worldId
  const world = report?.world
  const established = world?.lifecycle_state === 'stable'
  const loadSignals = wantsSignals && !!world && !established
  useEffect(() => {
    if (!loadSignals) return
    let active = true
    getWorldInvestigation(worldId).then(({ investigation }) => {
      if (active) setFetched(investigation)
    }).catch(() => { if (active) setFetched('error') })
    return () => { active = false }
  }, [loadSignals, worldId, signalsAttempt])
  const signals = investigation ?? (fetched === 'error' ? null : fetched)
  const signalsLoading = wantsSignals && (loaded.report === undefined || (loadSignals && fetched === undefined))
  const viewedWorldId = world?.id
  const viewedWorldName = world?.name_en || world?.name
  useEffect(() => {
    if (viewedWorldId) posthog.capture('world_viewed', { world_id: viewedWorldId, world_name: viewedWorldName })
  }, [viewedWorldId, viewedWorldName])
  const [composition, setComposition] = useState<Partial<Record<'comment' | 'reply' | 'rescan', Composition>>>({})
  const updateComposition = useCallback((kind: 'comment' | 'reply' | 'rescan', dirty: boolean, busy: boolean) => {
    setComposition(previous => ({ ...previous, [kind]: { dirty, busy } }))
  }, [])
  const dirty = descriptionChanged || Object.values(composition).some(state => state.dirty)
  const busy = savingRevision || Object.values(composition).some(state => state.busy)
  const latest = signals?.roundBased ? signals.days.at(-1) : undefined
  const vote = signals?.roundBased ? signals.days.find(day => day.task.id === target.returnTaskId) ?? latest : undefined
  const commentsReturn = loginRedirect ?? worldObservationHref(worldId)
  const refresh = () => { loaded.retry(); setSignalsAttempt(value => value + 1) }
  const stills = (latest?.task.assets ?? []).flatMap(asset => {
    const src = asset.asset_role === 'option' && stillImage(asset.media, asset.processed_url, asset.display_url)
    return src ? [{ id: asset.id, src }] : []
  })

  async function submitRevision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!revision || draft === undefined || !descriptionChanged || busy) return
    const text = draft.trim()
    setSavingRevision(true)
    setRevisionError('')
    try {
      const { error } = await reviseDreamcatcherObservation(worldId, revision.id, text)
      if (error) { setRevisionError(error); return }
      setSubmittedRevision({ id: revision.id, text })
      setDraft(undefined)
      refresh()
      router.refresh()
    } catch {
      setRevisionError('Your update could not be confirmed. Try again.')
    } finally {
      setSavingRevision(false)
    }
  }

  const details = <>
    {report?.submitter || signals?.originalSubmitter ? <ExploreSubmitterByline submitter={report?.submitter ?? signals?.originalSubmitter} />
      : world?.discoverer_name ? <WorldByline label="Discovered by" byline={{ name: world.discoverer_name, profileId: world.discoverer_id, pending: false }} /> : null}
    <section aria-label="Original report">
      {submittedRevision && !report ? <p className={styles.observationText}>{submittedRevision.text}</p> : <ReportText {...loaded} />}
    </section>
    {world && !signalsLoading && <LegacyObservationTools world={world} investigation={signals} refresh={refresh} onCompositionChange={updateComposition} />}
    {(!signals || signals.roundBased) && <section className={styles.observationSection} aria-label="Signals">
      <div className={styles.signalHeading}>
        <h3>Signals</h3>
        {latest && <span>Round {latest.task.roundNumber ?? latest.dayIndex + 1}</span>}
      </div>
      {stills.length > 0 ? <div className={styles.observationStills}>
        {stills.slice(0, 4).map((still, index) => <span role="img" aria-label={`Signal ${index + 1}`} className={styles.stillTile} key={still.id}>
          <ExploreSignalStill src={still.src} sizes="100px" />
        </span>)}
      </div> : <p className={styles.observationNote} role={signalsLoading ? 'status' : undefined}>
        {signalsLoading ? 'Loading signals…' : latest || signalsAvailable === false || fetched === 'error' ? 'Signal previews are unavailable.' : 'No signals received yet.'}
      </p>}
      {signals && vote && onOpenVote &&
        <ArchiveButton variant="ghost" size="compact" onClick={() => onOpenVote(signals.id, vote.task.id)} disabled={dirty || busy}>
          View vote <ChevronRight aria-hidden size={14} />
        </ArchiveButton>}
    </section>}
    {report && <div className={styles.observationSection}>
      <CommentThread subjectType="world" subjectId={target.worldId} subjectTitle={title} posthogEvent="world_comment_sent" compact allowImages
        loginRedirect={commentsReturn} onCompositionChange={updateComposition} />
    </div>}
  </>

  const footer = editing ? <ArchiveButton fullWidth type="submit" form={revisionForm} loading={savingRevision}
    disabled={!descriptionChanged || draft.trim().length < 20}>Resubmit observation</ArchiveButton>
    : revision ? <ArchiveButton fullWidth disabled={dirty || busy} onClick={() => setDraft(report?.text ?? '')}>Edit observation</ArchiveButton> : undefined

  return <ArchiveSheet open onClose={onClose} title={editing ? 'Edit observation' : title} dirty={dirty} busy={busy}
    className={styles.observationDialog} bodyLabel="Observation content" footer={footer}>
    {established ? <EstablishedWorldDetail world={world} loginRedirect={commentsReturn} onNavigate={onNavigate} onCompositionChange={updateComposition} />
      : editing ? <form id={revisionForm} className={styles.revisionEditor} onSubmit={submitRevision}>
        <RevisionReasons reasons={revision.reasons} id={revisionReason} />
        <ArchiveField htmlFor={revisionField} label="Original report" error={revisionError || undefined}>
          <ArchiveTextarea ref={revisionEditor} id={revisionField} rows={6} value={draft} disabled={savingRevision} minLength={20} maxLength={2000} required
            aria-describedby={revisionError ? `${revisionReason} ${revisionField}-error` : revisionReason} onChange={event => setDraft(event.target.value)} />
        </ArchiveField>
      </form> : revision ? <>
        <section aria-label="Input review">
          <h3 className={styles.revisionHeading}>Needs revision</h3>
          <RevisionReasons reasons={revision.reasons} />
        </section>
        <details className={styles.revisionDetails}>
          <summary>Full observation <ChevronRight size={16} aria-hidden /></summary>
          <div className={styles.revisionDetailContent}>{details}</div>
        </details>
      </> : <>
        {report?.searchPaused && <section aria-label="Search paused">
          <h3 className={styles.revisionHeading}>Search paused</h3>
          <p className={styles.observationNote}>We’re reviewing the signals. No action is needed.</p>
        </section>}
        {submittedRevision && <p role="status" className={styles.observationNote}>Observation updated and returned to the search queue.</p>}
        {details}
      </>}
  </ArchiveSheet>
}
