'use client'
import { PublisherIdentity } from '@/components/news-content'
import { SignalVoteSheet } from './signal-vote-sheet'
import { deviceQueueOrder, isActiveDeviceSearch } from '@/lib/dreamcatcher-queue-policy'
import { RootBrandHeader } from '@/components/root-brand-header'
import { ArchiveTabs } from '@/components/archive-tabs'
import { ArchiveButton } from '@/components/archive-button'
import { ArchiveTextarea } from '@/components/archive-input'
import { useSessionPreference } from '@/lib/use-session-preference'

import { ArchiveSheet } from '@/components/archive-sheet'
import { WorldsSectionTabs } from '@/components/worlds-section-tabs'
import { ExploreSignalStill } from '@/components/explore-signal-still'
import type { SignalVoteReceipt } from '@/lib/signal-vote'
import { stillImage } from '@/lib/dashboard-media'
import { ExploreObservationSheet, ExploreQueueEntry, type ObservationTarget } from './explore-observation'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, useTransition } from 'react'
import { ChevronDown, ChevronRight, CircleHelp, Clock3 } from 'lucide-react'
import { ArchiveLinkButton } from '@/components/archive-link-button'
import { submitDreamcatcherWorld } from '@/lib/actions/worlds'
import { submitSignalResponse, type PublicInvestigation } from '@/lib/actions/signal-tasks'
import type { DreamcatcherJob, DreamcatcherRoom, DreamcatcherStatus } from '@/lib/dreamcatchers'
import { isDreamcatcherWorking, type DreamcatcherLiveVideoLibrary } from '@/lib/dreamcatcher-live'
import { DreamcatcherLiveVideo } from './dreamcatcher-live-video'
import { DeviceSearchProgress } from './device-search-progress'
import roomStyles from './worlds-room.module.css'
import playerStyles from './dreamcatcher-live-video.module.css'
import styles from '../../live-observation-room.module.css'

type RoomTab = 'dispatch' | 'observations'
type Detail = { investigationId: string; taskId?: string }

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

function jobStatus(job: DreamcatcherJob) {
  if (job.roundStatus === 'awaiting_initiator_feedback') return 'Awaiting your vote'
  if (job.status === 'awaiting_vote') return 'Voting open'
  if (job.roundStatus === 'awaiting_assets' || isActiveDeviceSearch(job)) return 'Searching for signal'
  return 'Queuing'
}

