/** Pure public presentation policy; database RPCs enforce the same rules. */
import { hasVoyagerAccess } from './digital-access'
export type RoundStatus = 'waiting_capacity' | 'queued' | 'processing' | 'awaiting_assets' | 'voting_open' | 'awaiting_initiator_feedback' | 'settled' | 'cancelled'
export type RoundViewer = { id: string; role: string } | null
/** Conservative shortlist before loading assets, profiles and every vote.
 * Assume zero responses: an expired owner fallback may still need a full read
 * to prove it closed. Never discard a publicly open round or its history. */
export function candidateRoundWorldIds(rounds: {
  world_id: string; status: RoundStatus; opened_at: string | null
  closes_at: string | null; initiator_id: string
}[], viewer: RoundViewer, now: number): Set<string> {
  return new Set(rounds.filter(round => {
    const access = roundVoteAccess({ status: round.status, openedAt: round.opened_at,
      closesAt: round.closes_at, initiatorId: round.initiator_id,
      participantCount: 0, discovererId: null, voteScope: 'all', viewer, now })
    return access.publicOpen || access.canVote
  }).map(round => round.world_id))
}
export function roundVoteAccess(input: {
  status: RoundStatus; openedAt: string | null; closesAt: string | null; participantCount: number
  initiatorId: string; discovererId: string | null; voteScope: string; viewer: RoundViewer; now: number
}): { canVote: boolean; initiatorOnly: boolean; publicOpen: boolean } {
  const active = ['voting_open', 'awaiting_initiator_feedback'].includes(input.status)
  const opened = !!input.openedAt && Date.parse(input.openedAt) <= input.now
  const deadline = input.closesAt ? Date.parse(input.closesAt) : NaN
  const publicOpen = active && opened && input.now < deadline
  const initiatorOnly = active && opened && input.now >= deadline && input.participantCount === 0
  const me = input.viewer
  const member = !!me && hasVoyagerAccess(me.role)
  const eligible = member && (me.role === 'architect' || input.voteScope === 'all' || input.voteScope === 'voters' ||
    (input.voteScope === 'self' && me.id === input.discovererId))
  return { canVote: publicOpen ? eligible : member && initiatorOnly && me.id === input.initiatorId, initiatorOnly, publicOpen }
}
export function roundLabel(status: string, roundNumber: number, generationStatus?: string): string {
  const labels: Record<string, string> = {
    waiting_capacity: 'WAITING FOR QUEUE SPACE', queued: 'QUEUED', processing: 'PROCESSING',
    awaiting_assets: generationStatus === 'failed' ? 'SIGNAL DELAYED · NEEDS ATTENTION' : 'DEVICE COMPLETE · AWAITING SIGNALS',
    voting_open: 'COMMUNITY VOTING', awaiting_initiator_feedback: 'WAITING FOR ORIGINAL SUBMITTER',
    settled: 'FEEDBACK RECORDED', cancelled: 'EXPLORATION ENDED',
  }
  return `ROUND ${roundNumber} · ${labels[status] ?? status.toUpperCase()}`
}
