import Image from 'next/image'
import type { Metadata } from 'next'
import { ANTENNA } from '@/lib/antenna-copy'
import { antennaGuide } from '@/lib/antenna-guide'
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
      <article className={styles.guide}>
        <Image className={styles.brand} src="/assets/vi-wordmark.png" alt="Multiverse Collective" width={108} height={30} />
        <h1>{guide.title}<span>for Multiverse Console</span></h1>
        <figure>
          <Image src={guide.image} alt={guide.imageAlt} width={900} height={600} unoptimized preload />
          <figcaption>Mounting example</figcaption>
        </figure>
        <p>Your Antenna only works when fitted to the top of a Multiverse Console.</p>
        <p>{guide.description}</p>
        <p className={styles.note}>{guide.note}</p>
      </article>
    </main>
  )
}
