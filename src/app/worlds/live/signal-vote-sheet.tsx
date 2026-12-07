'use client'
import Image from 'next/image'
import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { ArchiveSheet } from '@/components/archive-sheet'
import { ArchiveButton } from '@/components/archive-button'
import { ArchiveLinkButton } from '@/components/archive-link-button'
import { SIGNAL_DESCRIPTION_QUESTION } from '@/components/signal-description'
import type { PublicInvestigation } from '@/lib/actions/signal-tasks'
import { formatTimeLeft } from '@/lib/signal-vote'
import styles from './signal-vote-sheet.module.css'

type Day = PublicInvestigation['days'][number]

export function SignalVoteSheet({
  investigation, day, canUseArray, pendingChoice, onChoose, onRound, onConfirm, onClose, busy, error, unknown,
}: {
  investigation: PublicInvestigation
  day: Day | undefined
  canUseArray: boolean
  pendingChoice: string
  onChoose: (assetId: string) => void
  onRound: (taskId: string) => void
  onConfirm: () => void
  onClose: () => void
  busy: boolean
  error: string
  unknown: boolean
}) {
  const [now, setNow] = useState(0)
  useEffect(() => {
    const update = () => setNow(Date.now())
    const timer = window.setInterval(update, 15_000)
    const kickoff = window.setTimeout(update, 0)
    return () => { window.clearInterval(timer); window.clearTimeout(kickoff) }
  }, [])

  if (!day) return <ArchiveSheet open onClose={onClose} title="Explore vote"><p>This round is waiting for signals.</p></ArchiveSheet>
  const task = day.task
  const options = task.assets.filter(asset => asset.asset_role === 'option')
  const round = task.roundNumber ?? day.dayIndex + 1
  const selected = options.find(asset => asset.id === (pendingChoice || task.mySelection))
  const preview = selected ?? options[0]
  const timeLeft = now && !task.initiatorOnly && !task.closed ? formatTimeLeft(task.closeAt, now) : null
  const editable = canUseArray && task.canRespond && !task.mySelection && !task.closed
  const publicOpen = !task.closed && !task.initiatorOnly
  const rounds = investigation.exploreRules === 2 ? [1, 2, 3] : [...new Set(investigation.days.map(item => item.task.roundNumber ?? item.dayIndex + 1))].slice(-3)
  const footer = error || unknown || editable || (!canUseArray && publicOpen) ? <div className={styles.actions}>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {unknown ? <ArchiveButton variant="primary" fullWidth onClick={() => window.location.reload()}>Reload and check vote</ArchiveButton>
      : editable ? <ArchiveButton variant="primary" fullWidth loading={busy} disabled={!pendingChoice} onClick={onConfirm}>Confirm vote</ArchiveButton>
      : !canUseArray && publicOpen ? <ArchiveLinkButton href={`/login?redirect=${encodeURIComponent(`/worlds?vote=${task.id}`)}`} variant="primary" fullWidth>Log in to vote</ArchiveLinkButton> : null}
  </div> : undefined

  return <ArchiveSheet open onClose={onClose} title={investigation.title} dirty={editable && !!pendingChoice && !unknown} busy={busy} footer={footer}>
    <div className={styles.rounds} aria-label="Explore rounds">
      {rounds.map(number => {
        const item = investigation.days.find(value => (value.task.roundNumber ?? value.dayIndex + 1) === number)
        return <ArchiveButton key={number} variant="ghost" aria-current={number === round ? 'step' : undefined}
          disabled={!item || busy} onClick={() => item && onRound(item.task.id)}>Round {number}</ArchiveButton>
      })}
    </div>
    <p className={styles.meta}>{task.initiatorOnly ? 'Paused · waiting for the author’s vote' : task.mySelection ? 'Vote recorded' : task.closed ? 'Voting closed' : timeLeft ? `Voting open · ${timeLeft}` : 'Voting open'}</p>
    <div className={styles.preview} aria-label={`Signal ${preview ? options.indexOf(preview) + 1 : ''} preview`}>
      {preview?.media === 'video' && preview.processed_url
        ? <video key={preview.id} autoPlay loop muted playsInline poster={preview.display_url ?? undefined} preload="metadata" src={preview.processed_url} />
        : preview && (preview.display_url || preview.processed_url) && <Image alt="" fill unoptimized sizes="(max-width: 480px) 250px, 280px" src={(preview.display_url || preview.processed_url)!} />}
    </div>
    <p className={styles.question}>{SIGNAL_DESCRIPTION_QUESTION}</p>
    <div className={styles.grid} aria-label="Signal options">
      {options.map((asset, index) => <button key={asset.id} type="button" className={styles.tile} aria-label={`Preview signal ${index + 1}`}
        aria-pressed={preview?.id === asset.id} disabled={busy} onClick={() => onChoose(asset.id)}>
        {asset.display_url ? <Image alt="" fill unoptimized sizes="100px" src={asset.display_url} />
          : asset.processed_url && asset.media === 'image' ? <Image alt="" fill unoptimized sizes="100px" src={asset.processed_url} />
          : asset.processed_url && asset.media === 'video' ? <video muted playsInline preload="metadata" src={asset.processed_url} /> : null}
        <span className={styles.tileLabel}>{index + 1}</span>
        {task.mySelection === asset.id && <span className={styles.check}><Check aria-label="Your vote" size={16} /></span>}
      </button>)}
    </div>
    {investigation.description && <details className={styles.description}><summary>Original report</summary><p>{investigation.description}</p></details>}
  </ArchiveSheet>
}
