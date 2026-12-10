'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Info } from 'lucide-react'
import { ReportBlockActions } from '@/components/report-block-actions'
import { LazyImage } from '@/components/lazy-image'
import { ExploreSignalStill } from '@/components/explore-signal-still'
import { ArchiveButton } from '@/components/archive-button'
import { ArchiveSheet } from '@/components/archive-sheet'
import { ArchiveTabs } from '@/components/archive-tabs'
import { CommentThread } from '@/components/comment-thread'
import { WorldReportSheet } from '@/components/world-report-sheet'
import { WorldByline } from '@/components/world-byline'
import { getDiscovererAvatars, getLatestWorldCovers } from '@/lib/actions/worlds'
import { stillImage } from '@/lib/dashboard-media'
import { getCommentCountsBulk } from '@/lib/actions/comments'
import { isFuzzyWorld, isOfficialWorld, worldByline, worldTags } from '@/lib/world-presentation'
import { useDeviceReporter } from '@/lib/use-device-reporter'
import { designateFirstObserver, getFirstObservers, getObserveOrder, getWorldReports } from '@/lib/actions/world-reports'
import { useAuth } from '@/lib/auth-context'
import { useSwipe } from '@/lib/use-swipe'
import type { ReportKind, WorldReportView } from '@/lib/world-reports'
import type { World } from '@/types/database'

type Tab = 'observed' | 'anomalies' | 'discussion'

function firstSentence(text: string) {
  const match = text.trim().match(/^[\s\S]+?[.!?。！？](\s|$)/)
  return (match ? match[0] : text).trim()
}

function ReportList({ reports, empty, onDesignate, onChanged }: {
  reports: WorldReportView[]
  empty: string
  /** Called after a report or block so the list reloads without the hidden posts. */
  onChanged: () => void
  /** Architects on a fuzzy official world: designate or clear the first observer. */
  onDesignate?: (report: WorldReportView) => void
}) {
  const { user } = useAuth()
  if (!reports.length) return <div className="archive-empty-state">{empty}</div>
  return (
    <ul className="world-reports">
      {reports.map((r) => (
        <li key={r.id} className={`world-report${r.isFirstObserver ? ' is-first' : ''}`}>
          {r.isFirstObserver && <span className="world-report__flag">FIRST OBSERVER</span>}
          <WorldByline byline={{ name: r.authorName, profileId: r.authorId, pending: false }} avatar={r.authorAvatar} label={r.at} />
          <span>{r.body}</span>
          {!!r.images.length && (
            <span className="world-report__images">
              {r.images.map((url) => (
                <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="world-report__image" aria-label="Open image">
                  <LazyImage src={url} sizes="(min-width: 768px) 240px, 40vw" style={{ objectFit: 'cover', display: 'block' }} />
                </a>
              ))}
            </span>
          )}
          <ReportBlockActions target={{ kind: 'world_report', id: r.id }} authorName={r.authorName} isOwn={!!user.id && user.id === r.authorId}
            onChanged={onChanged} />
          {onDesignate && (
            <ArchiveButton variant="secondary" size="compact" onClick={() => onDesignate(r)}>
              {r.isFirstObserver ? 'REMOVE FIRST OBSERVER' : 'DESIGNATE FIRST OBSERVER'}
            </ArchiveButton>
          )}
        </li>
      ))}
    </ul>
  )
}

