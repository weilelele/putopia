'use client'
import { useState } from 'react'
import { Download, Share2 } from 'lucide-react'
import posthog from 'posthog-js'
import { ArchiveButton } from '@/components/archive-button'
import { exploreShareImagePath, exploreVotePath } from '@/lib/explore-share-card'
import styles from './signal-vote-sheet.module.css'

/** Share a published Explore round: the link unfurls as its card; the image suits Instagram posts. */
export function ExploreShareActions({ taskId, title, round }: { taskId: string; title: string; round: number }) {
  const [status, setStatus] = useState('')
  const share = async () => {
    const url = `${window.location.origin}${exploreVotePath(taskId)}&utm_source=share&utm_medium=social&utm_campaign=explore_vote`
    const text = `Round ${round} of “${title}”. Which signal is real?`
    setStatus('')
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url })
        posthog.capture('explore_vote_shared', { task_id: taskId, round, method: 'native' })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setStatus('Link copied')
      posthog.capture('explore_vote_shared', { task_id: taskId, round, method: 'copy' })
    } catch {
      setStatus(url)
    }
  }
  return <div className={styles.share}>
    <ArchiveButton variant="ghost" size="compact" onClick={share}><Share2 aria-hidden size={14} /> Share</ArchiveButton>
    <a className="archive-button archive-button--ghost archive-button--compact" download
      href={`${exploreShareImagePath(taskId, 'post')}&download=1`}
      onClick={() => posthog.capture('explore_vote_card_saved', { task_id: taskId, round })}>
      <Download aria-hidden size={14} /> Save image
    </a>
    {status && <p className={styles.shareStatus} role="status">{status}</p>}
  </div>
}
