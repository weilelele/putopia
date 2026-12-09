import { useCallback, useEffect, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { ArchiveButton } from '@/components/archive-button'
import { ArchiveSheet } from '@/components/archive-sheet'
import { CommentThread } from '@/components/comment-thread'
import { ExploreSignalStill } from '@/components/explore-signal-still'
import { WorldByline } from '@/components/world-byline'
import { getExploreObservationReport } from '@/lib/actions/worlds'
import { getWorldInvestigation, type PublicInvestigation } from '@/lib/actions/signal-tasks'
import { stillImage } from '@/lib/dashboard-media'
import type { DreamcatcherJob } from '@/lib/dreamcatchers'
import type { ExploreSubmitter } from '@/lib/explore-submitters'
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

function useObservationReport(worldId: string, initial?: Report) {
  const [report, setReport] = useState<Report | null | 'error'>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (initial) return
    let active = true
    getExploreObservationReport(worldId).then(value => {
      if (active) setReport(value)
    }).catch(() => {
      if (active) setReport('error')
    })
    return () => { active = false }
  }, [worldId, initial, attempt])

  return { report: initial ?? report, retry: () => { setReport(undefined); setAttempt(value => value + 1) } }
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
  onOpen: (target: ObservationTarget) => void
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

function QueuedReport({ job, onOpen }: { job: DreamcatcherJob; onOpen: (target: ObservationTarget) => void }) {
  const loaded = useObservationReport(job.worldId)
  const report = loaded.report === 'error' ? null : loaded.report
  return <div className={styles.queueDetail}>
    {report && <div className={styles.queueByline}><ExploreSubmitterByline submitter={report.submitter} /></div>}
    <ReportText {...loaded} />
    {report && <div className={styles.queueDetailActions}>
      <ArchiveButton variant="secondary" size="compact" onClick={() => onOpen({ worldId: job.worldId, title: job.title, report })} aria-haspopup="dialog">
        Open Observation
      </ArchiveButton>
    </div>}
  </div>
}

type Composition = { dirty: boolean; busy: boolean }

export function ExploreObservationSheet({ target, investigation, signalsAvailable, loginRedirect, onClose, onOpenVote }: {
  target: ObservationTarget
  investigation?: PublicInvestigation
  /** A standalone entry point can omit this to load the published signals on demand. */
  signalsAvailable?: boolean
  loginRedirect?: string
  onClose: () => void
  onOpenVote?: (investigationId: string, taskId: string) => void
}) {
  const loaded = useObservationReport(target.worldId, target.report)
  const report = loaded.report === 'error' ? null : loaded.report
  const title = report?.title || target.title || 'Observation'
  const [fetched, setFetched] = useState<PublicInvestigation | null | 'error'>()
  const loadSignals = signalsAvailable === undefined && !investigation
  const worldId = target.worldId
  useEffect(() => {
    if (!loadSignals) return
    let active = true
    getWorldInvestigation(worldId).then(({ investigation }) => {
      if (active) setFetched(investigation?.roundBased ? investigation : null)
    }).catch(() => { if (active) setFetched('error') })
    return () => { active = false }
  }, [loadSignals, worldId])
  const signals = investigation ?? (fetched === 'error' ? null : fetched)
  const signalsLoading = loadSignals && fetched === undefined
  const [composition, setComposition] = useState<Partial<Record<'comment' | 'reply', Composition>>>({})
  const updateComposition = useCallback((kind: 'comment' | 'reply', dirty: boolean, busy: boolean) => {
    setComposition(previous => ({ ...previous, [kind]: { dirty, busy } }))
  }, [])
  const dirty = !!(composition.comment?.dirty || composition.reply?.dirty)
  const busy = !!(composition.comment?.busy || composition.reply?.busy)
  const latest = signals?.days.at(-1)
  const vote = signals?.days.find(day => day.task.id === target.returnTaskId) ?? latest
  const stills = (latest?.task.assets ?? []).flatMap(asset => {
    const src = asset.asset_role === 'option' && stillImage(asset.media, asset.processed_url, asset.display_url)
    return src ? [{ id: asset.id, src }] : []
  })

  return <ArchiveSheet open onClose={onClose} title={title} dirty={dirty} busy={busy} className={styles.observationDialog} bodyLabel="Observation content">
    {report || signals?.originalSubmitter ? <ExploreSubmitterByline submitter={report ? report.submitter : signals?.originalSubmitter} /> : null}
    <section aria-label="Original report">
      <ReportText {...loaded} />
    </section>
    <section className={styles.observationSection} aria-label="Signals">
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
    </section>
    {report && <div className={styles.observationSection}>
      <CommentThread subjectType="world" subjectId={target.worldId} subjectTitle={title} posthogEvent="world_comment_sent" compact
        loginRedirect={loginRedirect ?? `/worlds?observation=${encodeURIComponent(target.worldId)}`} onCompositionChange={updateComposition} />
    </div>}
  </ArchiveSheet>
}
