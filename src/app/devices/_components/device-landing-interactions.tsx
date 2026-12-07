'use client'

import Image from 'next/image'
import {
  createContext, useContext, useEffect, useRef, useState, useSyncExternalStore,
  type CSSProperties, type ReactNode, type RefObject,
} from 'react'
import SmartImage from '@/components/smart-image'
import styles from '../device-landing.module.css'

const assets = '/assets/device-landing'
const motionQuery = '(prefers-reduced-motion: reduce)'
const DemoMotion = createContext(false)

function subscribeToMotion(callback: () => void) {
  const query = window.matchMedia(motionQuery)
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}

export function DeviceDemos({ children }: { children: ReactNode }) {
  const reducedMotion = useSyncExternalStore(subscribeToMotion, () => window.matchMedia(motionQuery).matches, () => false)
  return <DemoMotion.Provider value={!reducedMotion}>{children}</DemoMotion.Provider>
}

function useVisibleDemo(ref: RefObject<HTMLElement | null>, enabled: boolean, update: (visible: boolean) => void) {
  useEffect(() => {
    if (!enabled || !ref.current) return

    let inView = false
    const sync = () => update(inView && !document.hidden)
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio >= 0.2
      sync()
    }, { threshold: 0.2 })

    observer.observe(ref.current)
    document.addEventListener('visibilitychange', sync)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', sync)
      update(false)
    }
  }, [enabled, ref, update])
}

export function ConsoleFilm() {
  const motion = useContext(DemoMotion)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [visible, setVisible] = useState(false)
  useVisibleDemo(videoRef, motion, setVisible)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (motion && visible) void video.play().catch(() => { /* Keep the poster if autoplay is blocked. */ })
    else video.pause()
  }, [motion, visible])

  return (
    <video
      ref={videoRef}
      className={styles.heroFilm}
      src="/assets/voyager-briefing/console-reel.mp4"
      poster={`${assets}/console-film-poster.jpg`}
      width={960}
      height={540}
      muted
      loop
      playsInline
      preload="none"
      aria-label="The Console from different angles, followed by demonstrations of the two dials and the top button"
    />
  )
}

// Cue points are measured from the landing page clips, in seconds.
const bands = [
  { label: 'Desk', start: 0, image: 'band.jpg', description: 'A desk seen from above' },
  { label: 'Room', start: 6.06, image: 'band-room.jpg', description: 'The room and a person seated at a desk' },
  { label: 'Side table', start: 11.98, image: 'band-side-table.jpg', description: 'A round table beside the window' },
] as const

const demos = {
  band: 'Right dial switching between three views of one room',
  energy: 'A hand holds the top button. In this example, dust sweeps across the world on the Console screen.',
}

type DemoKind = keyof typeof demos

