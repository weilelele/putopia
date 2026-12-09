'use client'

import { useEffect, useRef } from 'react'
import { ArrowRight } from 'lucide-react'
import { ArchiveLinkButton } from './archive-link-button'
import styles from './site-initiation-entry.module.css'

export interface InitiationEntryUpdate {
  kind: 'initiation' | 'package'
  summary: string
}

/** Presentation only: an unread update must come from verified account data. */
export function FloatingInitiationEntry({ update, href = '/voyager-initiation' }: { update?: InitiationEntryUpdate; href?: string }) {
  const floating = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = floating.current
    if (!element) return
    const root = document.documentElement
    let navigation: Element | null = null
    const measure = () => {
      const bottom = navigation?.getBoundingClientRect().height ?? 0
      root.style.setProperty('--initiation-entry-bottom', `${bottom}px`)
      root.style.setProperty('--initiation-entry-height', `${element.getBoundingClientRect().height}px`)
    }
    const sizes = new ResizeObserver(() => bindNavigation())
    sizes.observe(element)
    function bindNavigation() {
      // Next can retain a previous route's hidden navigation in its DOM cache.
      const next = Array.from(document.querySelectorAll('.bottom-nav'))
        .find(item => item.getBoundingClientRect().height > 0) ?? null
      if (navigation !== next) {
        if (navigation) sizes.unobserve(navigation)
        navigation = next
        if (navigation) sizes.observe(navigation)
      }
      measure()
    }
    const mutations = new MutationObserver(bindNavigation)
    mutations.observe(document.body, { childList: true })
    const shell = document.querySelector('.app-shell')
    if (shell) mutations.observe(shell, { childList: true })
    bindNavigation()
    window.addEventListener('resize', measure)
    return () => {
      sizes.disconnect()
      mutations.disconnect()
      window.removeEventListener('resize', measure)
      root.style.removeProperty('--initiation-entry-bottom')
      root.style.removeProperty('--initiation-entry-height')
    }
  }, [])

  return <div ref={floating} className={styles.floating} data-initiation-floating data-update-kind={update?.kind}>
    <ArchiveLinkButton href={href} variant="primary" className={styles.link}>
      <span className={styles.surface} aria-hidden />
      <span className={styles.copy}>
        {update && <span className={styles.update}><span className={styles.badge}>NEW</span><span>{update.summary}</span></span>}
        <span className={styles.title}>VOYAGER<br />INITIATION</span>
      </span>
      <ArrowRight size={20} aria-hidden />
    </ArchiveLinkButton>
  </div>
}
