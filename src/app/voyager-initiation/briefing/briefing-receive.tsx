'use client'

import { useCallback, useEffect, useEffectEvent, useState, type RefObject } from 'react'
import { FlipWordmark } from '@/components/flip-wordmark'
import { ONBOARDING_REEL } from '@/lib/onboarding-video'
import { briefingReceiveOutcome, type BriefingReceiveOutcome } from '@/lib/initiation-briefing'
import { attachVideo, useScene } from './briefing-kit'
import { clipReady, prefetchClip } from './briefing-media'
import s from './briefing.module.css'

export type BriefingReceived = { outcome: BriefingReceiveOutcome; mode: 'video' | 'poster'; wait_ms: number; cached: boolean }
export const RECEIVE_LEAVE_MS = 360

/** Only the wordmark appears here. A timeout hands page 1 its own in-place still image. */
export function ReceivingScreen({ leaving, videoRef, onAvailable, onReceived }: {
  leaving: boolean
  videoRef: RefObject<HTMLVideoElement | null>
  onAvailable: (ready: boolean) => void
  onReceived: (received: BriefingReceived) => void
}) {
  const [received, setReceived] = useState<BriefingReceived | null>(null)
  const [played, setPlayed] = useState(false)
  const markPlayed = useCallback(() => setPlayed(true), [])
  const deliver = useEffectEvent((details: BriefingReceived) => onReceived(details))
  const available = useEffectEvent((value: boolean) => onAvailable(value))
  useEffect(() => { available(received !== null); if (played && received) deliver(received) }, [played, received])

  useScene(true, (scene, reduced) => {
    const video = videoRef.current!
    const started = performance.now(), cached = clipReady(ONBOARDING_REEL.src)
    let playing = false, presented = false, posterReady = false, timedOut = false
    let frame: number | undefined
    let previous: BriefingReceiveOutcome | null = null
    const publish = () => {
      if (!scene.alive()) return
      const outcome = briefingReceiveOutcome({
        elapsedMs: performance.now() - started,
        ready: reduced ? posterReady : clipReady(ONBOARDING_REEL.src) || video.readyState >= 3,
        playing: reduced ? posterReady : playing,
        presented: reduced ? posterReady : presented,
        timedOut,
      })
      if (outcome === previous) return
      previous = outcome
      if (outcome === 'timeout') timedOut = true
      setReceived(outcome ? {
        outcome, mode: reduced || timedOut ? 'poster' : 'video', wait_ms: Math.round(performance.now() - started), cached,
      } : null)
      // A late download or autoplay recovery must not replace the chosen still with a flashing video.
      if (timedOut) video.pause()
    }
    const checkFrame = () => {
      if (!scene.alive() || timedOut) return
      if (playing && !video.paused && !video.seeking && video.readyState >= 3 && video.currentTime > 0) {
        presented = true
        publish()
      }
    }
    const watchFrame = () => {
      if (!video.requestVideoFrameCallback || frame !== undefined || timedOut) return
      frame = video.requestVideoFrameCallback(() => {
        frame = undefined
        if (!scene.alive()) return
        checkFrame()
        if (!presented && playing && !timedOut) watchFrame()
      })
    }
    const waiting = () => { playing = presented = false; publish() }
    const play = () => {
      if (timedOut || !scene.alive()) return
      video.muted = video.defaultMuted = true
      video.playsInline = true
      void video.play().catch(() => { if (scene.alive()) waiting() })
    }
    scene.listen(video, 'playing', () => { playing = true; watchFrame(); checkFrame() })
    scene.listen(video, 'timeupdate', checkFrame)
    scene.listen(video, 'waiting', waiting)
    scene.listen(video, 'pause', waiting)
    scene.listen(video, 'error', waiting)
    scene.listen(document, 'WeixinJSBridgeReady', () => { if (video.getAttribute('src')) play() })
    scene.listen(document, 'visibilitychange', () => { if (!document.hidden && video.getAttribute('src')) play() })
    scene.every(publish, 100)

    // Fetch the still independently while the wordmark runs; never insert it into this loading screen.
    const poster = new Image()
    poster.onload = () => { posterReady = true; if (reduced) publish() }
    poster.src = ONBOARDING_REEL.poster
    if (!reduced) {
      // Keep the real element visible beneath the opaque wordmark screen for iOS playback preparation.
      video.dataset.show = ''
      if (video.getAttribute('src')) {
        playing = !video.paused
        watchFrame()
        checkFrame()
        if (video.paused) play()
      }
      void prefetchClip(ONBOARDING_REEL.src).then(downloaded => {
        if (!scene.alive() || timedOut || video.getAttribute('src') || !downloaded) return
        attachVideo(video)
        play()
      })
    }
    return () => {
      poster.onload = null
      if (frame !== undefined) video.cancelVideoFrameCallback(frame)
      // The same prepared video carries on after handover; page 1 owns its later cleanup.
    }
  })

  return <section className={s.receive} data-leaving={leaving || undefined} aria-label="Receiving the briefing" aria-busy={!received}>
    <FlipWordmark maxWidth={420} fill={0.88} playbackRate={2} replayable={false} hold={!received} onPlaybackComplete={markPlayed} />
  </section>
}
