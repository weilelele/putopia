'use client'
import { PublisherIdentity } from '@/components/news-content'
import { ExploreVoteDialog } from '@/components/explore-vote-dialog'
import { isActiveDeviceSearch } from '@/lib/dreamcatcher-queue-policy'
import { RootBrandHeader } from '@/components/root-brand-header'
import { ArchiveTabs } from '@/components/archive-tabs'
import { ArchiveButton } from '@/components/archive-button'
import { ArchiveTextarea } from '@/components/archive-input'
import { useSessionPreference } from '@/lib/use-session-preference'

import { ArchiveSheet } from '@/components/archive-sheet'
import { WorldsSectionTabs } from '@/components/worlds-section-tabs'
import { ExploreSignalMosaic } from '@/components/explore-signal-mosaic'
import { stillImage } from '@/lib/dashboard-media'
import { ExploreObservationSheet, ExploreQueueEntry, type ObservationTarget } from './explore-observation'
import { useRouter } from 'next/navigation'
import { Suspense, use, useEffect, useRef, useState, useTransition } from 'react'
import { ChevronDown, ChevronRight, CircleHelp, Clock3 } from 'lucide-react'
import { ArchiveLinkButton } from '@/components/archive-link-button'
import { submitDreamcatcherWorld } from '@/lib/actions/worlds'
import type { PublicInvestigation } from '@/lib/actions/signal-tasks'
import type { DreamcatcherJob, DreamcatcherStatus, ParallaxQueue, ParallaxQueueSnapshot } from '@/lib/dreamcatchers'
import { publishParallaxQueue, useParallaxQueueUpdate } from '@/lib/parallax-queue-client'
import { isPublicExploreVote } from '@/lib/dreamcatcher-round-model'
import { isDreamcatcherWorking } from '@/lib/dreamcatcher-live'
import { DeferredDreamcatcherLiveVideo } from './deferred-dreamcatcher-live-video'
import { DeviceSearchProgress } from './device-search-progress'
import { EXPLORE_VOTES_FOCUS } from '@/lib/worlds-navigation'
import roomStyles from './worlds-room.module.css'
import playerStyles from './dreamcatcher-live-video.module.css'
import styles from '../../live-observation-room.module.css'

type RoomTab = 'dispatch' | 'observations'
type Detail = { investigationId: string; taskId?: string; title?: string; initialInvestigation?: PublicInvestigation }
type SearchPreviews = { roundId: string; urls: string[] } | null

function SearchProgressWithPreviews({ data, roundId, ...props }: {
  data: Promise<SearchPreviews>; roundId?: string; startedAt: string; now: number; worldTitle: string
}) {
  const previews = use(data)
  return <DeviceSearchProgress {...props} previews={previews?.roundId === roundId ? previews?.urls : undefined} />
}

const STATUS_LABEL: Record<DreamcatcherStatus, string> = {
  processing: 'Searching for signal',
  paused: 'Paused',
  idle: 'Ready',
  offline: 'Offline',
  awaiting_signal: 'Searching for signal',
}

function localTime(timeZone: string, now: number) {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, minute: '2-digit', second: '2-digit', timeZone }).format(new Date(now))
}

function jobStatus(job: DreamcatcherJob, investigation: PublicInvestigation | undefined, now: number) {
  if (job.roundStatus === 'awaiting_initiator_feedback') return 'Awaiting your vote'
  if (job.status === 'awaiting_vote') {
    const task = investigation?.days.at(-1)?.task
    if (task?.closeAt && Date.parse(task.closeAt) <= now) {
      return task.participantCount === 0 ? 'Awaiting your vote' : 'Voting closed'
    }
    return 'Voting open'
  }
  if (job.roundStatus === 'awaiting_assets' || isActiveDeviceSearch(job)) return 'Searching for signal'
  return 'Queuing'
}