export function ConsoleDemo({ kind }: { kind: DemoKind }) {
  const motion = useContext(DemoMotion)
  const stageRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [stage, setStage] = useState(0)
  const [selectedBand, setSelectedBand] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const video = videoRef.current
    const stageNode = stageRef.current
    if (!video || !stageNode) return

    let visible = false
    let frame: number | undefined
    let lastStage = -1

    function sync(time: number) {
      const nextStage = time >= bands[2].start ? 2 : time >= bands[1].start ? 1 : 0
      if (nextStage !== lastStage) {
        lastStage = nextStage
        setStage(nextStage)
      }
    }

    function followFrame() {
      if (!video?.requestVideoFrameCallback || frame !== undefined || video.paused) return
      frame = video.requestVideoFrameCallback((_, metadata) => {
        frame = undefined
        sync(metadata.mediaTime)
        followFrame()
      })
    }

    function stopFrames() {
      if (frame === undefined) return
      video?.cancelVideoFrameCallback(frame)
      frame = undefined
    }

    function syncOnTimeUpdate() {
      if (video && !video.requestVideoFrameCallback) sync(video.currentTime)
    }

    function updatePlayback() {
      if (!video) return
      if (motion && !failed && selectedBand === null && visible && !document.hidden) {
        void video.play().catch(() => { /* Keep the poster available when playback is blocked. */ })
      } else {
        video.pause()
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.2
      updatePlayback()
    }, { threshold: [0, 0.2] })

    observer.observe(stageNode)
    if (kind === 'band') {
      video.addEventListener('playing', followFrame)
      video.addEventListener('pause', stopFrames)
      video.addEventListener('timeupdate', syncOnTimeUpdate)
    }
    document.addEventListener('visibilitychange', updatePlayback)

    return () => {
      observer.disconnect()
      stopFrames()
      video.removeEventListener('playing', followFrame)
      video.removeEventListener('pause', stopFrames)
      video.removeEventListener('timeupdate', syncOnTimeUpdate)
      document.removeEventListener('visibilitychange', updatePlayback)
      video.pause()
    }
  }, [failed, kind, motion, selectedBand])

  const activeBand = selectedBand ?? stage
  const showBandStill = kind === 'band' && selectedBand !== null

  return (
    <figure className={styles.demo}>
      <div
        ref={stageRef}
        className={`${styles.stage} ${kind === 'band' ? styles.bandStage : ''}`}
        data-motion={motion}
      >
        {kind === 'band' && (
          <div className={styles.bandRail} aria-label="Camera viewpoints" role="group" style={{ '--band-index': activeBand } as CSSProperties}>
            <span className={styles.bandTrack} aria-hidden="true" />
            {bands.map((band, index) => (
              <button
                key={band.label}
                type="button"
                className={styles.bandChoice}
                data-current={index === activeBand}
                aria-pressed={index === selectedBand}
                onClick={() => setSelectedBand(index)}
              >
                {band.label}
              </button>
            ))}
          </div>
        )}
        <div className={styles.demoMedia}>
          <video
            ref={videoRef}
            className={showBandStill ? styles.hiddenVideo : undefined}
            src={`${assets}/${kind}.mp4`}
            poster={`${assets}/${kind}.jpg`}
            width={960}
            height={600}
            muted
            loop
            playsInline
            preload="none"
            aria-label={demos[kind]}
            aria-hidden={showBandStill || undefined}
            onError={() => setFailed(true)}
          />
          {showBandStill && (
            <SmartImage
              src={`${assets}/${bands[activeBand].image}`}
              alt={bands[activeBand].description}
              width={960}
              height={600}
              sizes="(min-width: 1100px) 580px, calc(100vw - 100px)"
            />
          )}
        </div>
      </div>
      {failed && <p className={styles.demoCaption} role="status">The video is unavailable.</p>}
    </figure>
  )
}

const introAssets = '/assets/console-intro'
const signals = [
  null, 'library', null,
  null, 'meadow', null,
  null, 'night', null,
] as const

export function FrequencyDemo() {
  const motion = useContext(DemoMotion)
  const sceneRef = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  useVisibleDemo(sceneRef, motion, setVisible)

  return (
    <figure className={styles.demo}>
      <div ref={sceneRef} className={styles.frequencyScene} data-scanning={motion && visible}>
        <Image
          src={`${introAssets}/scene.webp`}
          alt="A Console on a workbench with unknown signals and glimpses of possible worlds."
          fill
          sizes="(min-width: 1100px) 680px, calc(100vw - 32px)"
          className={styles.frequencyBackdrop}
        />
        <div className={styles.frequencySignals} aria-hidden="true">
          <span className={styles.frequencyArc} />
          {signals.map((image, index) => (
            <span
              key={index}
              className={styles.frequencyOrb}
              data-known={Boolean(image)}
              style={{ '--signal-phase': (index + 0.5) / signals.length } as CSSProperties}
            >
              {image ? <Image src={`${assets}/signal-${image}.webp`} alt="" fill unoptimized loading="eager" /> : '?'}
            </span>
          ))}
        </div>
      </div>
    </figure>
  )
}

const antennaViews = [
  { id: 'mounted', alt: 'The warm gray X / HELIX Antenna mounted on the Multiverse Console' },
  { id: 'standalone', alt: 'The X / HELIX Antenna on its own, showing its recessed spiral' },
] as const

export function AntennaDemo() {
  const motion = useContext(DemoMotion)
  const stageRef = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [active, setActive] = useState(0)
  useVisibleDemo(stageRef, motion, setVisible)

  useEffect(() => {
    if (!motion || !visible) return
    const interval = window.setInterval(() => setActive(index => (index + 1) % antennaViews.length), 5200)
    return () => window.clearInterval(interval)
  }, [motion, visible])

  const shown = motion ? active : 0

  return (
    <figure className={styles.demo}>
      <div ref={stageRef} className={styles.antennaImages}>
        {antennaViews.map((view, index) => (
          <Image
            key={view.id}
            src={`${assets}/antenna-helix-${view.id}.jpg`}
            alt={view.alt}
            aria-hidden={shown !== index}
            data-current={shown === index}
            data-view={view.id}
            fill
            sizes="(min-width: 1100px) 690px, calc(100vw - 32px)"
          />
        ))}
      </div>
    </figure>
  )
}
