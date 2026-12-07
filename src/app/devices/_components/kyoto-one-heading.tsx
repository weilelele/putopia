'use client'

import { CircleAlert } from 'lucide-react'
import { useState } from 'react'
import { ArchiveSheet } from '@/components/archive-sheet'
import styles from '../device-landing.module.css'

export function KyotoOneHeading() {
  const [storyOpen, setStoryOpen] = useState(false)

  return (
    <>
      <h2 id="opening-batch-title" className={styles.openingBatchTitle} aria-labelledby="opening-batch-label opening-batch-name">
        <span id="opening-batch-label">The Opening Batch:</span>{' '}
        <span className={styles.openingBatchName}>
          <span id="opening-batch-name">Kyoto One</span>
          <button
            type="button"
            className={styles.batchStoryButton}
            aria-label="Read the Kyoto One story"
            aria-haspopup="dialog"
            onClick={() => setStoryOpen(true)}
          >
            <CircleAlert size={18} aria-hidden="true" />
          </button>
        </span>
      </h2>
      {storyOpen && (
        <ArchiveSheet open title="The story of Kyoto One" onClose={() => setStoryOpen(false)}>
          <p>Twenty years ago, Ryo Tanaka found these Consoles in a warehouse in Kyoto. He kept them in his family’s warehouse until he recently agreed to contribute them to the Collective.</p>
          <p>The Consoles are nearly mint, with almost no signs of use.</p>
        </ArchiveSheet>
      )}
    </>
  )
}
