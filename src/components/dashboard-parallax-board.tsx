'use client'

import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useRef, useState } from 'react'
import { ArchiveButton } from './archive-button'
import { ArchiveLinkButton } from './archive-link-button'
import SmartImage from './smart-image'
import { useParallaxQueueUpdate } from '@/lib/parallax-queue-client'
import type { readDashboardParallax } from '@/lib/dashboard-parallax'
import styles from './dashboard-parallax-board.module.css'

type Snapshot = NonNullable<Awaited<ReturnType<typeof readDashboardParallax>>>
const ExploreObservationSheet = dynamic(() => import('@/app/worlds/live/explore-observation').then(module => module.ExploreObservationSheet))
const FRAME_RESOLUTION = 24

function sampleFrame(canvas: Element | null, image: HTMLImageElement) {
  if (!(canvas instanceof HTMLCanvasElement) || !image.naturalWidth || !image.naturalHeight) return
  const context = canvas.getContext('2d')
  if (!context) return

  const side = Math.min(image.naturalWidth, image.naturalHeight)
  const x = (image.naturalWidth - side) / 2
  const y = (image.naturalHeight - side) / 2
  context.drawImage(image, x, y, side, side, 0, 0, FRAME_RESOLUTION, FRAME_RESOLUTION)
  canvas.hidden = false
}

function sampleCachedFrame(canvas: HTMLCanvasElement | null) {
  const image = canvas?.previousElementSibling
  if (image instanceof HTMLImageElement && image.complete) sampleFrame(canvas, image)
}

export function DashboardParallaxBoard({ snapshot, viewerId = null, reportHref, reportLabel = 'Report My Scene', observationId }: {
  snapshot: Snapshot; viewerId?: string | null; reportHref?: string; reportLabel?: string; observationId?: string
}) {
  const update = useParallaxQueueUpdate(viewerId, snapshot.observedAt)
  const { current, next, processing, total, awaitingWorldLab } = update?.queue ?? snapshot.queue
  const { frames } = snapshot
  const status = update?.room.status ?? snapshot.status
  const waiting = total - processing
  const activeWorld = update?.activeWorld
  const actionHref = activeWorld ? `/worlds/${encodeURIComponent(activeWorld)}`
    : update && viewerId && activeWorld === null
      ? (status === 'offline' ? undefined : `/worlds?report=${encodeURIComponent(snapshot.slug)}`)
      : reportHref
  const actionLabel = activeWorld ? 'View My Observation'
    : update && viewerId && activeWorld === null ? 'Report My Scene' : reportLabel
  const statusRecord = status === 'offline' || status === 'paused' ? undefined : current
  const [showNext, setShowNext] = useState(() => !!next && next.worldId === observationId)
  const [observation, setObservation] = useState(() => observationId ? [statusRecord, next].find(record => record?.worldId === observationId) : undefined)
  const observationTrigger = useRef<HTMLButtonElement>(null)
  const isNext = !!next && showNext
  const statusLabel = status === 'offline' ? 'Offline' : status === 'paused' ? 'Paused' : awaitingWorldLab ? 'Awaiting WorldLab' : current ? 'Now observing' : 'Array ready'
  const label = isNext ? 'Up next' : statusLabel
  const record = isNext ? next : statusRecord
  const incoming = frames.slice(4).reverse()
  const images = [...incoming, ...frames.slice(0, 4)]

  function closeObservation() {
    setObservation(undefined)
    requestAnimationFrame(() => observationTrigger.current?.focus({ preventScroll: true }))
    const url = new URL(window.location.href)
    if (!url.searchParams.has('observation')) return
    url.searchParams.delete('observation')
    window.history.replaceState(null, '', url)
  }

  return <section className={styles.board} aria-labelledby="dashboard-array-title">
    <h2 id="dashboard-array-title">Parallax Array</h2>
    <div className={styles.overview}>
      <dl className={styles.counts}>
        <div><dt>In progress</dt><dd>{processing}</dd></div>
        <div><dt>In queue</dt><dd>{waiting}</dd></div>
      </dl>
      {images.length > 0 && <div className={styles.strip} aria-hidden="true">
        <div className={styles.frames} data-incoming={incoming.length}>
          {images.map(src => <span className={styles.frame} key={src}>
            <SmartImage src={src} alt="" sizes="52px" width={60} height={60}
              onLoad={({ currentTarget }) => sampleFrame(currentTarget.nextElementSibling, currentTarget)} />
            <canvas ref={sampleCachedFrame} width={FRAME_RESOLUTION} height={FRAME_RESOLUTION} hidden />
          </span>)}
        </div>
      </div>}
    </div>
    <div className={styles.pager}>
      <div className={styles.record} aria-live="polite" aria-atomic="true">
        {record ? <ArchiveButton ref={observationTrigger} variant="ghost" className={styles.sceneTrigger} aria-haspopup="dialog" onClick={() => setObservation(record)}>
          <span className={styles.recordCopy}><span className={styles.status}>{label}</span><span className={styles.scene}>{record.title}</span></span>
          <ChevronRight className={styles.detailArrow} size={16} aria-hidden />
        </ArchiveButton> : <p className={styles.status}>{label}</p>}
      </div>
      {next && <div className={styles.controls}>
        <ArchiveButton variant="ghost" aria-label="Previous status" aria-disabled={!isNext} onClick={() => setShowNext(false)}><ChevronLeft size={16} aria-hidden /></ArchiveButton>
        <span>{isNext ? 2 : 1} / 2</span>
        <ArchiveButton variant="ghost" aria-label="Next status" aria-disabled={isNext} onClick={() => setShowNext(true)}><ChevronRight size={16} aria-hidden /></ArchiveButton>
      </div>}
    </div>
    <div className={styles.actions}>
      {actionHref && <ArchiveLinkButton href={actionHref} variant="primary">{actionLabel}</ArchiveLinkButton>}
      <ArchiveLinkButton className={styles.explore} href="/worlds" variant="ghost">Explore Worlds <ArrowRight size={14} aria-hidden /></ArchiveLinkButton>
    </div>
    {observation && <ExploreObservationSheet key={observation.worldId} target={observation}
      loginRedirect={`/console?observation=${encodeURIComponent(observation.worldId)}`} onClose={closeObservation} />}
  </section>
}