function RoomInvestigations({ data, activeTab, loggedIn, myObservations, now, onObservation, onVote }: {
  data: Promise<PublicInvestigation[] | null>
  activeTab: RoomTab
  loggedIn: boolean
  myObservations: DreamcatcherJob[]
  now: number
  onObservation: (target: ObservationTarget) => void
  onVote: (detail: Detail) => void
}) {
  const items = use(data)
  if (activeTab === 'observations') {
    if (!loggedIn) return <div className={roomStyles.signIn}><p>Log in to follow your observations.</p><ArchiveLinkButton href="/login?redirect=%2Fworlds%2Flive" variant="secondary">LOG IN</ArchiveLinkButton></div>
    const own = myObservations
    if (!own.length) return <div className={styles.emptyRoom}>NO ONGOING EXPLORATIONS</div>
    return own.map(job => (
      <button type="button" className={`${roomStyles.queueSummary} ${roomStyles.observationRow}`} key={job.id}
        aria-haspopup="dialog" onClick={() => onObservation({ worldId: job.worldId, title: job.title })}>
        <span className={roomStyles.queueTitle}>{job.title}</span>
        <span className={roomStyles.queueMeta}>{jobStatus(job, items?.find(item => item.worldId === job.worldId), now)}</span>
        <ChevronRight aria-hidden size={14} />
      </button>
    ))
  }
  if (!items) return <p className={styles.emptyRoom} role="alert">Votes are temporarily unavailable.</p>
  const publicVotes = items.flatMap(investigation => {
    const day = investigation.days.at(-1)
    return investigation.roundBased && day && isPublicExploreVote(day.task, now) ? [{ investigation, day }] : []
  }).sort((a, b) => Number(!!a.day.task.mySelection) - Number(!!b.day.task.mySelection)
    || (b.day.revealAt ?? '').localeCompare(a.day.revealAt ?? ''))
  if (!publicVotes.length) return <div className={styles.emptyRoom}>NO SIGNALS AWAITING A COMMUNITY CHOICE</div>
  return publicVotes.map(({ investigation, day }) => {
    const options = day.task.assets.filter(asset => asset.asset_role === 'option')
    const creator = investigation.originalSubmitter
    return <ArchiveButton variant="secondary" className={styles.dispatchItem} key={investigation.id}
      onClick={() => onVote({ investigationId: investigation.id, taskId: day.task.id, title: investigation.title })} aria-haspopup="dialog" type="button">
      <ExploreSignalMosaic className={styles.dispatchMosaic} images={options.flatMap(asset => {
        const image = stillImage(asset.media, asset.processed_url, asset.display_url)
        return image ? [image] : []
      })} sizes="44px" />
      <span className={styles.dispatchCopy}><span className={styles.eyebrow}>ROUND {day.dayIndex + 1} · {options.length} SIGNALS</span><strong>{investigation.title}</strong><PublisherIdentity name={creator?.name || 'Unknown submitter'} avatar={creator?.avatar} />{day.task.mySelection ? <small>CHOICE RECORDED</small> : null}</span>
      <ChevronRight aria-hidden size={18} />
    </ArchiveButton>
  })
}

