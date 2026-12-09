'use client'
import { use, useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { getDashboardEvents, getDashboardOverview, getDashboardUpdates } from '@/lib/actions/dashboard'
import { DashboardVoyagerHeader, type DashboardVoyager } from '@/components/dashboard-voyager-header'
import { DashboardStats } from '@/components/dashboard-stats'
import { EventRail } from '@/components/dashboard-content'
import { AndroidInstallUpdates } from '@/components/android-install'
import { ArchiveButton } from '@/components/archive-button'

const ExploreVoteDialog = dynamic(() => import('@/components/explore-vote-dialog').then(module => module.ExploreVoteDialog))

type Updates = Awaited<ReturnType<typeof getDashboardUpdates>>
type Events = Awaited<ReturnType<typeof getDashboardEvents>>
type Overview = Awaited<ReturnType<typeof getDashboardOverview>>

export function DashboardSummary({ voyager, events }: { voyager: DashboardVoyager; events: Promise<Events> }) {
  const [awaitingYou, setAwaitingYou] = useState<number | null>(null)
  useEffect(() => {
    let active = true
    void Promise.resolve(events).then(value => { if (active) setAwaitingYou(value.awaitingYou) }).catch(() => {})
    return () => { active = false }
  }, [events])
  return <DashboardVoyagerHeader voyager={{ ...voyager, awaitingYou }} />
}

export function DashboardOverview({ initial }: { initial: Promise<Overview> }) {
  const streamed = use(initial)
  const [updated, setUpdated] = useState<Overview | null>(null)
  const [pending, startTransition] = useTransition()
  const data = updated ?? streamed
  return <><DashboardStats stats={data.stats} />{data.errors.length > 0 && <div className="archive-inline-notice" role="status"><p>The latest counts could not be loaded.</p><ArchiveButton variant="secondary" loading={pending} onClick={() => startTransition(async () => { setUpdated(await getDashboardOverview()) })}>Retry counts</ArchiveButton></div>}</>
}

export function DashboardUpdates({ initial }: { initial: Promise<Updates> }) {
  const streamed = use(initial)
  const [updated, setUpdated] = useState<Updates | null>(null)
  const [pending, startTransition] = useTransition()
  const [retryFailed, setRetryFailed] = useState(false)
  const data = updated ?? streamed
  const incomplete = data.errors.length > 0 || retryFailed
  const retry = () => startTransition(async () => {
    try { setUpdated(await getDashboardUpdates()); setRetryFailed(false) } catch { setRetryFailed(true) }
  })
  return <section aria-labelledby="updates-heading"><div className="dashboard-section-heading"><h2 id="updates-heading">Updates</h2></div>
    {incomplete && <div className="archive-inline-notice" role="status"><p>Some updates could not be loaded.</p><ArchiveButton variant="secondary" loading={pending} onClick={retry}>Retry updates</ArchiveButton></div>}
    <AndroidInstallUpdates updates={data.updates} />
    {!data.updates.length && !incomplete && <p>No updates have been published yet.</p>}
  </section>
}

export function DashboardVoting({ initial, voteTaskId }: { initial: Promise<Events>; voteTaskId?: string }) {
  const router = useRouter()
  const streamed = use(initial)
  const [updated, setUpdated] = useState<Events | null>(null)
  const [pending, startTransition] = useTransition()
  const [retryFailed, setRetryFailed] = useState(false)
  const [vote, setVote] = useState<{ taskId: string; title?: string } | null>(() => voteTaskId ? { taskId: voteTaskId } : null)
  const [expiredThrough, setExpiredThrough] = useState(0)
  const opener = useRef<HTMLButtonElement>(null)
  const data = updated ?? streamed
  const visibleEvents = data.events.filter(event => !event.endsAt || Date.parse(event.endsAt) > expiredThrough)
  const nextDeadline = Math.min(...visibleEvents.flatMap(event => event.endsAt ? [Date.parse(event.endsAt)] : []))
  useEffect(() => {
    if (!Number.isFinite(nextDeadline)) return
    const timer = window.setTimeout(() => {
      setExpiredThrough(Math.max(nextDeadline, Date.now()))
      setUpdated(null)
      router.refresh()
    }, Math.max(0, nextDeadline - Date.now()))
    return () => window.clearTimeout(timer)
  }, [nextDeadline, router])
  const incomplete = data.errors.length > 0 || retryFailed
  const retry = () => startTransition(async () => {
    try { setUpdated(await getDashboardEvents()); setRetryFailed(false) } catch { setRetryFailed(true) }
  })
  function closeVote() {
    setVote(null)
    if (voteTaskId) router.replace('/console', { scroll: false })
    requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }))
  }
  return <section aria-labelledby="voting-heading"><div className="dashboard-section-heading"><h2 id="voting-heading">Voting</h2></div>
    {visibleEvents.length ? <EventRail key={visibleEvents.map(event => event.id).join(',')} events={visibleEvents} onOpenVote={(event, button) => {
      if (!event.voteTaskId) return
      opener.current = button
      setVote({ taskId: event.voteTaskId, title: event.title })
    }} /> : !incomplete && <p>There are no open votes right now.</p>}
    {incomplete && <div className="archive-inline-notice" role="status"><p>Some votes could not be loaded.</p><ArchiveButton variant="secondary" loading={pending} onClick={retry}>Retry votes</ArchiveButton></div>}
    {vote && <ExploreVoteDialog key={vote.taskId} taskId={vote.taskId} title={vote.title} returnPath="/console" onClose={closeVote} />}
  </section>
}

export function DashboardSectionLoading({ title }: { title: string }) {
  return <section aria-busy="true" aria-label={`Loading ${title}`}><div className="dashboard-section-heading"><h2>{title}</h2></div><p role="status">RETRIEVING ARCHIVE</p></section>
}
