'use client'

import { useEffect, useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { worldObservationHref } from '@/lib/worlds-navigation'
import { ArchiveButton } from './archive-button'
import { ArchiveSheet } from './archive-sheet'
import { ExploreObservationSheet } from '@/app/worlds/live/explore-observation'
import { SignalVoteSheet } from '@/app/worlds/live/signal-vote-sheet'
import { getExploreVoteDialog, submitSignalResponse, type PublicInvestigation } from '@/lib/actions/signal-tasks'
import type { SignalVoteReceipt } from '@/lib/signal-vote'

type Ballot = NonNullable<Awaited<ReturnType<typeof getExploreVoteDialog>>>

export function ExploreVoteDialog({ taskId, title, initialInvestigation, canUseArray, returnPath, onClose }: {
  taskId?: string
  title?: string
  initialInvestigation?: PublicInvestigation
  canUseArray?: boolean
  returnPath?: string
  onClose: () => void
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [loaded, setLoaded] = useState<Ballot | null>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [activeTask, setActiveTask] = useState(taskId)
  const [choice, setChoice] = useState('')
  const [voteError, setVoteError] = useState('')
  const [unknownTask, setUnknownTask] = useState<string>()
  const [observation, setObservation] = useState(false)
  const [receipts, setReceipts] = useState<Record<string, SignalVoteReceipt>>({})
  const [busy, startTransition] = useTransition()

  useEffect(() => {
    if (!taskId || initialInvestigation) return
    let active = true
    void getExploreVoteDialog(taskId).then(result => {
      if (active) setLoaded(result)
    }).catch(() => {
      if (active) setLoadFailed(true)
    })
    return () => { active = false }
  }, [taskId, initialInvestigation, attempt])

  const investigation = loaded?.investigation ?? initialInvestigation
  const registered = loaded?.canUseArray ?? canUseArray ?? false
  const day = investigation?.days.find(item => item.task.id === activeTask)
    ?? investigation?.days.findLast(item => !item.task.closed) ?? investigation?.days.at(-1)
  const unknown = !!unknownTask && unknownTask === day?.task.id

  async function reloadBallot(id: string) {
    const data = await getExploreVoteDialog(id)
    if (!data) return false
    setLoaded(data)
    return true
  }

  function checkVote() {
    if (!day || busy) return
    startTransition(async () => {
      try {
        if (await reloadBallot(day.task.id)) {
          setVoteError('')
          if (unknown) setUnknownTask(undefined)
          return
        }
      } catch { /* Keep the unknown state until a ballot read succeeds. */ }
      setVoteError('The vote status is temporarily unavailable.')
    })
  }

  function confirm() {
    if (!investigation || !day || !registered || !day.task.canRespond || day.task.mySelection || receipts[day.task.id] || !choice || busy || unknown) return
    const id = day.task.id
    setActiveTask(id)
    setVoteError('')
    startTransition(async () => {
      try {
        const result = await submitSignalResponse(id, choice)
        if (!result.ok) {
          setVoteError(result.error ?? 'Could not record this signal.')
          return
        }
      } catch {
        setUnknownTask(id)
        setVoteError('Result unconfirmed. Check your vote before trying again.')
        return
      }
      setReceipts(previous => ({ ...previous, [id]: { taskId: id, assetId: choice } }))
      setLoaded({ investigation, canUseArray: registered })
      router.refresh()
      await reloadBallot(id).catch(() => false)
    })
  }

  if (!investigation) return <ArchiveSheet open onClose={onClose} title={title ?? 'Explore vote'}>
    {loadFailed ? <><p role="alert">The vote could not be loaded.</p><ArchiveButton variant="secondary" onClick={() => { setLoadFailed(false); setAttempt(value => value + 1) }}>Retry</ArchiveButton></>
      : loaded === null || !taskId ? <p>This ballot is unavailable.</p> : <p role="status">Loading vote…</p>}
  </ArchiveSheet>

  if (observation && investigation.worldId) return <ExploreObservationSheet
    target={{ worldId: investigation.worldId, title: investigation.title, returnTaskId: day?.task.id }}
    investigation={investigation} signalsAvailable loginRedirect={worldObservationHref(investigation.worldId, returnPath ?? pathname)}
    onClose={onClose} onOpenVote={() => setObservation(false)} />

  return <SignalVoteSheet investigation={investigation} day={day} canUseArray={registered} pendingChoice={choice}
    onChoose={setChoice} onRound={id => { setActiveTask(id); setChoice(''); setVoteError('') }}
    onConfirm={confirm} onClose={onClose} onOpenObservation={investigation.worldId ? () => setObservation(true) : undefined}
    busy={busy} error={voteError} unknown={unknown} receipt={day ? receipts[day.task.id] : undefined}
    onRefreshResults={checkVote} onCheckVote={checkVote} returnPath={returnPath} />
}