export function WorldsLiveRoom({
  snapshot,
  investigations,
  linkedInvestigations,
  searchPreviews,
  liveVideoRoomSlugs,
  loggedIn,
  canUseArray,
  reportSlug,
  voteTaskId,
  observationId,
  focusExploreVotes = false,
}: {
  snapshot: ParallaxQueueSnapshot | null
  investigations: Promise<PublicInvestigation[] | null>
  linkedInvestigations?: PublicInvestigation[]
  searchPreviews: Promise<SearchPreviews>
  liveVideoRoomSlugs: readonly string[]
  loggedIn: boolean
  canUseArray: boolean
  reportSlug?: string
  voteTaskId?: string
  observationId?: string
  focusExploreVotes?: boolean
}) {
  const router = useRouter()
  const [savedTab, setSavedTab] = useSessionPreference<RoomTab>('mc:view:worlds:tab', 'dispatch')
  const [entryTab, setEntryTab] = useState<RoomTab | null>(() => {
    if (focusExploreVotes) return 'dispatch'
    const task = voteTaskId && linkedInvestigations?.find(item => item.days.at(-1)?.task.id === voteTaskId)?.days.at(-1)?.task
    return task && task.initiatorOnly && task.canRespond ? 'observations' : null
  })
  const votesSection = useRef<HTMLElement>(null)
  // Older sessions may still hold the removed Queue or Chat tabs.
  const activeTab = entryTab ?? (savedTab === 'observations' ? 'observations' : 'dispatch')
  const [queueExpanded, setQueueExpanded] = useState(false)
  const [extraEntries, setExtraEntries] = useState<{ version: string; entries: DreamcatcherJob[] }>({ version: '', entries: [] })
  const [queueLoading, setQueueLoading] = useState(false)
  const [queueError, setQueueError] = useState('')
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [receipt, setReceipt] = useState<{ worldId: string; title: string } | null>(null)
  const queueRequest = useRef(0)
  const refreshRequest = useRef(0)
  const [infoOpen, setInfoOpen] = useState(false)
  const [submitOpen, setSubmitOpen] = useState(!!reportSlug)
  const [reportReceived, setReportReceived] = useState(false)
  const [observation, setObservation] = useState<ObservationTarget | null>(() => observationId ? { worldId: observationId } : null)
  const [detail, setDetail] = useState<Detail | null>(() => {
    if (observationId) return null
    const item = voteTaskId && linkedInvestigations?.find(inv => inv.days.some(day => day.task.id === voteTaskId))
    return item ? { investigationId: item.id, taskId: voteTaskId, initialInvestigation: item } : null
  })
  const [dream, setDream] = useState('')
  const [submissionKey, setSubmissionKey] = useState('')
  const [submissionUnknown, setSubmissionUnknown] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [isPending, startTransition] = useTransition()
  const cachedUpdate = useParallaxQueueUpdate(snapshot?.viewerId ?? null, snapshot?.room.observedAt ?? 0)
  const current = snapshot ? cachedUpdate ?? snapshot : null
  const selected = current?.room
  const queue = current?.queue
  const [now, setNow] = useState(snapshot?.room.observedAt ?? 0)
  const queueHead = selected?.status === 'paused' || selected?.status === 'offline' ? null : queue?.current
  const searchStatus = queueHead ? 'Searching for signal' : undefined
  const working = isDreamcatcherWorking(selected?.status ?? 'idle', queue?.current ? [queue.current] : [])
  const laterEntries = extraEntries.version === queue?.version ? extraEntries.entries : []
  const shownEntries = [...(queue?.entries ?? []), ...(queueExpanded ? laterEntries : [])]
  const pendingReceipt = receipt
  const activeWorld = pendingReceipt?.worldId ?? current?.activeWorld
  const myObservations = current?.myObservations ?? []
  const visibleObservations = pendingReceipt && !myObservations.some(job => job.worldId === pendingReceipt.worldId)
    ? [...myObservations, { id: pendingReceipt.worldId, worldId: pendingReceipt.worldId, title: pendingReceipt.title, status: 'awaiting_dispatch' as const }]
    : myObservations
  const clock = localTime(selected?.timeZone ?? 'UTC', now)

  useEffect(() => {
    if (!focusExploreVotes) return
    const frame = requestAnimationFrame(() => {
      const section = votesSection.current
      section?.scrollIntoView({ block: 'start', behavior: 'instant' })
      section?.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [focusExploreVotes])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !isPending) router.refresh()
    }, 30_000)
    return () => window.clearInterval(timer)
  }, [router, isPending])

  if (!selected) return (
    <main className={`main ${styles.page} ${roomStyles.scrollPage}`} data-route-scroll>
      <h1 className="sr-only">Worlds</h1><RootBrandHeader /><WorldsSectionTabs active="explore" />
      <section className={styles.sectionPanel}><div className={styles.emptyRoom}>NO PARALLAX ARRAYS PUBLISHED<br />Please check back later. Existing worlds remain in the archive.</div></section>
    </main>
  )

  function setActiveTab(tab: RoomTab) {
    setEntryTab(null)
    setSavedTab(tab)
  }

  async function refreshQueue() {
    const requestId = ++refreshRequest.current
    const response = await fetch('/api/worlds/queue')
    if (!response.ok) throw new Error('Queue refresh failed')
    const next: ParallaxQueueSnapshot | null = await response.json()
    if (!next || next.viewerId !== snapshot?.viewerId) throw new Error('Queue session changed')
    if (requestId === refreshRequest.current) {
      publishParallaxQueue(next)
      setReceipt(null)
      setRefreshFailed(false)
    }
    return next
  }

  async function loadMoreQueue() {
    if (!queue || queueLoading || shownEntries.length >= queue.total) return
    const requestId = ++queueRequest.current
    setQueueLoading(true)
    setQueueError('')
    const offset = queue.entries.length + laterEntries.length
    try {
      const response = await fetch(`/api/worlds/queue?offset=${offset}&version=${encodeURIComponent(queue.version)}`)
      if (!response.ok) throw new Error('Queue page unavailable')
      const page: ParallaxQueue | null = await response.json()
      if (requestId !== queueRequest.current) return
      if (!page) throw new Error('Queue page unavailable')
      if (page.changed) {
        await refreshQueue()
        if (requestId === queueRequest.current) setQueueError('The queue has changed. Load more to see its current order.')
      } else {
        setExtraEntries({ version: page.version, entries: [...laterEntries, ...page.entries] })
      }
    } catch {
      if (requestId === queueRequest.current) setQueueError('The queue could not be loaded. Please try again.')
    } finally {
      if (requestId === queueRequest.current) setQueueLoading(false)
    }
  }

  function submitDream(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canUseArray || activeWorld !== null || !dream.trim() || selected?.status === 'offline' || isPending || submissionUnknown) return
    setStatusMessage('')
    const key = submissionKey || crypto.randomUUID()
    setSubmissionKey(key)
    startTransition(async () => {
      try {
        const result = await submitDreamcatcherWorld({
          submissionKey: key,
          name: dream.trim().slice(0, 80),
          description: dream.trim(),
        })
        if (!result.data) {
          setStatusMessage(result.error)
          return
        }
        queueRequest.current++
        setQueueLoading(false)
        setQueueError('')
        setReceipt(result.data)
        setDream('')
        setReportReceived(true)
        setActiveTab('observations')
        void refreshQueue().catch(() => setRefreshFailed(true))
      } catch {
        setSubmissionUnknown(true)
        setStatusMessage('Result unconfirmed. Refresh the queue to check your submission before trying again.')
      }
    })
  }

  function closeReport() {
    setSubmitOpen(false)
    setReportReceived(false)
    setStatusMessage('')
  }

  function closeVote() {
    setDetail(null)
    if (voteTaskId || observationId) router.replace('/worlds', { scroll: false })
  }

  function closeObservation() {
    setObservation(null)
    if (observationId || voteTaskId) router.replace('/worlds', { scroll: false })
  }

  function openObservationVote(investigationId: string, taskId: string) {
    setObservation(null)
    setDetail({ investigationId, taskId })
  }

  return (
    <main className={`main ${styles.page} ${roomStyles.scrollPage}`} data-route-scroll>
      <h1 className="sr-only">Worlds</h1>

      <RootBrandHeader />
      <WorldsSectionTabs active="explore" />
      <div className={styles.workspace}><div className={styles.workspaceMedia}>
      <section className={`${styles.liveFrame} ${playerStyles.frame}`} aria-label={`${selected.city} Parallax Array state video`}>
        <div className={styles.liveImage}>
          <DeferredDreamcatcherLiveVideo key={selected.id}
            fallbackImage={selected.cameraImagePath}
            label={`${selected.name} operating at ${selected.location}`}
            enabled={liveVideoRoomSlugs.includes(selected.slug)}
            working={working} />
          <div className={playerStyles.metadata}>
            <span className={playerStyles.location}>{selected.location.toUpperCase()}</span>
            <span className={playerStyles.clock} aria-label={`Local time in ${selected.city}: ${clock}`}><Clock3 aria-hidden size={14} />{clock}</span>
          </div>
        </div>
      </section>

      </div><div className={`${styles.desktopSplit} ${styles.workspaceDetails}`}>
        <section className={roomStyles.devicePanel} aria-labelledby="device-status">
          <header className={styles.queueHeader}>
            <div><div className={styles.eyebrow}>CURRENT DEVICE STATE</div><h2 id="device-status">{searchStatus ?? STATUS_LABEL[selected.status]}</h2></div>
            <strong className={styles.queueCount}>{selected.code}</strong>
          </header>
          {queueHead?.searchStartedAt && <Suspense key={queueHead.queueOrderId} fallback={
            <DeviceSearchProgress startedAt={queueHead.searchStartedAt} now={now} worldTitle={queueHead.title} />
          }>
            <SearchProgressWithPreviews data={searchPreviews} roundId={queueHead.queueOrderId}
              startedAt={queueHead.searchStartedAt} now={now} worldTitle={queueHead.title} />
          </Suspense>}
          <div className={roomStyles.deviceActions}>
            <div className={roomStyles.deviceNote}>
              <span>{selected.status === 'offline' ? 'Reports closed' : 'Queue open'}</span>
              <button className={roomStyles.deviceHelp} aria-label="How this Parallax Array works" aria-haspopup="dialog" onClick={() => setInfoOpen(true)} type="button"><CircleHelp aria-hidden size={16} /></button>
            </div>
            {activeWorld ? <ArchiveButton variant="primary" aria-haspopup="dialog" onClick={() => setObservation({ worldId: activeWorld })}>View My Observation</ArchiveButton>
              : canUseArray ? <ArchiveButton variant="primary" className={styles.primaryButton} disabled={activeWorld === undefined || selected.status === 'offline'} onClick={() => { setSubmissionKey(crypto.randomUUID()); setSubmitOpen(true) }}>Report My Scene</ArchiveButton>
              : <ArchiveLinkButton href={`/${loggedIn ? 'register' : 'login'}?redirect=${encodeURIComponent(`/worlds?report=${selected.slug}`)}`} variant="primary">{loggedIn ? 'Complete Registration' : 'Log In to Report'}</ArchiveLinkButton>}
          </div>
          {activeWorld ? <p className={styles.formStatus}>Your next report opens when the final result is published.</p> : null}
          {activeWorld === undefined ? <p className={styles.formStatus}>Observation status is unavailable. Refresh to try again.</p> : null}
        </section>

        <section className={roomStyles.queueOverview} aria-label="Device queue">
          <div className={roomStyles.queueHeading}><h2>SEARCH QUEUE{queue?.total ? ` · ${queue.total}` : ''}</h2>{!queue?.total ? <span>No observations waiting</span> : null}</div>
          <div id="device-queue-items">
            {shownEntries.map(job => <ExploreQueueEntry key={job.id}
              job={job} status={job.id === queueHead?.id && searchStatus ? searchStatus : 'Queuing'} onOpen={setObservation} />)}
          </div>
          {queue && queue.total > queue.entries.length && <div className={roomStyles.queueFooter}>
            <button type="button" className={roomStyles.queueToggle} aria-expanded={queueExpanded} aria-controls="device-queue-items" onClick={() => {
              setQueueExpanded(!queueExpanded)
              if (!queueExpanded && !laterEntries.length) void loadMoreQueue()
            }}>
              {queueExpanded ? 'Collapse queue' : 'Expand queue'} <ChevronDown aria-hidden size={16} />
            </button>
            {queueExpanded && shownEntries.length < queue.total && <ArchiveButton type="button" variant="ghost" size="compact"
              disabled={queueLoading} onClick={() => void loadMoreQueue()}>{queueLoading ? 'Loading…' : 'Load more'}</ArchiveButton>}
          </div>}
          {queueError && <p className={styles.formStatus} role="status">{queueError}</p>}
          {refreshFailed && <div className={styles.formStatus} role="status">
            Queue update unavailable. <ArchiveButton type="button" variant="ghost" size="compact" onClick={() => void refreshQueue().catch(() => setRefreshFailed(true))}>Retry update</ArchiveButton>
          </div>}
        </section>

        <section id={EXPLORE_VOTES_FOCUS} ref={votesSection} className={`${styles.sectionPanel} ${roomStyles.votesSection}`}>
          <div className={roomStyles.contentTabs}>
            <ArchiveTabs ariaLabel="Parallax Array room content" activeId={activeTab}
              items={[{id:'dispatch',label:'EXPLORE VOTES'},{id:'observations',label:'MINE'}].map(item=>({...item,panelId:`world-room-${item.id}`}))}
              onChange={id => setActiveTab(id as RoomTab)} />
          </div>

          <div className={styles.queueList} role="tabpanel" id={`world-room-${activeTab}`} aria-labelledby={`world-room-${activeTab}-tab`}>
            <Suspense fallback={<p className={styles.emptyRoom} role="status">Loading {activeTab === 'dispatch' ? 'votes' : 'observations'}…</p>}>
              <RoomInvestigations data={investigations} activeTab={activeTab} loggedIn={loggedIn} myObservations={visibleObservations}
                now={now} onObservation={setObservation} onVote={setDetail} />
            </Suspense>
          </div>

        </section>
      </div>


      </div>
      {infoOpen && <ArchiveSheet open onClose={() => setInfoOpen(false)} title="How the Parallax Array works">
        <p>The array searches one report at a time. A vote opens when its signals come through, and the next report starts searching.</p>
        <p>Voting is open for 24 hours. If nobody votes, the report pauses until its author chooses a signal.</p>
        <p>Three rounds narrow the signals to one. The confirmed world moves to Observe, where device owners can look for it and share what they find.</p>
      </ArchiveSheet>}

      {submitOpen && canUseArray && (reportReceived || activeWorld === null) ? <ArchiveSheet
        open onClose={closeReport} title={reportReceived ? 'Report received' : 'Report My Scene'}
        dirty={!reportReceived && !submissionUnknown && !!dream.trim()} busy={isPending}
        footer={reportReceived ? <div className="archive-sheet__actions">
          <ArchiveButton autoFocus variant="primary" onClick={closeReport}>Done</ArchiveButton>
        </div> : undefined}
      >
        {reportReceived ? <p role="status">When your turn comes, the Array will search for your signal. It may take 30–60 minutes, depending on the signal’s strength and what it carries.</p> : <form className={styles.submissionForm} onSubmit={submitDream}>
          <label htmlFor="dream-description">WHAT DID YOU OBSERVE?</label>
          <ArchiveTextarea autoFocus className={styles.textArea} id="dream-description" maxLength={2000} minLength={20} onChange={(event) => setDream(event.target.value)} placeholder="Describe something you saw, remembered, or experienced…" rows={5} value={dream} />
          <ArchiveButton variant="primary" className={styles.primaryButton} disabled={dream.trim().length < 20 || selected?.status === 'offline' || isPending || submissionUnknown} type="submit">{isPending ? 'JOINING…' : 'JOIN SEARCH QUEUE'}</ArchiveButton>
          {statusMessage ? <p role="status" className={styles.formStatus}>{statusMessage}</p> : null}
          {submissionUnknown && <ArchiveButton variant="primary" type="button" className={styles.primaryButton} onClick={() => {
            void refreshQueue().then(next => {
              setSubmissionUnknown(false)
              if (next.activeWorld) {
                setSubmitOpen(false)
                setActiveTab('observations')
                setObservation({ worldId: next.activeWorld })
              } else setStatusMessage('No report found yet. You can retry the same submission.')
            }).catch(() => setStatusMessage('The queue could not be checked. Please try again.'))
          }}>Check queue</ArchiveButton>}
        </form>}
      </ArchiveSheet> : null}

      {detail && <ExploreVoteDialog key={detail.taskId ?? detail.investigationId}
        taskId={detail.taskId} title={detail.title} initialInvestigation={detail.initialInvestigation} canUseArray={canUseArray} onClose={closeVote} />}
      {observation && <ExploreObservationSheet key={observation.worldId} target={observation} onClose={closeObservation} onOpenVote={openObservationVote} />}
    </main>
  )
}
