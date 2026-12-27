import Image from 'next/image'
import Link from 'next/link'
import type { Metadata } from 'next'
import { CommentThread } from '@/components/comment-thread'
import { ANTENNA } from '@/lib/antenna-copy'
import { antennaGuide, antennaPath } from '@/lib/antenna-guide'
import { AntennaIntro } from './antenna-intro'
import styles from './guide.module.css'

export const metadata: Metadata = {
  title: 'Antenna Archive | Multiverse Collective',
  description: ANTENNA.requirement,
  robots: { index: false, follow: false },
}

export default async function AntennaPage({
  searchParams,
}: {
  searchParams: Promise<{ v?: string | string[]; source?: string; launch?: string }>
}) {
  const { v, source, launch } = await searchParams
  const inApp = source === 'ios_app'
  const guide = antennaGuide(v)
  const file = guide.id === 'common' ? 'ANT' : 'ANT–' + guide.id

  return (
    <main className={styles.page} data-route-scroll>
      {!(inApp && launch === 'cold') && <AntennaIntro key={guide.id} />}
      <article className={styles.guide}>
        <header className={styles.masthead}>
          <Image className={styles.brand} src="/assets/vi-wordmark.png" alt="Multiverse Collective" width={108} height={30} />
          <span>Internal archive</span>
        </header>
        <div className={styles.record}>
          <div>
            <div className={styles.file}>File / {file}</div>
            <h1 id="file-title">{guide.title}</h1>
          </div>
          <div className={styles.world}>
            {guide.worldScreenshot ? (
              <Image src={guide.worldScreenshot.src} alt={guide.worldScreenshot.alt} fill sizes="112px" loading="eager" />
            ) : (
              <span role="img" aria-label="World image not yet available">?</span>
            )}
          </div>
        </div>
        <table className={styles.fields} aria-labelledby="file-title">
          <tbody>
            <tr><th scope="row">Category</th><td>{guide.category}</td></tr>
            <tr><th scope="row">Discovery site</th><td>{guide.discovery ?? 'Not yet disclosed'}</td></tr>
            <tr><th scope="row">Possible source</th><td>{guide.source}</td></tr>
            <tr><th scope="row">Field note</th><td className={styles.signal}>{guide.signal}</td></tr>
            <tr><th scope="row">Requires</th><td>Multiverse Console<br />Mount on top to receive signals.</td></tr>
          </tbody>
        </table>
        <div className={styles.records}>
          <CommentThread key={guide.id} subjectType="antenna" subjectId={guide.id}
            subjectTitle={guide.title} loginRedirect={inApp ? '/a?source=ios_app' : antennaPath(guide.id)} allowImages />
        </div>
        {inApp && <Link className={styles.back} href="/console">Back to Dashboard</Link>}
      </article>
    </main>
  )
}
