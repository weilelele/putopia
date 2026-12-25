import { isWorldLabMediaUrl } from './dreamcatcher-worldlab-media'

export const WORLDLAB_VIDEO_ID = /^vid_[0-9a-f]{12}$/
export const WORLDLAB_BATCH_ID = /^bat_[0-9a-f]{12}$/
const OPTIONS_PER_ROUND = 4

export type RoundInput = {
  worldId: string
  roundNumber: number
  exploreRules?: number
  exploreCycle?: number
  dream: { name: string; description: string }
  history: { roundNumber: number; feedback: { tiles?: { assetId: string; votes: number }[]; survivingAssetIds?: string[] } | null }[]
}

type PriorAsset = { assetId: string; candidateId: string }
type Target = { candidateId: string; instruction: string; referenceVideoIds?: string[] }

export function buildWorldLabRequest(id: string, input: RoundInput, priorAssets: PriorAsset[] = []) {
  const feedback = input.history.find(round => round.roundNumber === input.roundNumber - 1)?.feedback
  const elimination = input.exploreRules === 2
  const followingRound = elimination && input.roundNumber > 1
  const survivors = feedback?.survivingAssetIds ?? []
  const count = followingRound ? survivors.length : OPTIONS_PER_ROUND
  if (followingRound && (count < 2 || count > 5 - input.roundNumber)) throw new Error('Explore survivors are incomplete')
  const byVideoId = new Map(priorAssets.map(asset => [asset.assetId, asset.candidateId]))
  const targets = new Map<string, Target>()
  const votes = new Map((feedback?.tiles ?? []).map(tile => [tile.assetId, tile.votes]))
  const tiles = followingRound
    ? survivors.map(assetId => ({ assetId, votes: votes.get(assetId) ?? 0 }))
    : [...(feedback?.tiles ?? [])].sort((a, b) => b.votes - a.votes)
  for (const tile of tiles) {
    const candidateId = byVideoId.get(tile.assetId)
    if (!candidateId || !WORLDLAB_VIDEO_ID.test(tile.assetId) || targets.has(candidateId)) continue
    targets.set(candidateId, {
      candidateId,
      referenceVideoIds: [tile.assetId],
      instruction: targets.size === 0 && tile.votes > 0
        ? 'Develop the audience’s leading interpretation. Reveal a new detail while keeping its defining features.'
        : 'Explore a new detail of this interpretation while preserving its defining features.',
    })
    if (targets.size === count) break
  }
  const directions = [
    'Show how this world looks at the scale of an entire landscape.',
    'Focus on an everyday scene that reveals an unusual rule of this world.',
    'Explore a distinct place or moment implied by the observation.',
    'Follow a subtle detail in the observation to a visually distinct interpretation.',
  ]
  if (followingRound && targets.size !== count) throw new Error('Explore survivors are incomplete')
  for (const [index, instruction] of directions.entries()) {
    if (targets.size >= count) break
    const candidateId = `round-${input.roundNumber}-candidate-${index + 1}`
    targets.set(candidateId, { candidateId, instruction })
  }
  return {
    requestId: `putopia-dreamcatcher-${id}`,
    worldId: input.worldId,
    exploreId: `putopia-${input.worldId}${elimination ? `-run-${input.exploreCycle ?? 1}` : ''}`,
    roundNumber: input.roundNumber,
    worldDescription: input.dream.description.trim() || input.dream.name.trim(),
    worldDescriptionCount: count,
    shotCount: count,
    targets: [...targets.values()],
  }
}

