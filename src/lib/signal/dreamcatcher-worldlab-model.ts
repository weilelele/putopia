export const WORLDLAB_VIDEO_ID = /^vid_[0-9a-f]{12}$/
export const WORLDLAB_BATCH_ID = /^bat_[0-9a-f]{12}$/
const MEDIA_HOST = 'cosmo-o1.oss-cn-hongkong.aliyuncs.com'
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
  const count = elimination ? 5 - input.roundNumber : OPTIONS_PER_ROUND
  const survivors = feedback?.survivingAssetIds
  const byVideoId = new Map(priorAssets.map(asset => [asset.assetId, asset.candidateId]))
  const targets = new Map<string, Target>()
  const votes = new Map((feedback?.tiles ?? []).map(tile => [tile.assetId, tile.votes]))
  const tiles = elimination && input.roundNumber > 1
    ? (survivors ?? []).map(assetId => ({ assetId, votes: votes.get(assetId) ?? 0 }))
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
  if (elimination && input.roundNumber > 1 && targets.size !== count) throw new Error('Explore survivors are incomplete')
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

function isWorldLabMedia(value: string | null, worldId: string, videoId: string, fileName: string) {
  if (!value) return false
  try {
    const url = new URL(value)
    const parts = url.pathname.split('/')
    return url.origin === `https://${MEDIA_HOST}` && !url.username && !url.password && !url.search
      && parts.length === 6 && parts[1] === 'putopia-explore' && parts[2] === encodeURIComponent(worldId)
      && parts[3] === videoId && /^att_[0-9a-f]{12}$/.test(parts[4]) && parts[5] === fileName
  } catch {
    return false
  }
}

export function planWorldLabResult(batch: WorldLabBatch, request: WorldLabRequest, retried: boolean, requireAll = false) {
  if (batch.status === 'queued' || batch.status === 'running') return { status: 'poll' } as const
  if (batch.status === 'needs_review') return { status: 'blocked', error: 'WorldLab operator review required' } as const

  const ids = new Set(request.targets.map(target => target.candidateId))
  const done = new Map<string, WorldLabVideo & { videoUrl: string; coverUrl: string }>()
  for (const video of batch.videos) {
    if (video.status !== 'done') continue
    const { candidateId, videoId, videoUrl, coverUrl } = video
    if (!ids.has(candidateId) || batch.candidateIdByVideoId[videoId] !== candidateId || done.has(candidateId)
      || !WORLDLAB_VIDEO_ID.test(videoId) || !videoUrl || !coverUrl
      || !isWorldLabMedia(videoUrl, request.worldId, videoId, 'video.mp4')
      || !isWorldLabMedia(coverUrl, request.worldId, videoId, 'frame.png')) {
      return { status: 'blocked', error: 'WorldLab returned invalid candidate media or mapping' } as const
    }
    done.set(candidateId, { ...video, videoUrl, coverUrl })
  }
  if (!retried && done.size < request.targets.length) {
    const retryIds = [...new Set(batch.videos.filter(video => video.status === 'failed' && video.retryable
      && !video.waived && WORLDLAB_VIDEO_ID.test(video.videoId)).map(video => video.videoId))].sort()
    if (retryIds.length || batch.batchError?.retryable) {
      return { status: 'retry', videoIds: retryIds.length ? retryIds : undefined } as const
    }
  }
  if (requireAll && done.size !== request.targets.length) {
    const code = batch.batchError?.code
    return { status: 'blocked', error: typeof code === 'string' && /^[A-Z_]+$/.test(code)
      ? `WorldLab ${code}` : 'Explore is waiting for the full candidate set' } as const
  }
  if (done.size < 2) {
    const code = batch.batchError?.code
    const error = typeof code === 'string' && /^[A-Z_]+$/.test(code)
      ? `WorldLab ${code}` : 'WorldLab returned fewer than two playable candidates'
    return { status: 'blocked', error } as const
  }
  return {
    status: 'ready',
    videos: request.targets.flatMap(target => done.get(target.candidateId) ?? []),
  } as const
}
