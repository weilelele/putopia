import type { PublicInvestigation } from '@/lib/actions/signal-tasks'
import { stillImage } from '@/lib/dashboard-media'
import { PARALLAX_FINAL_ROUND } from '@/lib/dreamcatcher-round-model'

/** og: link previews; post: Instagram/Facebook 4:5 feed; story: 9:16 Stories and Reels covers. */
export type ShareCardFormat = 'og' | 'post' | 'story'
export const SHARE_CARD_SIZES: Record<ShareCardFormat, { width: number; height: number }> = {
  og: { width: 1200, height: 630 },
  post: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
}
export function parseShareFormat(value: string | null | undefined): ShareCardFormat {
  return value === 'post' || value === 'story' ? value : 'og'
}

export type ExploreShareStatus = 'open' | 'closed' | 'confirmed'
export type ExploreShareCard = {
  taskId: string
  title: string
  submitter: string | null
  round: number
  finalRound: number
  status: ExploreShareStatus
  /** Published option stills in ballot order. Vote counts never appear on a card. */
  candidates: string[]
  winner: number | null
}

export const isShareTaskId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)

export const exploreVotePath = (taskId: string) => `/worlds?vote=${taskId}`
export const exploreShareImagePath = (taskId: string, format: ShareCardFormat) =>
  `/api/share/explore/${taskId}${format === 'og' ? '' : `?format=${format}`}`

/** Build a card from the guest view of a published round, so nothing private can leak. */
export function buildExploreShareCard(investigation: PublicInvestigation, taskId: string): ExploreShareCard | null {
  const day = investigation.days.find(item => item.task.id === taskId)
  if (!day || day.task.initiatorOnly) return null
  const task = day.task
  const options = task.assets.filter(asset => asset.asset_role === 'option')
  const candidates = options.map(asset => stillImage(asset.media, asset.processed_url, asset.display_url))
  if (!candidates.length || candidates.some(url => !url)) return null
  const round = task.roundNumber ?? day.dayIndex + 1
  let winner: number | null = null
  if (task.closed && round >= PARALLAX_FINAL_ROUND && task.distribution) {
    const counts = options.map(asset => task.distribution?.[asset.id] ?? 0)
    const best = Math.max(...counts)
    // Ties keep the earlier ballot position, matching the final settlement rule.
    if (best > 0) winner = counts.indexOf(best)
  }
  return {
    taskId,
    title: investigation.title,
    submitter: investigation.originalSubmitter?.name ?? null,
    round,
    finalRound: PARALLAX_FINAL_ROUND,
    status: winner !== null ? 'confirmed' : task.closed ? 'closed' : 'open',
    candidates: candidates as string[],
    winner,
  }
}

export function exploreShareHeadline(card: ExploreShareCard): string {
  if (card.status === 'confirmed') return 'World confirmed'
  if (card.status === 'closed') return `Round ${card.round} closed`
  return card.candidates.length === 2 ? 'Final two signals. Which one is real?' : 'Which signal is real?'
}

export function exploreShareDescription(card: ExploreShareCard): string {
  const by = card.submitter ? ` Reported by ${card.submitter}.` : ''
  if (card.status === 'confirmed') return `“${card.title}” has been confirmed by the Parallax Array.${by}`
  if (card.status === 'closed') return `Round ${card.round} of “${card.title}” has closed.${by}`
  return `Round ${card.round} of ${card.finalRound}: ${card.candidates.length} signals received for “${card.title}”. Vote for the one that is real.${by}`
}
