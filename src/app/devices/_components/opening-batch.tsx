import Image from 'next/image'
import { KyotoOneHeading } from './kyoto-one-heading'
import styles from '../device-landing.module.css'

// The three entries from Kyoto One's published Material Records, in display order.
const materialRecords = [
  {
    title: 'Warehouse observation',
    src: '/assets/kyoto-one-20260910/01-warehouse-hero.png',
    description: 'Kyoto One on a wooden workbench at night, with an illuminated starry landscape on the central display',
  },
  {
    title: 'Late in Kyoto',
    src: '/assets/q1-20260910/01-robot-library.png',
    description: 'Kyoto One on the warehouse workbench, viewed from the left',
  },
  {
    title: 'A closer look',
    src: 'https://oxwfnmcwovxnrvagxzdz.supabase.co/storage/v1/object/public/devices/kyoto-one/20260918/night-collage-robot-v2.png',
    description: 'Kyoto One at night, with front, rear and detail views',
  },
] as const

export function OpeningBatch() {
  return (
    <section id="opening-batch" className={styles.openingBatch} aria-labelledby="opening-batch-label opening-batch-name">
      <KyotoOneHeading />
      <h3 className={styles.materialHeading}>Material Records</h3>
      <div className={styles.materialRecords}>
        {materialRecords.map(record => (
          <figure key={record.src} className={styles.materialRecord}>
            <div className={styles.materialPhoto}>
              <Image
                src={record.src}
                alt=""
                fill
                sizes="(min-width: 1100px) 350px, (min-width: 768px) calc(100vw - 295px), calc(100vw - 32px)"
              />
            </div>
            <figcaption className={styles.materialCaption}>
              <strong>{record.title}</strong>
              <p>{record.description}</p>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  )
}
