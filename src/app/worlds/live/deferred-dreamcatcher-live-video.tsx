'use client'

import { useEffect, useRef, useState } from 'react'
import SmartImage from '@/components/smart-image'
import type { DreamcatcherLiveVideoLibrary } from '@/lib/dreamcatcher-live'
import styles from './dreamcatcher-live-video.module.css'

type LoadedVideo = {
  Player: typeof import('./dreamcatcher-live-video').DreamcatcherLiveVideo
  library: DreamcatcherLiveVideoLibrary
}

export function DeferredDreamcatcherLiveVideo({ enabled, fallbackImage, label, working }: {
  enabled: boolean
  fallbackImage: string
  label: string
  working: boolean
}) {
  const frame = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [showStill, setShowStill] = useState(false)
  const [stillSettled, setStillSettled] = useState(false)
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
    if (!visible || showStill) return
    // Paint the room and reserve the existing media frame before requesting the still.
    let frameId = requestAnimationFrame(() => {
      frameId = requestAnimationFrame(() => setShowStill(true))
    })
    return () => cancelAnimationFrame(frameId)
  }, [visible, showStill])

  useEffect(() => {
    if (!enabled || !visible || !showStill || stillSettled) return
    // A stalled image should not indefinitely hold up the live signal.
    const timeout = window.setTimeout(() => setStillSettled(true), 1600)
    return () => window.clearTimeout(timeout)
  }, [enabled, visible, showStill, stillSettled])

  useEffect(() => {
    if (!enabled || !visible || !stillSettled || loaded || unavailable) return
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
  }, [enabled, loaded, stillSettled, unavailable, visible])

  const Player = enabled ? loaded?.Player : undefined
  return <div ref={frame} className={styles.player}>
    {showStill &&
      <SmartImage key={fallbackImage} src={fallbackImage} alt={`${label} — still image`}
        sizes="(max-width: 767px) 100vw, (max-width: 1200px) 65vw, 780px" quality={60}
        onLoad={() => setStillSettled(true)} onError={() => setStillSettled(true)} />}
    {Player && loaded && <Player library={loaded.library} label={label} working={working} />}
    {unavailable && <span className={styles.liveBadge} role="status">SIGNAL UNAVAILABLE</span>}
  </div>
}
