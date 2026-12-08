'use client'
import Image from 'next/image'
import { useRef } from 'react'
import { paintSignalStill } from '@/lib/signal-still-canvas'
import styles from './explore-signal-still.module.css'

export function ExploreSignalStill({ src, sizes }: { src: string; sizes: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  return <span className={styles.frame}>
    <Image alt="" unoptimized fill sizes={sizes} src={src} className={styles.source}
      onLoad={event => { if (canvas.current) paintSignalStill(canvas.current, event.currentTarget, 'medium') }} />
    <canvas ref={canvas} className={styles.still} aria-hidden="true" />
  </span>
}
