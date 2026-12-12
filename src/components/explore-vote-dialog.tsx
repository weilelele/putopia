'use client'

import { useEffect, useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { worldObservationHref } from '@/lib/worlds-navigation'
import { ArchiveButton } from './archive-button'
import { ArchiveSheet } from './archive-sheet'
import { ExploreObservationSheet } from '@/app/worlds/live/explore-observation'
import { SignalVoteSheet } from '@/app/worlds/live/signal-vote-sheet'
import { submitSignalResponse, type getExploreVoteDialog } from '@/lib/actions/signal-tasks'
import type { SignalVoteReceipt } from '@/lib/signal-vote'

type Ballot = NonNullable<Awaited<ReturnType<typeof getExploreVoteDialog>>>

async function readBallot(taskId: string, signal?: AbortSignal): Promise<Ballot | null> {
  const response = await fetch(`/api/worlds/vote?taskId=${encodeURIComponent(taskId)}`, { cache: 'no-store', signal })
  if (!response.ok) throw new Error('The ballot could not be loaded')
  return response.json()
}

export function ExploreVoteDialog({ taskId, title, initialBallot, returnPath, onClose }: {
  taskId?: string
  title?: string
  initialBallot?: Ballot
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
    if (!taskId || initialBallot) return
    const controller = new AbortController()
    void readBallot(taskId, controller.signal).then(result => {
      if (!controller.signal.aborted) setLoaded(result)
    }).catch(() => {
      if (!controller.signal.aborted) setLoadFailed(true)
    })
    return () => controller.abort()
  }, [taskId, initialBallot, attempt])

  const ballot = loaded ?? initialBallot
  const investigation = ballot?.investigation
  const registered = ballot?.canUseArray ?? false
  const day = investigation?.days.find(item => item.task.id === activeTask)
    ?? investigation?.days.findLast(item => !item.task.closed) ?? investigation?.days.at(-1)
  const unknown = !!unknownTask && unknownTask === day?.task.id

  async function reloadBallot(id: string) {
    const data = await readBallot(id)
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

  function selectRound(id: string) {
    if (busy || day?.task.id === id) return
    setChoice('')
    setVoteError('')
    startTransition(async () => {
      try {
        if (await reloadBallot(id)) {
          setActiveTask(id)
          return
        }
      } catch { /* Keep the current round visible when the selected round cannot load. */ }
      setVoteError('That round is temporarily unavailable. Try again.')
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
      await reloadBallot(id).catch(() => false)
      router.refresh()
    })
  }

  if (!investigation) return <ArchiveSheet open onClose={onClose} title={title ?? 'Explore vote'}>
    {loadFailed ? <><p role="alert">The vote could not be loaded.</p><ArchiveButton variant="secondary" onClick={() => { setLoadFailed(false); setAttempt(value => value + 1) }}>Retry</ArchiveButton></>
      : loaded === null || !taskId ? <p>This ballot is unavailable.</p> : <p role="status">Loading vote…</p>}
  </ArchiveSheet>

  if (observation && investigation.worldId) return <ExploreObservationSheet
    target={{ worldId: investigation.worldId, title: investigation.title, returnTaskId: day?.task.id }}
    loginRedirect={worldObservationHref(investigation.worldId, returnPath ?? pathname)}
    onClose={onClose} onOpenVote={() => setObservation(false)} />

  return <SignalVoteSheet investigation={investigation} day={day} roundLinks={ballot?.rounds} canUseArray={registered} pendingChoice={choice}
    onChoose={setChoice} onRound={selectRound}
    onConfirm={confirm} onClose={onClose} onOpenObservation={investigation.worldId ? () => setObservation(true) : undefined}
    busy={busy} error={voteError} unknown={unknown} receipt={day ? receipts[day.task.id] : undefined}
    onRefreshResults={checkVote} onCheckVote={checkVote} returnPath={returnPath} />
}
