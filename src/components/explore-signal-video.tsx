'use client'
import { useEffect, useRef, useState } from 'react'
import { paintSignalStill } from '@/lib/signal-still-canvas'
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
  const toggle = useRef<() => void>(() => {})
  const [state, setState] = useState<'loading' | 'playing' | 'paused' | 'failed'>('loading')
  const [hasFrame, setHasFrame] = useState(false)

  useEffect(() => {
    const media = video.current, output = canvas.current, element = stage.current
    if (!media || !output || !element) return
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let pausedByUser = motion.matches, inView = false, disposed = false, failed = false, raf = 0, last = -Infinity, painted = false
    media.muted = true
    const draw = (time: number) => {
      if (disposed || media.paused || document.hidden || !inView) return
      if (media.readyState >= 2 && time - last >= 1000 / 12) {
        paintSignalStill(output, media, 'vote'); last = time
        if (!painted) { painted = true; setHasFrame(true) }
      }
      raf = requestAnimationFrame(draw)
    }
    const sync = () => {
      if (disposed) return
      if (document.hidden || !inView || pausedByUser || failed) {
        media.pause()
        if (!failed) setState('paused')
        return
      }
      if (!media.getAttribute('src')) media.src = src
      if (!media.paused) { setState('playing'); return }
      setState('loading')
      void media.play().catch(() => { if (!disposed && !failed && inView && !document.hidden) { pausedByUser = true; setState('paused') } })
    }
    const playing = () => { cancelAnimationFrame(raf); last = -Infinity; raf = requestAnimationFrame(draw); setState('playing') }
    const pause = () => { cancelAnimationFrame(raf); if (!failed) setState('paused') }
    const error = () => { failed = true; painted = false; cancelAnimationFrame(raf); setState('failed'); setHasFrame(false) }
    const changeMotion = () => { pausedByUser = motion.matches; sync() }
    toggle.current = () => {
      if (failed) { failed = false; pausedByUser = false; media.removeAttribute('src'); media.load() }
      else pausedByUser = !media.paused
      sync()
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
      media.pause(); media.removeAttribute('src'); media.load(); toggle.current = () => {}
    }
  }, [src])

  const action = state === 'playing' ? 'Pause' : state === 'failed' ? 'Retry' : 'Play'
  return <span ref={stage} className={styles.stage} data-frame={hasFrame}>
    {poster && <ExploreSignalStill src={poster} sizes="280px" treatment="vote" />}
    <video ref={video} className={styles.transport} crossOrigin="anonymous" muted loop playsInline preload="none" aria-hidden="true" />
    <canvas ref={canvas} className={styles.canvas} role="img" aria-label={label} />
    <button className={styles.toggle} type="button" onClick={() => toggle.current()} aria-label={`${action} ${label}`} aria-pressed={state === 'playing'}>{action}</button>
    {state === 'failed' && <span className="sr-only" role="status">Video unavailable. Showing the signal cover.</span>}
  </span>
}