export function WorldsLiveRoom({
  rooms,
  investigations,
  liveVideoLibrary,
  liveVideoRoomSlugs,
  loggedIn,
  canUseArray,
  reportSlug,
  activeWorld,
  voteTaskId,
  observationId,
  signalsAvailable,
}: {
  rooms: DreamcatcherRoom[]
  investigations: PublicInvestigation[]
  liveVideoLibrary: DreamcatcherLiveVideoLibrary | null
  liveVideoRoomSlugs: readonly string[]
  loggedIn: boolean
  canUseArray: boolean
  reportSlug?: string
  activeWorld: string | null | undefined
  voteTaskId?: string
  observationId?: string
  signalsAvailable: boolean
}) {
  const router = useRouter()
  const [savedTab, setActiveTab] = useSessionPreference<RoomTab>('mc:view:worlds:tab', 'dispatch')
  // Older sessions may still hold the removed Queue or Chat tabs.
  const activeTab = ['dispatch', 'observations'].includes(savedTab) ? savedTab : 'dispatch'
  const [queueExpanded, setQueueExpanded] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [submitOpen, setSubmitOpen] = useState(!!reportSlug)
  const [reportReceived, setReportReceived] = useState(false)
  const [observation, setObservation] = useState<ObservationTarget | null>(() => observationId ? { worldId: observationId } : null)
  const [detail, setDetail] = useState<Detail | null>(() => {
    if (observationId) return null
    const item = investigations.find(inv => inv.days.some(day => day.task.id === voteTaskId))
    return item ? { investigationId: item.id, taskId: voteTaskId } : null
  })
  const [dream, setDream] = useState('')
  const [submissionKey, setSubmissionKey] = useState('')
  const [submissionUnknown, setSubmissionUnknown] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [pendingChoice, setPendingChoice] = useState('')
  const [voteError, setVoteError] = useState('')
  const [voteReceipts, setVoteReceipts] = useState<Record<string, { receipt: SignalVoteReceipt; investigation: PublicInvestigation }>>({})
  const [isPending, startTransition] = useTransition()
  const selected = rooms[0]
  const [now, setNow] = useState(rooms[0]?.observedAt ?? 0)
  const orderedQueue = deviceQueueOrder(rooms.flatMap(room => room.queue))
  const activeSearch = orderedQueue.find(isActiveDeviceSearch)
  const queueHead = selected?.status === 'paused' || selected?.status === 'offline'
    ? undefined : activeSearch ?? (selected?.awaitingWorldLab ? orderedQueue[0] : undefined)
  const searchStatus = queueHead ? 'Searching for signal' : undefined
  const working = isDreamcatcherWorking(selected?.status ?? 'idle', selected?.queue ?? [])
  const clock = localTime(selected?.timeZone ?? 'UTC', now)
  const roomInvestigations = useMemo(() => investigations.filter(item => item.roundBased).toSorted((a, b) => {
    const open = (item: PublicInvestigation) => item.days.some(day => !day.task.closed && !day.task.mySelection)
    return Number(open(b)) - Number(open(a)) || (b.days.at(-1)?.revealAt ?? '').localeCompare(a.days.at(-1)?.revealAt ?? '')
  }), [investigations])
  const observationSignals = observation && roomInvestigations.find(item => item.worldId === observation.worldId)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh()
    }, 30_000)
    return () => window.clearInterval(timer)
  }, [router])

  if (!selected) return (
    <main className={`main ${styles.page} ${roomStyles.scrollPage}`} data-route-scroll>
      <h1 className="sr-only">Worlds</h1><RootBrandHeader /><WorldsSectionTabs active="explore" />
      <section className={styles.sectionPanel}><div className={styles.emptyRoom}>NO PARALLAX ARRAYS PUBLISHED<br />Please check back later. Existing worlds remain in the archive.</div></section>
    </main>
  )

  function submitDream(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canUseArray || activeWorld !== null || !dream.trim() || selected.status === 'offline' || isPending || submissionUnknown) return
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
        setDream('')
        setReportReceived(true)
        setActiveTab('observations')
        router.refresh()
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

  const dispatch = detail ? investigations.find(item => item.id === detail.investigationId)
    ?? Object.values(voteReceipts).find(item => item.investigation.id === detail.investigationId)?.investigation ?? null : null
  const dispatchDay = dispatch?.days.find(day => day.task.id === detail?.taskId)
    ?? dispatch?.days.findLast(day => !day.task.closed) ?? dispatch?.days.at(-1)

  function closeVote() {
    setDetail(null)
    setPendingChoice('')
    if (voteTaskId || observationId) router.replace('/worlds', { scroll: false })
  }

  function closeObservation() {
    setObservation(null)
    setPendingChoice('')
    if (observationId || voteTaskId) router.replace('/worlds', { scroll: false })
  }

  function openObservationVote(investigationId: string, taskId: string) {
    if (observation?.returnTaskId !== taskId) setPendingChoice('')
    setObservation(null)
    setVoteError('')
    setDetail({ investigationId, taskId })
  }

  function openVoteObservation() {
    if (!dispatch?.worldId) return
    setDetail(null)
    setObservation({ worldId: dispatch.worldId, title: dispatch.title, returnTaskId: dispatchDay?.task.id })
  }

  function confirmSignal() {
    if (!canUseArray || !dispatch || !dispatchDay?.task.canRespond || dispatchDay.task.mySelection || voteReceipts[dispatchDay.task.id] || !pendingChoice || isPending || submissionUnknown) return
    const taskId = dispatchDay.task.id, assetId = pendingChoice
    const snapshot = dispatch
    // Pin the submitted round even if the refresh advances the investigation.
    setDetail({ investigationId: dispatch.id, taskId })
    setVoteError('')
    startTransition(async () => {
      try {
      const result = await submitSignalResponse(taskId, assetId)
      if (!result.ok) {
        setVoteError(result.error ?? 'Could not record this signal.')
        return
      }
      setVoteReceipts(previous => ({ ...previous, [taskId]: { receipt: { taskId, assetId }, investigation: snapshot } }))
      router.refresh()
      } catch { setSubmissionUnknown(true); setVoteError('Result unconfirmed. Refresh the queue to check your signal before trying again.') }
    })
  }

  return (
    <main className={`main ${styles.page} ${roomStyles.scrollPage}`} data-route-scroll>
      <h1 className="sr-only">Worlds</h1>

      <RootBrandHeader />
      <WorldsSectionTabs active="explore" />
      <div className={styles.workspace}><div className={styles.workspaceMedia}>
      <section className={`${styles.liveFrame} ${playerStyles.frame}`} aria-label={`${selected.city} Parallax Array state video`}>
        <div className={styles.liveImage}>
          <DreamcatcherLiveVideo key={selected.id}
            fallbackImage={liveVideoRoomSlugs.includes(selected.slug) ? null : selected.cameraImagePath}
            label={`${selected.name} operating at ${selected.location}`}
            library={liveVideoRoomSlugs.includes(selected.slug) ? liveVideoLibrary : null}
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
          {queueHead?.searchStartedAt && <DeviceSearchProgress key={queueHead.queueOrderId} startedAt={queueHead.searchStartedAt}
            now={now} previews={queueHead.searchPreviews} worldTitle={queueHead.title} />}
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
          <div className={roomStyles.queueHeading}><h2>SEARCH QUEUE{orderedQueue.length ? ` · ${orderedQueue.length}` : ''}</h2>{!orderedQueue.length ? <span>No observations waiting</span> : null}</div>
          <div id="device-queue-items">
            {(queueExpanded ? orderedQueue : orderedQueue.slice(0, 3)).map(job => <ExploreQueueEntry key={job.id}
              job={job} status={job === queueHead && searchStatus ? searchStatus : 'Queuing'} onOpen={setObservation} />)}
          </div>
          {orderedQueue.length > 3 && <div className={roomStyles.queueFooter}>
            <button type="button" className={roomStyles.queueToggle} aria-expanded={queueExpanded} aria-controls="device-queue-items" onClick={() => setQueueExpanded(value => !value)}>
              {queueExpanded ? 'Collapse queue' : 'Expand queue'} <ChevronDown aria-hidden size={16} />
            </button>
          </div>}
        </section>

        <section className={styles.sectionPanel}>
          <div className={roomStyles.contentTabs}>
            <ArchiveTabs ariaLabel="Parallax Array room content" activeId={activeTab}
              items={[{id:'dispatch',label:'EXPLORE VOTES'},{id:'observations',label:'MINE'}].map(item=>({...item,panelId:`world-room-${item.id}`}))}
              onChange={id => setActiveTab(id as RoomTab)} />
          </div>

          {activeTab === 'dispatch' ? <div className={styles.queueList} role="tabpanel" id={`world-room-${activeTab}`} aria-labelledby={`world-room-${activeTab}-tab`}>
            {roomInvestigations.map((investigation) => {
              const day = investigation.days.findLast((item) => !item.task.closed) ?? investigation.days.at(-1)
              const options = day?.task.assets.filter((asset) => asset.asset_role === 'option') ?? []
              const creator = investigation.originalSubmitter
              return <ArchiveButton variant="secondary" className={styles.dispatchItem} key={investigation.id} onClick={() => { setStatusMessage(''); setVoteError(''); setPendingChoice(day?.task.mySelection ?? ''); setDetail({ investigationId: investigation.id }) }} type="button">
                <span className={styles.dispatchMosaic}>{options.slice(0, 4).map(asset => {
                  const image = stillImage(asset.media, asset.processed_url, asset.display_url)
                  return image ? <span className={roomStyles.stillTile} key={asset.id}><ExploreSignalStill src={image} sizes="80px" /></span> : null
                })}</span>
                <span className={styles.dispatchCopy}><span className={styles.eyebrow}>ROUND {(day?.dayIndex ?? 0) + 1} · {options.length} SIGNALS</span><strong>{investigation.title}</strong><PublisherIdentity name={creator?.name || 'Unknown submitter'} avatar={creator?.avatar} />{day?.task.mySelection || day?.task.initiatorOnly || day?.task.closed ? <small>{day?.task.mySelection ? 'CHOICE RECORDED' : day?.task.initiatorOnly ? 'WAITING FOR ORIGINAL SUBMITTER' : 'ROUND CLOSED'}</small> : null}</span>
                <ChevronRight aria-hidden size={18} />
              </ArchiveButton>
            })}
            {!roomInvestigations.length ? <div className={styles.emptyRoom}>NO SIGNALS AWAITING A COMMUNITY CHOICE</div> : null}
          </div> : null}

          {activeTab === 'observations' && !loggedIn ? <div className={roomStyles.signIn} role="tabpanel" id="world-room-observations" aria-labelledby="world-room-observations-tab"><p>Log in to follow your observations.</p><ArchiveLinkButton href="/login?redirect=%2Fworlds%2Flive" variant="secondary">LOG IN</ArchiveLinkButton></div> : null}

          {activeTab === 'observations' && loggedIn ? <div className={styles.queueList} role="tabpanel" id="world-room-observations" aria-labelledby="world-room-observations-tab">
            {rooms.flatMap(room => room.myObservations ?? []).map(job => (
              <button type="button" className={`${roomStyles.queueSummary} ${roomStyles.observationRow}`} key={job.id}
                aria-haspopup="dialog" onClick={() => setObservation({ worldId: job.worldId, title: job.title })}>
                <span className={roomStyles.queueTitle}>{job.title}</span>
                <span className={roomStyles.queueMeta}>{jobStatus(job)}</span>
                <ChevronRight aria-hidden size={14} />
              </button>
            ))}
            {!rooms.some(room => room.myObservations?.length) ? <div className={styles.emptyRoom}>NO ONGOING EXPLORATIONS</div> : null}
          </div> : null}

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
          <ArchiveButton variant="primary" className={styles.primaryButton} disabled={dream.trim().length < 20 || selected.status === 'offline' || isPending || submissionUnknown} type="submit">{isPending ? 'JOINING…' : 'JOIN SEARCH QUEUE'}</ArchiveButton>
          {statusMessage ? <p role="status" className={styles.formStatus}>{statusMessage}</p> : null}
          {submissionUnknown && <ArchiveButton variant="primary" type="button" className={styles.primaryButton} onClick={() => window.location.reload()}>Reload and check queue</ArchiveButton>}
        </form>}
      </ArchiveSheet> : null}

      {detail && dispatch ? <SignalVoteSheet investigation={dispatch} day={dispatchDay} canUseArray={canUseArray} pendingChoice={pendingChoice}
        onChoose={setPendingChoice} onRound={taskId => { setPendingChoice(''); setVoteError(''); setDetail({ investigationId: dispatch.id, taskId }) }}
        onConfirm={confirmSignal} onClose={closeVote}
        receipt={dispatchDay ? voteReceipts[dispatchDay.task.id]?.receipt : undefined} onRefreshResults={() => startTransition(() => router.refresh())}
        onOpenObservation={dispatch.worldId ? openVoteObservation : undefined}
        busy={isPending} error={voteError} unknown={submissionUnknown} /> : null}
      {observation && <ExploreObservationSheet key={observation.worldId} target={observation} investigation={observationSignals || undefined}
        signalsAvailable={signalsAvailable} onClose={closeObservation} onOpenVote={openObservationVote} />}
    </main>
  )
}
