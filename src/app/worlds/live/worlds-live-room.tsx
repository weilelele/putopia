'use client'
import { PublisherIdentity } from '@/components/news-content'
import { SignalVoteSheet } from './signal-vote-sheet'
import { deviceQueueOrder } from '@/lib/dreamcatcher-queue-policy'
import { roundLabel } from '@/lib/dreamcatcher-round-model'
import { RootBrandHeader } from '@/components/root-brand-header'
import { ArchiveTabs } from '@/components/archive-tabs'
import { ArchiveButton } from '@/components/archive-button'
import { ArchiveTextarea } from '@/components/archive-input'
import { useSessionPreference } from '@/lib/use-session-preference'

import { ArchiveSheet } from '@/components/archive-sheet'
import { WorldsSectionTabs } from '@/components/worlds-section-tabs'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, useTransition } from 'react'
import { ChevronRight, CircleHelp, Clock3 } from 'lucide-react'
import { ArchiveLinkButton } from '@/components/archive-link-button'
import { submitDreamcatcherWorld } from '@/lib/actions/worlds'
import { submitSignalResponse, type PublicInvestigation } from '@/lib/actions/signal-tasks'
import type { DreamcatcherJob, DreamcatcherRoom, DreamcatcherStatus } from '@/lib/dreamcatchers'
import { isDreamcatcherWorking, type DreamcatcherLiveVideoLibrary } from '@/lib/dreamcatcher-live'
import { DreamcatcherLiveVideo } from './dreamcatcher-live-video'
import roomStyles from './worlds-room.module.css'
import playerStyles from './dreamcatcher-live-video.module.css'
import styles from '../../live-observation-room.module.css'

type RoomTab = 'dispatch' | 'observations'
type Detail = { investigationId: string; taskId?: string }

const STATUS_LABEL: Record<DreamcatcherStatus, string> = {
  processing: 'PROCESSING',
  paused: 'PAUSED',
  idle: 'READY',
  offline: 'OFFLINE',
  awaiting_signal: 'PREPARING SIGNALS',
}

function localTime(timeZone: string, now: number) {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, minute: '2-digit', second: '2-digit', timeZone }).format(new Date(now))
}

