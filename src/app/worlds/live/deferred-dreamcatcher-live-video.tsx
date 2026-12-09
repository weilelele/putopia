'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import type { DreamcatcherLiveVideoLibrary } from '@/lib/dreamcatcher-live'
import playerStyles from './dreamcatcher-live-video.module.css'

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
  const [loaded, setLoaded] = useState<LoadedVideo | null>(null)
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    const element = frame.current
    if (!enabled || !element) return
    const controller = new AbortController()
    let inView = typeof IntersectionObserver === 'undefined'
    let started = false
    let timer: number | undefined
    let idle: number | undefined

    function start() {
      if (started || !inView || document.hidden) return
      started = true
      const catalog = fetch('/api/worlds/live-video', { credentials: 'same-origin', priority: 'low', signal: controller.signal })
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

    function schedule() {
      if (started || !inView || document.hidden || timer !== undefined || idle !== undefined) return
      // Allow the room to paint and respond before starting optional media.
      timer = window.setTimeout(() => {
        timer = undefined
        if ('requestIdleCallback' in window) {
          idle = window.requestIdleCallback(() => { idle = undefined; start() }, { timeout: 1000 })
        } else start()
      }, 400)
    }

    const observer = inView ? null : new IntersectionObserver(([entry]) => {
      inView = !!entry?.isIntersecting
      schedule()
    })
    observer?.observe(element)
    document.addEventListener('visibilitychange', schedule)
    schedule()
    return () => {
      observer?.disconnect()
      document.removeEventListener('visibilitychange', schedule)
      if (timer !== undefined) window.clearTimeout(timer)
      if (idle !== undefined) window.cancelIdleCallback(idle)
      controller.abort()
    }
  }, [enabled])

  const still = <>
    <Image src={fallbackImage} alt={`${label} — still image`} fill sizes="(max-width: 640px) 100vw, 1200px"
      unoptimized={!fallbackImage.startsWith('/')} fetchPriority="low" />
    {unavailable && <span className={playerStyles.liveBadge} role="status">SIGNAL UNAVAILABLE</span>}
  </>
  const Player = enabled ? loaded?.Player : undefined
  return <div ref={frame} className={playerStyles.player}>
    {Player && loaded ? <Player library={loaded.library} fallbackImage={fallbackImage} label={label} working={working} /> : still}
  </div>
}
