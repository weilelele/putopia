'use client'

import { useEffect, useRef, useState } from 'react'
import type { DreamcatcherLiveVideoLibrary } from '@/lib/dreamcatcher-live'
import styles from './dreamcatcher-live-video.module.css'

type LoadedVideo = {
  Player: typeof import('./dreamcatcher-live-video').DreamcatcherLiveVideo
  library: DreamcatcherLiveVideoLibrary
}

export function DeferredDreamcatcherLiveVideo({ enabled, label, working }: {
  enabled: boolean
  label: string
  working: boolean
}) {
  const frame = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [loaded, setLoaded] = useState<LoadedVideo | null>(null)
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    const element = frame.current
    if (!element) return
    let inView = typeof IntersectionObserver === 'undefined'
    const update = () => setVisible(inView && !document.hidden)
    const observer = inView ? null : new IntersectionObserver(([entry]) => {
      inView = !!entry?.isIntersecting
      update()
    })
    observer?.observe(element)
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      observer?.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  useEffect(() => {
    if (!enabled || !visible || loaded || unavailable) return
    const controller = new AbortController()
    let idle: number | undefined
    const timer = window.setTimeout(() => {
      const start = () => {
        const catalog = fetch('/api/worlds/live-video', { priority: 'low', signal: controller.signal })
          .then(async response => {
            if (!response.ok) throw new Error('Video catalog unavailable')
            return await response.json() as DreamcatcherLiveVideoLibrary
          })
        void Promise.all([catalog, import('./dreamcatcher-live-video')]).then(([library, module]) => {
          if (controller.signal.aborted) return
          if (Object.values(library).some(clips => clips.length > 0)) {
            setLoaded({ library, Player: module.DreamcatcherLiveVideo })
          } else setUnavailable(true)
        }).catch(() => {
          if (!controller.signal.aborted) setUnavailable(true)
        })
      }
      if ('requestIdleCallback' in window) idle = window.requestIdleCallback(start, { timeout: 1000 })
      else start()
    }, 250)
    return () => {
      window.clearTimeout(timer)
      if (idle !== undefined) window.cancelIdleCallback(idle)
      controller.abort()
    }
  }, [enabled, loaded, unavailable, visible])

  const Player = enabled ? loaded?.Player : undefined
  return <div ref={frame} className={styles.player}>
    {Player && loaded
      ? <Player library={loaded.library} label={label} working={working} />
      : <span className={styles.signalPlaceholder} role="status">{unavailable ? 'SIGNAL UNAVAILABLE' : 'NO SIGNAL'}</span>}
  </div>
}