export type WorldLabRequest = ReturnType<typeof buildWorldLabRequest>
type BatchStatus = 'queued' | 'running' | 'completed' | 'partial' | 'failed' | 'needs_review'
export type WorldLabVideo = {
  videoId: string
  candidateId: string
  descriptionId: string
  status: 'pending' | 'running' | 'done' | 'failed' | 'needs_review' | 'abandoned'
  videoUrl: string | null
  coverUrl: string | null
  retryable: boolean
  error?: { code?: string; stage?: string; message?: string }
  waived: boolean
}
export type WorldLabBatch = {
  batchId: string
  requestId: string
  sessionId: string
  worldId: string
  roundNumber: number
  status: BatchStatus
  descriptions: Record<string, unknown>[]
  videos: WorldLabVideo[]
  candidateIdByVideoId: Record<string, string>
  batchError: { retryable: boolean; code?: string } | null
}

export function assertWorldLabBatch(batch: WorldLabBatch, request: WorldLabRequest, batchId: string) {
  if (batch.batchId !== batchId || batch.requestId !== request.requestId || batch.worldId !== request.worldId
    || batch.roundNumber !== request.roundNumber || batch.sessionId !== `explore-r${request.roundNumber}-${request.requestId}`
    || !['queued', 'running', 'completed', 'partial', 'failed', 'needs_review'].includes(batch.status)
    || !Array.isArray(batch.videos) || !Array.isArray(batch.descriptions) || !batch.candidateIdByVideoId) {
    throw new Error('Invalid WorldLab round response')
  }
}

export function planWorldLabResult(batch: WorldLabBatch, request: WorldLabRequest, retried: boolean, elimination = false) {
  if (batch.status === 'queued' || batch.status === 'running') return { status: 'poll' } as const
  const openingRound = elimination && request.roundNumber === 1
  const needsReview = batch.status === 'needs_review'
  const operatorReview = { status: 'blocked', error: 'WorldLab operator review required' } as const
  if (needsReview && !openingRound) return operatorReview

  const ids = new Set(request.targets.map(target => target.candidateId))
  const done = new Map<string, WorldLabVideo & { videoUrl: string; coverUrl: string }>()
  const seen = new Set<string>()
  for (const video of batch.videos) {
    if (video.status !== 'done' || (needsReview && video.waived)) continue
    const { candidateId, videoId, videoUrl, coverUrl } = video
    if (needsReview && seen.has(candidateId)) {
      done.delete(candidateId)
      continue
    }
    seen.add(candidateId)
    if (!ids.has(candidateId) || batch.candidateIdByVideoId[videoId] !== candidateId || done.has(candidateId)
      || !WORLDLAB_VIDEO_ID.test(videoId) || !videoUrl || !coverUrl
      || !isWorldLabMediaUrl(videoUrl, request.worldId, videoId, 'video')
      || !isWorldLabMediaUrl(coverUrl, request.worldId, videoId, 'cover')) {
      if (needsReview) continue
      return { status: 'blocked', error: 'WorldLab returned invalid candidate media or mapping' } as const
    }
    done.set(candidateId, { ...video, videoUrl, coverUrl })
  }
  const minimum = elimination && !openingRound ? request.targets.length : 2
  const acceptableOpeningBatch = openingRound && done.size >= minimum
  if (needsReview && !acceptableOpeningBatch) return { status: 'pause-for-review' } as const
  if (!retried && !acceptableOpeningBatch && done.size < request.targets.length) {
    const retryIds = [...new Set(batch.videos.filter(video => video.status === 'failed' && video.retryable
      && !video.waived && WORLDLAB_VIDEO_ID.test(video.videoId)).map(video => video.videoId))].sort()
    if (retryIds.length || batch.batchError?.retryable) {
      return { status: 'retry', videoIds: retryIds.length ? retryIds : undefined } as const
    }
  }
  if (done.size < minimum) {
    if (openingRound && done.size === 1) return { status: 'regenerate' } as const
    const code = batch.batchError?.code
    const error = typeof code === 'string' && /^[A-Z_]+$/.test(code)
      ? `WorldLab ${code}` : `WorldLab returned fewer than ${minimum} playable candidates`
    return { status: 'blocked', error } as const
  }
  return {
    status: 'ready',
    videos: request.targets.flatMap(target => done.get(target.candidateId) ?? []),
  } as const
}
