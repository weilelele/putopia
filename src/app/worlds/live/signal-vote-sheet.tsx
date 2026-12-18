'use client'
import { ExploreSignalVideo } from '@/components/explore-signal-video'
import { signalPlaybackRequest } from '@/lib/signal-playback'
import { ExploreSignalStill } from '@/components/explore-signal-still'
import { useEffect, useState } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { ArchiveSheet } from '@/components/archive-sheet'
import { ArchiveButton } from '@/components/archive-button'
import { ArchiveLinkButton } from '@/components/archive-link-button'
import { SIGNAL_DESCRIPTION_QUESTION } from '@/components/signal-description'
import type { PublicInvestigation } from '@/lib/actions/signal-tasks'
import { stillImage } from '@/lib/dashboard-media'
import { formatTimeLeft, signalVoteReceiptState, type SignalVoteReceipt } from '@/lib/signal-vote'
import { ExploreSubmitterByline } from './explore-observation'
import { ExploreShareActions } from './explore-share-actions'
import styles from './signal-vote-sheet.module.css'

type Day = PublicInvestigation['days'][number]
const still = (asset?: Day['task']['assets'][number]) => asset && stillImage(asset.media, asset.processed_url, asset.display_url)

export function SignalVoteSheet({
  investigation, day, roundLinks, canUseArray, pendingChoice, onChoose, onRound, onConfirm, onClose, onOpenObservation, busy, error, unknown, receipt, onRefreshResults, onCheckVote, returnPath = '/worlds',
}: {
  investigation: PublicInvestigation
  day: Day | undefined
  roundLinks?: readonly { number: number; taskId: string }[]
  canUseArray: boolean
  pendingChoice: string
  onChoose: (assetId: string) => void
  onRound: (taskId: string) => void
  onConfirm: () => void
  onClose: () => void
  onOpenObservation?: () => void
  busy: boolean
  error: string
  unknown: boolean
  receipt?: SignalVoteReceipt
  onRefreshResults?: () => void
  onCheckVote?: () => void
  returnPath?: string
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
  const result = signalVoteReceiptState(task, receipt)
  const options = task.assets.filter(asset => asset.asset_role === 'option')
  const round = task.roundNumber ?? day.dayIndex + 1
  const selected = options.find(asset => asset.id === (pendingChoice || task.mySelection))
  const preview = selected ?? options[0]
  const previewImage = still(preview)
  const previewVideo = signalPlaybackRequest(preview)
  const timeLeft = now && !task.initiatorOnly && !task.closed ? formatTimeLeft(task.closeAt, now) : null
  const editable = canUseArray && task.canRespond && !result.received && !task.closed
  const publicOpen = !task.closed && !task.initiatorOnly
  const links = roundLinks ?? investigation.days.map(item => ({ number: item.task.roundNumber ?? item.dayIndex + 1, taskId: item.task.id }))
  const rounds = [...new Map(links.map(item => [item.number, item.taskId])).entries()].sort(([a], [b]) => a - b)
  const footer = result.received || error || unknown || editable || (!canUseArray && publicOpen) ? <div className={styles.actions}>
    {result.received && <p className={styles.receipt} role="status">Vote received</p>}
    {result.received && result.distribution === null && <div className={styles.resultStatus}>
      <p>{busy ? 'Updating vote counts…' : 'Vote counts are temporarily unavailable.'}</p>
      {!busy && onRefreshResults && <ArchiveButton variant="ghost" size="compact" onClick={onRefreshResults}>Refresh vote counts</ArchiveButton>}
    </div>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {unknown ? <ArchiveButton variant="primary" fullWidth loading={busy} onClick={onCheckVote ?? (() => window.location.reload())}>Check vote</ArchiveButton>
      : editable ? <ArchiveButton variant="primary" fullWidth loading={busy} disabled={!pendingChoice} onClick={onConfirm}>Confirm vote</ArchiveButton>
      : !result.received && !canUseArray && publicOpen ? <ArchiveLinkButton href={`/login?redirect=${encodeURIComponent(`${returnPath}?vote=${task.id}`)}`} variant="primary" fullWidth>Log in to vote</ArchiveLinkButton> : null}
  </div> : undefined

  return <ArchiveSheet open onClose={onClose} title={investigation.title} busy={busy} footer={footer}>
    <div className={styles.ballot}>
      <div className={styles.ballotContext}>
        <ExploreSubmitterByline submitter={investigation.originalSubmitter} />
        {onOpenObservation && <ArchiveButton variant="ghost" size="compact" aria-label="Open Observation" aria-haspopup="dialog"
          onClick={onOpenObservation} disabled={busy}>Observation <ChevronRight aria-hidden size={14} /></ArchiveButton>}
      </div>
      {rounds.some(([number]) => number > 1) && <div className={styles.rounds} role="group" aria-label="Explore rounds">
        {rounds.map(([number, id]) => <ArchiveButton key={number} variant="ghost" aria-current={number === round ? 'step' : undefined}
          disabled={busy} onClick={() => onRound(id)}>Round {number}</ArchiveButton>)}
      </div>}
      <div className={styles.preview} aria-label={`Signal ${preview ? options.indexOf(preview) + 1 : ''} preview`}>
        {previewVideo ? <ExploreSignalVideo src={previewVideo} poster={previewImage} label={`Signal ${options.indexOf(preview!) + 1}`} /> : previewImage ? <ExploreSignalStill src={previewImage} treatment="vote" sizes="280px" /> : <span className={styles.missing}>Still unavailable</span>}
      </div>
      <p className={styles.question}>{SIGNAL_DESCRIPTION_QUESTION}</p>
      <div className={styles.grid} aria-label="Signal options">
        {options.map((asset, index) => {
          const image = still(asset)
          const count = result.distribution === null ? null : result.distribution[asset.id] ?? 0
          const unit = count === 1 ? 'vote' : 'votes'
          const countLabel = count === null ? '' : `${count} ${unit}`
          const displayCount = count !== null && count >= 1000 ? new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(count) : count
          return <button key={asset.id} type="button" className={styles.tile} aria-label={`Preview signal ${index + 1}${count !== null ? `, ${countLabel}` : ''}`}
            aria-pressed={preview?.id === asset.id} disabled={busy} onClick={() => onChoose(asset.id)}>
            {image && <ExploreSignalStill src={image} sizes="96px" />}
            {count === null && <span className={styles.tileLabel}>{index + 1}</span>}
            {count !== null && <span className={styles.tileCount} title={countLabel}>
              <span className={styles.tileCountValue}>{result.selectedAssetId === asset.id && <Check aria-label="Your vote" size={12} />}{displayCount}</span>
              <span> {unit}</span>
            </span>}
            {count === null && result.selectedAssetId === asset.id && <span className={styles.check}><Check aria-label="Your vote" size={16} /></span>}
          </button>
        })}
      </div>
      <p className={styles.meta}>{task.initiatorOnly ? 'Paused · waiting for the author’s vote' : task.mySelection ? 'Vote recorded' : task.closed ? 'Voting closed' : timeLeft ? `Voting open · ${timeLeft}` : 'Voting open'}</p>
      {!task.initiatorOnly && options.length > 0 && <ExploreShareActions taskId={task.id} title={investigation.title} round={round} />}
    </div>
  </ArchiveSheet>
}
