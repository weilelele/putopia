'use client'
import { useRef } from 'react'
import { paintSignalStill, type SignalStillTreatment } from '@/lib/signal-still-canvas'
import SmartImage from './smart-image'
import styles from './explore-signal-still.module.css'

export function ExploreSignalStill({ src, sizes, alt, treatment = 'thumbnail' }: { src: string; sizes: string; alt?: string; treatment?: SignalStillTreatment }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  return <span key={`${src}:${treatment}`} className={styles.frame} role={alt ? 'img' : undefined} aria-label={alt}>
    <span className={styles.aperture}><SmartImage alt="" sizes={sizes} quality={60} src={src} className={styles.source}
      onLoad={event => { if (canvas.current) paintSignalStill(canvas.current, event.currentTarget, treatment, 1) }} />
    <canvas ref={canvas} className={styles.still} aria-hidden="true" /></span>
  </span>
}
