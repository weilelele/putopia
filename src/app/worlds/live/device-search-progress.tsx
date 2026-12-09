'use client'

import Image from 'next/image'
import { useState } from 'react'
import { ArchiveSheet } from '@/components/archive-sheet'
import { formatSearchElapsed } from '@/lib/dreamcatcher-search-progress'
import styles from './worlds-room.module.css'

export function DeviceSearchProgress({ startedAt, now, previews, worldTitle }: {
  startedAt: string
  now: number
  previews?: string[]
  worldTitle: string
}) {
  const [selected, setSelected] = useState<number | null>(null)
  const seconds = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000))
  const preview = selected === null ? undefined : previews?.[selected]

  return <div className={styles.searchProgress}>
    <div className={styles.searchElapsed}>
      <span>Search elapsed</span>
      <time dateTime={`PT${seconds}S`} role="timer">{formatSearchElapsed(seconds)}</time>
    </div>
    {!!previews?.length && <div className={styles.searchPreviews} aria-label="Recovered signal stills">
      {previews.map((url, index) => <button key={url} type="button" aria-haspopup="dialog"
        aria-label={`Open signal still ${index + 1}`} onClick={() => setSelected(index)}>
        <Image src={url} width={48} height={36} alt="" unoptimized />
      </button>)}
    </div>}
    {preview && <ArchiveSheet open onClose={() => setSelected(null)} title={`Signal still · ${worldTitle}`}>
      <Image key={preview} className={styles.searchStill} src={preview} width={48} height={36}
        alt={`Recovered signal still ${(selected ?? 0) + 1}`} unoptimized />
    </ArchiveSheet>}
  </div>
}
