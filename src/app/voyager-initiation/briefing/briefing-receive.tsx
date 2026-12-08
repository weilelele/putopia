'use client'

import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import { FlipWordmark } from '@/components/flip-wordmark'
import { ArchiveButton } from '@/components/archive-button'
import NextImage from 'next/image'
import { ONBOARDING_REEL } from '@/lib/onboarding-video'
import { BRIEFING_RECEIVE, briefingReceiveOutcome, type BriefingReceiveOutcome } from '@/lib/initiation-briefing'
import { attachVideo, useScene } from './briefing-kit'
import { clipReady, prefetchClip } from './briefing-media'
import { OPENING_FILM } from './briefing-pages'
import s from './briefing.module.css'

export type BriefingReceived = { outcome: BriefingReceiveOutcome; wait_ms: number; cached: boolean }
export const RECEIVE_LEAVE_MS = 360

type Issue = 'blocked' | 'failed' | 'slow' | null

/** Keep the wordmark over the SAME video element until it has actually presented a playing frame. */
export function ReceivingScreen({ leaving, videoRef, onPlayable, onReceived }: {
  leaving: boolean
  videoRef: RefObject<HTMLVideoElement | null>
  onPlayable: (ready: boolean) => void
  onReceived: (received: BriefingReceived) => void
}) {
  const [ready, setReady] = useState(false)
  const [issue, setIssue] = useState<Issue>(null)
  const [played, setPlayed] = useState(false)
  const details = useRef<BriefingReceived | null>(null)
  const retry = useRef<() => void>(() => {})
  const markPlayed = useCallback(() => setPlayed(true), [])
  const deliver = useEffectEvent(() => { if (details.current) onReceived(details.current) })
  const playable = useEffectEvent((value: boolean) => onPlayable(value))
  useEffect(() => { playable(ready); if (played && ready) deliver() }, [played, ready])

  useScene(true, (scene, reduced) => {
    const video = videoRef.current!
    const started = performance.now(), cached = clipReady(OPENING_FILM)
    let attemptedAt = started
    let playing = false, presented = false, frame: number | undefined, attempt = 0
    let lastReady = false
    const publish = () => {
      if (!scene.alive()) return
      const outcome = briefingReceiveOutcome({
        elapsedMs: performance.now() - started, ready: reduced || clipReady(OPENING_FILM) || video.readyState >= 3,
        playing, presented,
      })
      const nextReady = outcome === 'ready'
      if (nextReady === lastReady) return
      lastReady = nextReady
      details.current = nextReady ? { outcome: 'ready', wait_ms: Math.round(performance.now() - started), cached } : null
      setReady(nextReady)
      if (nextReady) setIssue(null)
    }
    // A play() call or a downloaded Blob alone does not establish that the browser can display moving video.
    const checkFrame = () => {
      if (!scene.alive()) return
      if (playing && !video.paused && !video.seeking && video.readyState >= 3 && video.currentTime > 0) {
        presented = true
        publish()
      }
    }
    const watchFrame = () => {
      if (!video.requestVideoFrameCallback || frame !== undefined) return
      frame = video.requestVideoFrameCallback(() => {
        frame = undefined
        if (!scene.alive()) return
        checkFrame()
        if (!presented && playing) watchFrame()
      })
    }
    const play = () => {
      const id = ++attempt
      attemptedAt = performance.now()
      setIssue(null)
      video.muted = video.defaultMuted = true
      video.playsInline = true
      // Called synchronously by the retry button too, preserving WeChat's user activation.
      void video.play().catch(error => {
        if (!scene.alive() || id !== attempt || error?.name === 'AbortError') return
        playing = presented = false
        publish()
        setIssue(error?.name === 'NotAllowedError' ? 'blocked' : 'failed')
      })
    }
    scene.listen(video, 'playing', () => { playing = true; watchFrame(); checkFrame() })
    scene.listen(video, 'timeupdate', checkFrame)
    const waiting = () => { playing = presented = false; publish() }
    scene.listen(video, 'waiting', waiting)
    scene.listen(video, 'pause', waiting)
    scene.listen(video, 'error', () => { waiting(); setIssue('failed') })
    scene.listen(document, 'WeixinJSBridgeReady', () => { if (video.getAttribute('src')) play() })
    scene.listen(document, 'visibilitychange', () => { if (!document.hidden && video.getAttribute('src')) play() })
    // Keep recovery available if a retry also remains pending instead of resolving or rejecting.
    scene.every(() => {
      if (!lastReady && performance.now() - attemptedAt >= BRIEFING_RECEIVE.hardMs) setIssue(current => current ?? 'slow')
    }, 500)

    if (reduced) {
      const poster = new Image()
      const showPoster = () => { if (scene.alive()) { playing = presented = true; video.dataset.show = ''; publish() } }
      poster.onload = showPoster
      poster.onerror = () => { if (scene.alive()) setIssue('failed') }
      retry.current = () => { attemptedAt = performance.now(); setIssue(null); poster.src = video.poster }
      poster.src = video.poster
      return () => { poster.onload = poster.onerror = null; retry.current = () => {} }
    }

    // Remain visible underneath the opaque receiving screen: hidden video elements may be suspended on iOS.
    video.dataset.show = ''
    retry.current = () => {
      // A direct URL also recovers from a failed fetch or a WebView unable to play Blob URLs.
      if (!video.getAttribute('src') || video.error) { video.src = OPENING_FILM; video.load() }
      play()
    }
    // Effect replay or a retained cached element can already be playing before these listeners were attached.
    if (video.getAttribute('src')) {
      playing = !video.paused
      watchFrame()
      checkFrame()
      if (video.paused) play()
    }
    void prefetchClip(OPENING_FILM).then(downloaded => {
      if (!scene.alive() || video.getAttribute('src')) return
      if (!downloaded) { setIssue('failed'); return }
      attachVideo(video)
      play()
    })
    return () => {
      if (frame !== undefined) video.cancelVideoFrameCallback(frame)
      // Do not pause, detach or replace the prepared element when the receiving screen fades away.
      retry.current = () => {}
    }
  })

  return <section className={s.receive} data-leaving={leaving || undefined} aria-label="Receiving the briefing" aria-busy={!ready && !issue}>
    <FlipWordmark maxWidth={420} fill={0.88} playbackRate={2} replayable={false} hold={!ready} onPlaybackComplete={markPlayed} />
    {issue && <div className={s.receiveActions}>
      <NextImage src={ONBOARDING_REEL.poster} alt="Multiverse Console on a workbench, its circular screen showing a forest world"
        width={900} height={675} className={s.receivePoster} unoptimized loading="eager" />
      <p role="status">{issue === 'blocked' ? 'Tap to play the briefing video.' : issue === 'slow' ? 'The video is still loading.' : 'The video could not start. Please try again.'}</p>
      <ArchiveButton onClick={() => retry.current()}>{issue === 'blocked' ? 'PLAY VIDEO' : 'RETRY VIDEO'}</ArchiveButton>
    </div>}
  </section>
}
