'use client'
import { useEffect, useRef, useState } from 'react'
import { paintSignalVideo } from '@/lib/signal-still-canvas'
import { ExploreSignalStill } from './explore-signal-still'
import styles from './explore-signal-video.module.css'

type Props = { src: string; poster?: string; label: string }

/** Remount on candidate changes so a late event can never paint the previous choice. */
export function ExploreSignalVideo(props: Props) {
  return <SignalVideo key={props.src} {...props} />
}

function SignalVideo({ src, poster, label }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLSpanElement>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [hasFrame, setHasFrame] = useState(false)

  useEffect(() => {
    const media = video.current, output = canvas.current, element = stage.current
    if (!media || !output || !element) return
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let inView = false, disposed = false, failed = false, raf = 0, last = -Infinity, painted = false
    media.muted = true
    const draw = (time: number) => {
      if (disposed || media.paused || document.hidden || !inView) return
      if (media.readyState >= 2 && time - last >= 1000 / 12) {
        paintSignalVideo(output, media); last = time
        if (!painted) { painted = true; setHasFrame(true) }
      }
      raf = requestAnimationFrame(draw)
    }
    const sync = () => {
      if (disposed) return
      if (document.hidden || !inView || motion.matches || failed) {
        media.pause()
        return
      }
      if (!media.getAttribute('src')) media.src = src
      if (media.paused) void media.play().catch(() => { /* Keep the still if autoplay is blocked. */ })
    }
    const playing = () => { cancelAnimationFrame(raf); last = -Infinity; raf = requestAnimationFrame(draw) }
    const pause = () => cancelAnimationFrame(raf)
    const error = () => { failed = true; painted = false; cancelAnimationFrame(raf); setUnavailable(true); setHasFrame(false) }
    const changeMotion = () => {
      sync()
      if (motion.matches && painted) { painted = false; setHasFrame(false) }
    }
    media.addEventListener('playing', playing)
    media.addEventListener('pause', pause)
    media.addEventListener('error', error)
    const observer = new IntersectionObserver(([entry]) => { inView = !!entry?.isIntersecting; sync() })
    observer.observe(element)
    document.addEventListener('visibilitychange', sync)
    motion.addEventListener('change', changeMotion)
    return () => {
      disposed = true; observer.disconnect(); cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', sync); motion.removeEventListener('change', changeMotion)
      media.removeEventListener('playing', playing); media.removeEventListener('pause', pause); media.removeEventListener('error', error)
      media.pause(); media.removeAttribute('src'); media.load()
    }
  }, [src])

  return <span ref={stage} className={styles.stage} data-frame={hasFrame}>
    {poster && <ExploreSignalStill src={poster} sizes="280px" treatment="vote" />}
    <video ref={video} className={styles.transport} crossOrigin="anonymous" muted loop playsInline preload="none" aria-hidden="true" />
    <canvas ref={canvas} className={styles.canvas} role="img" aria-label={label} />
    {unavailable && <span className="sr-only" role="status">Video unavailable. Showing the signal cover.</span>}
  </span>
}
