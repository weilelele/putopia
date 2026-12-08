import { ExploreSignalStill } from './explore-signal-still'
import styles from './explore-signal-mosaic.module.css'

export function ExploreSignalMosaic({ images, sizes, className }: { images: string[]; sizes: string; className?: string }) {
  const stills = images.slice(0, 4)
  return <span className={`${styles.grid}${className ? ` ${className}` : ''}`} data-count={stills.length} aria-hidden="true">
    {stills.map((src, index) => <span className={styles.tile} key={`${src}-${index}`}>
      <ExploreSignalStill src={src} sizes={sizes} />
    </span>)}
  </span>
}
