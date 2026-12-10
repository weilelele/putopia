/** Only device work belongs in the public queue; result polling does not. */
export function isDeviceQueueEntry(job: { status: string; roundStatus?: string; sharedQueue?: boolean }): boolean {
  if (job.roundStatus) return job.roundStatus === 'queued' || job.roundStatus === 'processing' || (job.sharedQueue === true && ['waiting_capacity', 'awaiting_assets'].includes(job.roundStatus))
  return ['queued', 'processing', 'returning'].includes(job.status)
}

export function isActiveDeviceSearch(job: { status: string; roundStatus?: string; sharedQueue?: boolean }): boolean {
  return job.roundStatus === 'processing' || (job.sharedQueue === true && job.roundStatus === 'awaiting_assets') || (!job.roundStatus && job.status === 'processing')
}

/** Match the scheduler: active work, curated ranks, new reports, then the remaining queue in arrival order. */
export function deviceQueueOrder<T extends { id: string; status: string; roundStatus?: string; queuedAt?: string; queueOrderId?: string; sharedQueue?: boolean; priorityReport?: boolean; queueRank?: number | null }>(jobs: readonly T[]): T[] {
  return jobs.filter(isDeviceQueueEntry).toSorted((a, b) => {
    const activeOrder = Number(isActiveDeviceSearch(b)) - Number(isActiveDeviceSearch(a))
    if (activeOrder) return activeOrder
    const aRank = a.queueRank ?? null, bRank = b.queueRank ?? null
    if (aRank !== null || bRank !== null) {
      // Ranked reports precede unranked work, as `queue_rank nulls last` does.
      if (aRank === null) return 1
      if (bRank === null) return -1
      if (aRank !== bRank) return aRank - bRank
    }
    const priorityOrder = Number(b.priorityReport === true) - Number(a.priorityReport === true)
    if (priorityOrder) return priorityOrder
    // Legacy callers without timestamps already supply oldest-first order.
    if (!a.queuedAt || !b.queuedAt) return 0
    // Supabase timestamps use UTC; preserve sub-millisecond FIFO before the id tie-break.
    return Date.parse(a.queuedAt) - Date.parse(b.queuedAt) || a.queuedAt.localeCompare(b.queuedAt) || (a.queueOrderId ?? a.id).localeCompare(b.queueOrderId ?? b.id)
  })
}
