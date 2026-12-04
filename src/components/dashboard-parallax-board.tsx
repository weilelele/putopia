'use client'

import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { ArchiveButton } from './archive-button'
import { ArchiveLinkButton } from './archive-link-button'
import SmartImage from './smart-image'
import type { readDashboardParallax } from '@/lib/dashboard-parallax'
import styles from './dashboard-parallax-board.module.css'

type Snapshot = NonNullable<Awaited<ReturnType<typeof readDashboardParallax>>>

export function DashboardParallaxBoard({ snapshot, reportHref }: { snapshot: Snapshot; reportHref?: string }) {
  const [showNext, setShowNext] = useState(false)
  const { current, next, status, frames, processing, waiting } = snapshot
  const isNext = !!next && showNext
  const statusLabel = status === 'offline' ? 'Offline' : status === 'paused' ? 'Paused' : current ? 'Now observing' : 'Array ready'
  const statusTitle = status === 'offline' || status === 'paused' ? null : current
  const label = isNext ? 'Up next' : statusLabel
  const title = isNext ? next : statusTitle
  const incoming = frames.slice(4).reverse()
  const images = [...incoming, ...frames.slice(0, 4)]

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
            <SmartImage src={src} alt="" sizes="52px" width={60} height={60} />
          </span>)}
        </div>
      </div>}
    </div>
    <div className={styles.pager}>
      <div aria-live="polite" aria-atomic="true">
        <p className={styles.status}>{label}</p>
        {title && <p className={styles.scene}>{title}</p>}
      </div>
      {next && <div className={styles.controls}>
        <ArchiveButton variant="ghost" aria-label="Previous status" aria-disabled={!isNext} onClick={() => setShowNext(false)}><ChevronLeft size={16} aria-hidden /></ArchiveButton>
        <span>{isNext ? 2 : 1} / 2</span>
        <ArchiveButton variant="ghost" aria-label="Next status" aria-disabled={isNext} onClick={() => setShowNext(true)}><ChevronRight size={16} aria-hidden /></ArchiveButton>
      </div>}
    </div>
    <div className={styles.actions}>
      {reportHref && <ArchiveLinkButton href={reportHref} variant="primary">Report My Scene</ArchiveLinkButton>}
      <ArchiveLinkButton className={styles.explore} href="/worlds" variant="ghost">Explore Worlds <ArrowRight size={14} aria-hidden /></ArchiveLinkButton>
    </div>
  </section>
}