function jobStatus(job: DreamcatcherJob) {
  if (job.roundStatus) return roundLabel(job.roundStatus, job.roundNumber, job.generationStatus)
  if (job.status === 'processing') return `ROUND ${job.roundNumber} · PROCESSING`
  if (job.status === 'returning') return `ROUND ${job.roundNumber} · RETURNING TO DEVICE`
  if (job.status === 'awaiting_vote' || job.status === 'awaiting_dispatch') return 'SIGNAL DISPATCH PENDING'
  return 'WAITING FOR DEVICE'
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
}) {
  const router = useRouter()
  const [selectedSlug, setSelectedSlug] = useSessionPreference('mc:view:worlds:room', rooms[0]?.slug ?? '')
  const [savedTab, setActiveTab] = useSessionPreference<RoomTab>('mc:view:worlds:tab', 'dispatch')
  // Older sessions may still hold the removed Queue or Chat tabs.
  const activeTab = ['dispatch', 'observations'].includes(savedTab) ? savedTab : 'dispatch'
  const [queueExpanded, setQueueExpanded] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [submitOpen, setSubmitOpen] = useState(!!reportSlug)
  const [targetSlug, setTargetSlug] = useState(reportSlug)
  const [detail, setDetail] = useState<Detail | null>(() => {
    const item = investigations.find(inv => inv.days.some(day => day.task.id === voteTaskId))
    return item ? { investigationId: item.id, taskId: voteTaskId } : null
  })
  const [dream, setDream] = useState('')
  const [submissionKey, setSubmissionKey] = useState('')
  const [submissionUnknown, setSubmissionUnknown] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [pendingChoice, setPendingChoice] = useState('')
  const [voteError, setVoteError] = useState('')
  const [isPending, startTransition] = useTransition()
  const selected = rooms.find((room) => room.slug === (targetSlug ?? selectedSlug)) ?? rooms[0]
  const [now, setNow] = useState(rooms[0]?.observedAt ?? 0)
  const orderedQueue = deviceQueueOrder(rooms.flatMap(room => room.queue))
  const currentJob = orderedQueue.find((job) => job.roundStatus === 'processing' || (!job.roundStatus && job.status === 'processing'))
  const working = isDreamcatcherWorking(selected?.status ?? 'idle', selected?.queue ?? [])
  const clock = localTime(selected?.timeZone ?? 'UTC', now)
  const roomInvestigations = useMemo(() => investigations.filter(item => item.roundBased).toSorted((a, b) => {
    const open = (item: PublicInvestigation) => item.days.some(day => !day.task.closed && !day.task.mySelection)
    return Number(open(b)) - Number(open(a)) || (b.days.at(-1)?.revealAt ?? '').localeCompare(a.days.at(-1)?.revealAt ?? '')
  }), [investigations])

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

  function chooseRoom(slug: string) {
    setTargetSlug(undefined)
    setSelectedSlug(slug)
    setActiveTab('dispatch')
    setQueueExpanded(false)
    setStatusMessage('')
  }

  function submitDream(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canUseArray || activeWorld !== null || !dream.trim() || selected.status === 'offline' || isPending || submissionUnknown) return
    setStatusMessage('')
    const key = submissionKey || crypto.randomUUID()
    setSubmissionKey(key)
    startTransition(async () => {
      try {
      const result = await submitDreamcatcherWorld({
        dreamcatcherSlug: selected.slug,
        submissionKey: key,
        name: dream.trim().slice(0, 80),
        description: dream.trim(),
      })
      if (result.error) {
        setStatusMessage(result.error)
        return
      }
      setDream('')
      setSubmitOpen(false)
      setActiveTab('observations')
      setStatusMessage('Your proposal is in the search queue.')
      router.refresh()
      } catch { setSubmissionUnknown(true); setStatusMessage('Result unconfirmed. Refresh the queue to check your submission before trying again.') }
    })
  }

  const dispatch = detail ? investigations.find(item => item.id === detail.investigationId) ?? null : null
  const dispatchDay = dispatch?.days.find(day => day.task.id === detail?.taskId)
    ?? dispatch?.days.findLast(day => !day.task.closed) ?? dispatch?.days.at(-1)

  function closeVote() {
    setDetail(null)
    setPendingChoice('')
    if (voteTaskId) router.replace('/worlds', { scroll: false })
  }

  function confirmSignal() {
    if (!canUseArray || !dispatchDay?.task.canRespond || !pendingChoice || isPending || submissionUnknown) return
    setVoteError('')
    startTransition(async () => {
      try {
      const result = await submitSignalResponse(dispatchDay.task.id, pendingChoice)
      if (!result.ok) {
        setVoteError(result.error ?? 'Could not record this signal.')
        return
      }
      closeVote()
      router.refresh()
      } catch { setSubmissionUnknown(true); setVoteError('Result unconfirmed. Refresh the queue to check your signal before trying again.') }
    })
  }

  return (
    <main className={`main ${styles.page} ${roomStyles.scrollPage}`} data-route-scroll>
      <h1 className="sr-only">Worlds</h1>

      <RootBrandHeader />
      <WorldsSectionTabs active="explore" />
      <nav className={`${styles.objectNav} ${roomStyles.navigation}`} aria-label="Parallax Array locations">
        <ArchiveTabs mode="filter" ariaLabel="Parallax Array location" activeId={selected.slug}
          items={rooms.map(room=>({id:room.slug,label:room.city.toUpperCase()}))} onChange={chooseRoom} />

      </nav>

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
        <section className={`${styles.sectionPanel} ${roomStyles.devicePanel}`} aria-labelledby="device-status">
          <header className={styles.queueHeader}>
            <div><div className={styles.eyebrow}>CURRENT DEVICE STATE</div><h2 id="device-status">{STATUS_LABEL[selected.status]}</h2></div>
            <strong className={styles.queueCount}>{selected.code}</strong>
          </header>
          <p className={roomStyles.deviceSummary}>
            {selected.status === 'offline' ? 'OBSERVATIONS CLOSED' : selected.status === 'paused' ? 'PAUSED · QUEUE OPEN' : currentJob ? `ROUND ${currentJob.roundNumber} · QUEUE OPEN` : 'OBSERVATIONS OPEN'}
          </p>
          <div className={styles.dreamActionRow}>
            <ArchiveButton variant="ghost" aria-label="How this Parallax Array works" className={styles.infoButton} onClick={() => setInfoOpen(true)} type="button"><CircleHelp aria-hidden size={20} /></ArchiveButton>
            {activeWorld ? <ArchiveLinkButton href={`/worlds/${encodeURIComponent(activeWorld)}`} variant="primary">View My Observation</ArchiveLinkButton>
              : canUseArray ? <ArchiveButton variant="primary" className={styles.primaryButton} disabled={activeWorld === undefined || selected.status === 'offline'} onClick={() => { setSubmissionKey(crypto.randomUUID()); setSubmitOpen(true) }}>Report My Scene</ArchiveButton>
              : <ArchiveLinkButton href={`/${loggedIn ? 'register' : 'login'}?redirect=${encodeURIComponent(`/worlds?report=${selected.slug}`)}`} variant="secondary">{loggedIn ? 'Complete Registration' : 'Log In to Report'}</ArchiveLinkButton>}
          </div>
          {activeWorld ? <p className={styles.formStatus}>Your next report opens when the final result is published.</p> : null}
          {activeWorld === undefined ? <p className={styles.formStatus}>Observation status is unavailable. Refresh to try again.</p> : null}
          {statusMessage ? <p aria-live="polite" className={styles.formStatus}>{statusMessage}</p> : null}
        </section>

        <section className={`${styles.sectionPanel} ${roomStyles.queueOverview}`} aria-label="Device queue">
          <div className={roomStyles.queueHeading}><h2>SEARCH QUEUE{orderedQueue.length ? ` · ${orderedQueue.length}` : ''}</h2>{!orderedQueue.length ? <span>No observations waiting</span> : null}</div>
          <div id="device-queue-items">
            {(queueExpanded ? orderedQueue : orderedQueue.slice(0, 3)).map(job => <details className={roomStyles.queueEntry} key={`${selected.id}-${job.id}`}>
              <summary className={roomStyles.queueSummary}>
                <span className={roomStyles.queueTitle}>{job.title}</span>
                <span className={roomStyles.queueMeta}>Round {job.roundNumber} · {job.roundStatus === 'processing' || (!job.roundStatus && job.status === 'processing') ? 'Searching' : 'Waiting'}{job.searchMinutes ? ` · ${job.searchMinutes} min` : ''}</span>
                <ChevronRight aria-hidden size={14} />
              </summary>
              <div className={roomStyles.queueDetail}><p>{job.description || job.title}</p><p>Submitted by {job.submitter}</p><Link href={`/worlds/${encodeURIComponent(job.worldId)}`} prefetch={false}>Open observation <ChevronRight aria-hidden size={14} /></Link></div>
            </details>)}
          </div>
          {orderedQueue.length > 3 ? <ArchiveButton variant="ghost" className={roomStyles.queueToggle} aria-expanded={queueExpanded} aria-controls="device-queue-items" onClick={() => setQueueExpanded(value => !value)}>{queueExpanded ? 'SHOW LESS' : `SHOW ALL ${orderedQueue.length}`}</ArchiveButton> : null}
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
              return <ArchiveButton variant="secondary" className={styles.dispatchItem} key={investigation.id} onClick={() => { setStatusMessage(''); setVoteError(''); setPendingChoice(day?.task.mySelection ?? ''); setDetail({ investigationId: investigation.id }) }} type="button"><span className={styles.dispatchMosaic}>{options.slice(0, 4).map((asset) => asset.display_url || asset.processed_url ? <Image alt="" height={80} key={asset.id} src={asset.display_url ?? asset.processed_url!} width={80} unoptimized /> : null)}</span><span className={styles.dispatchCopy}><span className={styles.eyebrow}>ROUND {(day?.dayIndex ?? 0) + 1} · {options.length} SIGNALS</span><strong>{investigation.title}</strong><PublisherIdentity name={investigation.discovererName || 'Unknown creator'} avatar={investigation.discovererAvatar} />{day?.task.mySelection || day?.task.initiatorOnly || day?.task.closed ? <small>{day?.task.mySelection ? 'CHOICE RECORDED' : day?.task.initiatorOnly ? 'WAITING FOR ORIGINAL SUBMITTER' : 'ROUND CLOSED'}</small> : null}</span><ChevronRight aria-hidden size={18} /></ArchiveButton>
            })}
            {!roomInvestigations.length ? <div className={styles.emptyRoom}>NO SIGNALS AWAITING A COMMUNITY CHOICE</div> : null}
          </div> : null}

          {activeTab === 'observations' && !loggedIn ? <div className={roomStyles.signIn} role="tabpanel" id="world-room-observations" aria-labelledby="world-room-observations-tab"><p>Log in to follow your observations.</p><ArchiveLinkButton href="/login?redirect=%2Fworlds%2Flive" variant="secondary">LOG IN</ArchiveLinkButton></div> : null}

          {activeTab === 'observations' && loggedIn ? <div className={styles.queueList} role="tabpanel" id="world-room-observations" aria-labelledby="world-room-observations-tab">
            {rooms.flatMap(room => room.myObservations ?? []).map(job => <Link className={`${styles.queueItem} ${roomStyles.queueLink}`} key={job.id} href={`/worlds/${encodeURIComponent(job.worldId)}`} prefetch={false}><ChevronRight aria-hidden size={16} /><span><strong>{job.title}</strong><small>{job.roundStatus === 'awaiting_assets' ? 'Device processing complete. Waiting for signals to return.' : 'Open your observation to follow its progress.'}</small></span><span className={styles.queueStatus}>{jobStatus(job)}</span></Link>)}
            {!rooms.some(room => room.myObservations?.length) ? <div className={styles.emptyRoom}>NO ONGOING EXPLORATIONS</div> : null}
          </div> : null}

        </section>
      </div>


      </div>
      {infoOpen ? <ArchiveSheet open onClose={() => setInfoOpen(false)} title="How the Parallax Array works" dirty={false} busy={false}><div className={styles.dialogBody}><p>The Parallax Array receives signals from worlds adjacent to ours. Your observations help bring them into focus.</p><p>Explore sends one proposal at a time through the shared search queue. Each search is assigned 10 to 30 minutes. The vote opens when the search ends and all candidates are ready.</p><p>The proposal leaves the queue while the 24-hour vote is open. A vote eliminates one candidate and sends the survivors back to search. If nobody votes, we email the author and pause the proposal until they choose.</p><p>Explore narrows four candidates to one over three rounds. The confirmed world moves to Observe, where device owners can look for it and share what they find.</p></div></ArchiveSheet> : null}

      {submitOpen && canUseArray && activeWorld === null ? <ArchiveSheet open onClose={() => setSubmitOpen(false)} title="Report My Scene" dirty={!submissionUnknown && !!dream.trim()} busy={isPending}><form className={styles.submissionForm} onSubmit={submitDream}><label htmlFor="dream-description">WHAT DID YOU OBSERVE?</label><ArchiveTextarea autoFocus className={styles.textArea} id="dream-description" maxLength={2000} minLength={20} onChange={(event) => setDream(event.target.value)} placeholder="Describe something you saw, remembered, or experienced…" rows={5} value={dream} /><ArchiveButton variant="primary" className={styles.primaryButton} disabled={dream.trim().length < 20 || selected.status === 'offline' || isPending || submissionUnknown} type="submit">{isPending ? 'JOINING…' : 'JOIN SEARCH QUEUE'}</ArchiveButton>{statusMessage ? <p role="status" className={styles.formStatus}>{statusMessage}</p> : null}{submissionUnknown && <ArchiveButton variant="primary" type="button" className={styles.primaryButton} onClick={() => window.location.reload()}>Reload and check queue</ArchiveButton>}</form></ArchiveSheet> : null}

      {detail && dispatch ? <SignalVoteSheet investigation={dispatch} day={dispatchDay} canUseArray={canUseArray} pendingChoice={pendingChoice}
        onChoose={setPendingChoice} onRound={taskId => { setPendingChoice(''); setVoteError(''); setDetail({ investigationId: dispatch.id, taskId }) }}
        onConfirm={confirmSignal} onClose={closeVote}
        busy={isPending} error={voteError} unknown={submissionUnknown} /> : null}
    </main>
  )
}
