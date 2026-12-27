import Image from 'next/image'
import type { Metadata } from 'next'
import { ANTENNA } from '@/lib/antenna-copy'
import { antennaGuide } from '@/lib/antenna-guide'
import { AntennaIntro } from './antenna-intro'
import styles from './guide.module.css'

export const metadata: Metadata = {
  title: ANTENNA.firstMention,
  description: ANTENNA.requirement,
  robots: { index: false, follow: false },
}

export default async function AntennaPage({
  searchParams,
}: {
  searchParams: Promise<{ v?: string | string[] }>
}) {
  const guide = antennaGuide((await searchParams).v)
  return (
    <main className={styles.page} data-route-scroll>
      <AntennaIntro key={guide.title} />
      <article className={styles.guide}>
        <Image className={styles.brand} src="/assets/vi-wordmark.png" alt="Multiverse Collective" width={108} height={30} />
        <h1>{guide.title}<span>for Multiverse Console</span></h1>
        <dl className={styles.location}>
          <dt>Discovery site</dt>
          <dd>{guide.discovery ?? 'Not yet disclosed'}</dd>
        </dl>
        <p className={styles.signal}>{guide.signal}</p>
        <p>This Antenna only works when fitted to the top of a Multiverse Console.</p>
        <section className={styles.records} aria-labelledby="observations">
          <h2 id="observations">Voyager observations</h2>
          {guide.observations.length === 0
            ? <p>No observations yet. Photos from Voyagers will appear here.</p>
            : guide.observations.map(entry => (
              <figure key={entry.photo}>
                <Image src={entry.photo} width={960} height={640} alt={entry.alt} />
                <figcaption>{entry.voyager}</figcaption>
              </figure>
            ))}
        </section>
      </article>
    </main>
  )
}