export function EstablishedWorldDetail({ world, loginRedirect, onNavigate, onCompositionChange }: {
  world: World
  loginRedirect?: string
  onNavigate?: (worldId: string) => void
  onCompositionChange?: (kind: 'comment' | 'reply', dirty: boolean, busy: boolean) => void
}) {
  const name = world.name_en || world.name
  const canReport = useDeviceReporter()
  const [tab, setTab] = useState<Tab>('observed')
  const [infoOpen, setInfoOpen] = useState(false)
  const [confirmedCover, setConfirmedCover] = useState<{ worldId: string; src: string | null } | null>(null)
  const [reportKind, setReportKind] = useState<ReportKind | null>(null)
  const [designating, setDesignating] = useState<WorldReportView | null>(null)
  const [designateBusy, setDesignateBusy] = useState(false)
  const [designateError, setDesignateError] = useState('')
  const { user } = useAuth()
  const content = useRef<HTMLDivElement>(null)
  const commentInProgress = useRef({ comment: false, reply: false })
  const [order, setOrder] = useState<string[]>([])
  const [observed, setObserved] = useState<WorldReportView[]>([])
  const [anomalous, setAnomalous] = useState<WorldReportView[]>([])
  const [observer, setObserver] = useState<{ id: string; name: string; avatar: string | null; image: string | null } | null>(null)
  const [discovererAvatar, setDiscovererAvatar] = useState<string | null>(null)
  const [discussions, setDiscussions] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const byline = worldByline(world, observer)
  const tags = worldTags(world, isFuzzyWorld(world.id, observer))
  const summary = firstSentence(world.description)
  const fuzzy = isFuzzyWorld(world.id, observer)
  // Only architects see the designation controls, and only on official worlds.
  const canDesignate = user.role === 'architect' && isOfficialWorld(world.id)

  async function confirmDesignation() {
    if (!designating) return
    setDesignateBusy(true); setDesignateError('')
    try {
      const result = await designateFirstObserver(world.id, designating.isFirstObserver ? null : designating.id)
      if (result.error) { setDesignateError(result.error); return }
      setDesignating(null)
      await load()
    } catch { setDesignateError('Result unconfirmed. Refresh to check before trying again.') }
    finally { setDesignateBusy(false) }
  }
  const avatar = isOfficialWorld(world.id) ? observer?.avatar ?? null : discovererAvatar
  // The first observer's photo becomes the world's picture until it has its own.
  const heroImage = (confirmedCover?.worldId === world.id ? confirmedCover.src : null)
    ?? stillImage('image', world.image_path) ?? stillImage('image', observer?.image)

  const load = useCallback(async () => {
    const [obs, ano, first] = await Promise.all([
      getWorldReports(world.id, 'observation'), getWorldReports(world.id, 'anomaly'), getFirstObservers([world.id]),
    ])
    setObserved(obs); setAnomalous(ano); setObserver(first[world.id] ?? null); setLoaded(true)
  }, [world.id])

  useEffect(() => { void Promise.resolve().then(load).catch(() => setLoaded(true)) }, [load])

  const canNavigate = !!onNavigate
  useEffect(() => {
    if (!canNavigate) return
    let live = true
    getObserveOrder().then((ids) => { if (live) setOrder(ids) }).catch(() => {})
    return () => { live = false }
  }, [canNavigate])
  const at = order.indexOf(world.id)
  const neighbours = { prev: at > 0 ? order[at - 1] : null, next: at >= 0 && at < order.length - 1 ? order[at + 1] : null }
  useSwipe((direction) => {
    const target = neighbours[direction]
    if (target && !Object.values(commentInProgress.current).some(Boolean)) onNavigate?.(target)
  }, canNavigate, content)
  const reportComposition = useCallback((kind: 'comment' | 'reply', dirty: boolean, busy: boolean) => {
    commentInProgress.current[kind] = dirty || busy
    onCompositionChange?.(kind, dirty, busy)
  }, [onCompositionChange])

  useEffect(() => {
    let live = true
    getLatestWorldCovers([world.id])
      .then(signals => { if (live) setConfirmedCover({ worldId: world.id, src: signals[world.id]?.cover ?? null }) })
      .catch(() => {})
    return () => { live = false }
  }, [world.id])

  useEffect(() => {
    if (!world.discoverer_id || isOfficialWorld(world.id)) return
    let live = true
    getDiscovererAvatars([world.discoverer_id]).then((map) => { if (live) setDiscovererAvatar(map[world.discoverer_id!] ?? null) }).catch(() => {})
    return () => { live = false }
  }, [world.id, world.discoverer_id])

  useEffect(() => {
    let live = true
    getCommentCountsBulk('world', [world.id]).then((map) => { if (live) setDiscussions(map[world.id] ?? 0) }).catch(() => {})
    return () => { live = false }
  }, [world.id])

  return (
    <div ref={content}>
      {/* The first discoverer's photo leads the page, full width. */}
      <div className="world-detail__hero">
        {heroImage
          ? <ExploreSignalStill src={heroImage} alt={`Signal for ${name}`} sizes="320px" />
          : <div className="world-fuzzy"><strong>FUZZY SIGNAL</strong><span>Nobody has resolved this world yet. Be the first to observe it.</span></div>}
      </div>

      <header className="world-detail__title">
        <span className="world-row__id">{world.id}</span>
        <span className="world-tags">{tags.map((t) => <span key={t} className="world-tag">{t}</span>)}</span>
      </header>

      <div className="world-detail__who">
        <WorldByline byline={byline} avatar={avatar} label={byline.pending ? 'FIRST OBSERVER' : 'DISCOVERED BY'} />
      </div>

      <div className="world-detail__summary">
        <p>{summary}</p>
        <ArchiveButton variant="ghost" size="compact" className="world-detail__icon" aria-label="All observation details" onClick={() => setInfoOpen(true)}><Info aria-hidden size={20} /></ArchiveButton>
      </div>

      <p className="world-detail__notice">Use your device to search for this confirmed world. Record any clues as an observation or anomaly, or share them in Discussion.</p>

      <div className="world-actions world-detail__actions">
        <ArchiveButton variant="secondary" size="compact" onClick={() => setReportKind('observation')}>REPORT OBSERVATION</ArchiveButton>
        <ArchiveButton variant="secondary" size="compact" onClick={() => setReportKind('anomaly')}>REPORT ANOMALY</ArchiveButton>
      </div>

      <ArchiveTabs ariaLabel="World reports" activeId={tab} onChange={(id) => setTab(id as Tab)}
        items={[
          { id: 'observed', label: 'OBSERVED', count: observed.length },
          { id: 'anomalies', label: 'ANOMALIES', count: anomalous.length },
          { id: 'discussion', label: 'DISCUSSION', count: discussions },
        ]} />

      <div className="world-detail__panel">
        {tab === 'observed' && fuzzy && isOfficialWorld(world.id) && (
          <p className="world-detail__notice">Observations are reviewed by the team. The first accepted one becomes this world&apos;s first observer, and their photo becomes its picture.</p>
        )}
        {tab === 'observed' && <ReportList reports={observed} empty={loaded ? 'NO OBSERVATIONS REPORTED YET' : 'LOADING…'} onDesignate={canDesignate ? setDesignating : undefined} onChanged={() => void load()} />}
        {tab === 'anomalies' && <ReportList reports={anomalous} empty={loaded ? 'NO ANOMALIES REPORTED YET' : 'LOADING…'} onChanged={() => void load()} />}
        {tab === 'discussion' && <CommentThread subjectType="world" subjectId={world.id} subjectTitle={name}
          posthogEvent="world_comment_sent" allowImages loginRedirect={loginRedirect} onCompositionChange={reportComposition} />}
      </div>

      {infoOpen && (
        <ArchiveSheet open onClose={() => setInfoOpen(false)} title="Observation details">
          <div className="world-info">
            <dl>
              <div><dt>WORLD</dt><dd>{name} · {world.id}</dd></div>
              <div><dt>FIRST OBSERVED</dt><dd>{observer ? observer.name : isOfficialWorld(world.id) ? 'Not yet observed' : byline.name}</dd></div>
              <div><dt>DATE</dt><dd>{world.discovery_date}</dd></div>
              <div><dt>TAGS</dt><dd>{tags.join(' · ')}</dd></div>
            </dl>
            <p>{world.description}</p>
          </div>
        </ArchiveSheet>
      )}
      {designating && (
        <ArchiveSheet open onClose={() => setDesignating(null)} title={designating.isFirstObserver ? 'Remove first observer' : 'Designate first observer'} busy={designateBusy}>
          <div className="world-info">
            <p>
              {designating.isFirstObserver
                ? `${designating.authorName} will no longer be this world's first observer, and ${name} returns to a fuzzy signal.`
                : `${designating.authorName} becomes the first observer of ${name}. Their name appears as "by" and their first photo becomes the world's picture.`}
            </p>
            {designateError && <p role="alert">{designateError}</p>}
            <ArchiveButton variant="primary" fullWidth loading={designateBusy} onClick={() => void confirmDesignation()}>
              {designating.isFirstObserver ? 'REMOVE' : 'DESIGNATE'}
            </ArchiveButton>
          </div>
        </ArchiveSheet>
      )}
      {reportKind && (
        <WorldReportSheet key={reportKind} open kind={reportKind} worldId={world.id} worldName={name} canReport={canReport}
          onClose={() => setReportKind(null)}
          onSubmitted={() => { setTab(reportKind === 'observation' ? 'observed' : 'anomalies'); void load() }} />
      )}
    </div>
  )
}
