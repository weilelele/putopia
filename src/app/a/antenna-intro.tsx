'use client'

import Image from 'next/image'
import { useCallback, useEffect, useState } from 'react'
import { FlipWordmark } from '@/components/flip-wordmark'
import styles from './guide.module.css'

export function AntennaIntro() {
  const [phase, setPhase] = useState<'playing' | 'complete' | 'done'>('playing')
  const finish = useCallback(() => setPhase('complete'), [])

  useEffect(() => {
    if (phase === 'done') return
    // Even if a glyph or the manifest stalls, the guide remains reachable.
    const timer = setTimeout(() => setPhase('done'), phase === 'complete' ? 750 : 6000)
    return () => clearTimeout(timer)
  }, [phase])

  if (phase === 'done') return null
  return (
    <div
      className={`startup-screen ${styles.intro}`}
      data-playback={phase}
      onClick={() => setPhase('done')}
      role="button"
      tabIndex={0}
      aria-label="Skip introduction"
      onKeyDown={event => {
        if (['Enter', ' ', 'Escape'].includes(event.key)) {
          event.preventDefault()
          setPhase('done')
        }
      }}
    >
      <div className="startup-wordmark">
        <FlipWordmark maxWidth={520} fill={0.82} playbackRate={2} replayable={false} onPlaybackComplete={finish} />
      </div>
      <Image className="startup-symbol" src="/assets/vi-icon.png" alt="" width={881} height={492} sizes="140px" preload />
    </div>
  )
}
