'use client'
import { useRef } from 'react'
import { paintSignalStill } from '@/lib/signal-still-canvas'
import SmartImage from './smart-image'
import styles from './explore-signal-still.module.css'

export function ExploreSignalStill({ src, sizes, aspectRatio = 1, alt }: { src: string; sizes: string; aspectRatio?: number; alt?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  return <span key={src} className={styles.frame} role={alt ? 'img' : undefined} aria-label={alt}>
    <SmartImage alt="" sizes={sizes} quality={60} src={src} className={styles.source}
      onLoad={event => { if (canvas.current) paintSignalStill(canvas.current, event.currentTarget, 'medium', aspectRatio) }} />
    <canvas ref={canvas} className={styles.still} aria-hidden="true" />
  </span>
}
