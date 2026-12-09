'use client'

import { useEffect, useRef, useState } from 'react'
import { createInitiationReadMeter, type InitiationUpdate, type InitiationUpdateReadResult } from '@/lib/initiation-updates'
import { sectionVisible } from '@/lib/initiation-engagement'
import { announceInitiationReads } from './initiation-updates-provider'
import styles from './initiation-update-notice.module.css'

export type InitiationReadAction = (userId: string, ids: string[]) => Promise<InitiationUpdateReadResult>

export function InitiationUpdateNotice({ update, userId, blocked, onViewed, onOrange = false }: {
  update: InitiationUpdate; userId: string; blocked: boolean; onViewed: InitiationReadAction; onOrange?: boolean
}) {
  const notice = useRef<HTMLDivElement>(null)
  const handledAnchor = useRef(false)
  const [read, setRead] = useState(false)
  useEffect(() => {
    const element = notice.current
    if (!element || blocked || read) return
    if (!handledAnchor.current && window.location.hash === `#initiation-update-${update.id}`) {
      handledAnchor.current = true
      element.scrollIntoView({ block: 'start', behavior: 'instant' })
      element.focus({ preventScroll: true })
    }
    let active = true
    let intersects = false
    let pending = false
    let retryAt = 0
    const exposed = createInitiationReadMeter()
    const sample = () => {
      if (!active || pending || performance.now() < retryAt) return
      const rect = element.getBoundingClientRect()
      const nav = Array.from(document.querySelectorAll('.bottom-nav')).find(item => item.getBoundingClientRect().height > 0)
      const bottom = nav?.getBoundingClientRect().top ?? window.innerHeight
      const visible = intersects && document.visibilityState === 'visible' && document.hasFocus()
        && !document.querySelector('dialog[open]') && sectionVisible(rect.top, rect.bottom, 0, bottom)
      if (!exposed(performance.now(), visible)) return
      pending = true
      void onViewed(userId, [update.id]).then(result => {
        if (result.status !== 'ready' || result.userId !== userId || !result.acknowledged.includes(update.id)) return
        if (active) setRead(true)
        announceInitiationReads(userId, result.acknowledged)
      }).catch(() => {}).finally(() => {
        pending = false
        retryAt = performance.now() + 15_000
        exposed(performance.now(), false)
      })
    }
    const observer = new IntersectionObserver(([entry]) => { intersects = entry.isIntersecting; sample() })
    observer.observe(element)
    const pause = () => { exposed(performance.now(), false) }
    const timer = setInterval(sample, 250)
    document.addEventListener('visibilitychange', pause)
    window.addEventListener('blur', pause)
    window.addEventListener('focus', sample)
    return () => {
      active = false
      observer.disconnect()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', pause)
      window.removeEventListener('blur', pause)
      window.removeEventListener('focus', sample)
    }
  }, [blocked, onViewed, read, update.id, userId])

  return <div ref={notice} tabIndex={-1} role="note" id={`initiation-update-${update.id}`} className={`${styles.notice}${onOrange ? ` ${styles.onOrange}` : ''}`} data-initiation-update={update.id} data-read={read}>
    <p><span className={styles.badge}>{read ? 'UPDATE' : 'NEW'}</span><strong>{update.summary}</strong></p>
    {update.detail && <p className={styles.detail}>{update.detail}</p>}
  </div>
}
