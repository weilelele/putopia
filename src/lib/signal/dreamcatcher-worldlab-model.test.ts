import { describe, expect, it } from 'vitest'
import { assertWorldLabBatch, buildWorldLabRequest, planWorldLabResult, type RoundInput, type WorldLabBatch } from './dreamcatcher-worldlab-model'

const observation: RoundInput = { worldId: 'PROP-TEST', roundNumber: 1, dream: { name: 'Empty station', description: 'A coastal station after rain.' }, history: [] }
const request = buildWorldLabRequest('request-1', observation)
const videoId = (index: number) => `vid_00000000000${index}`
const assetUrl = (id: string, file: string) => `https://cosmo-o1.oss-cn-hongkong.aliyuncs.com/putopia-explore/PROP-TEST/${id}/att_000000000000/${file}`
const fullyGenerated: WorldLabBatch = {
  batchId: 'bat_000000000000', requestId: request.requestId, worldId: request.worldId, roundNumber: 1,
  sessionId: `explore-r1-${request.requestId}`, status: 'completed', descriptions: [], batchError: null,
  candidateIdByVideoId: Object.fromEntries(request.targets.map((target, index) => [videoId(index), target.candidateId])),
  videos: request.targets.map((target, index) => ({
    videoId: videoId(index), candidateId: target.candidateId, descriptionId: `${index}`, status: 'done',
    videoUrl: assetUrl(videoId(index), 'video.mp4'), coverUrl: assetUrl(videoId(index), 'frame.png'), retryable: false, waived: false,
  })),
}

function partialBatch(): WorldLabBatch {
  const batch = structuredClone(fullyGenerated)
  batch.status = 'partial'
  Object.assign(batch.videos[2], { status: 'failed', videoUrl: null, coverUrl: null, retryable: true })
  Object.assign(batch.videos[3], { status: 'failed', videoUrl: null, coverUrl: null, retryable: true, waived: true })
  return batch
}

describe('WorldLab rounds', () => {
  it('sends only surviving candidates to the next Explore rounds', () => {
    const first = buildWorldLabRequest('first', { ...observation, exploreRules: 2, exploreCycle: 2 })
    const ids = first.targets.map((target, index) => ({ candidateId: target.candidateId, assetId: videoId(index) }))
    const narrow = (roundNumber: number, indexes: number[]) => buildWorldLabRequest(`round-${roundNumber}`, {
      ...observation, roundNumber, exploreRules: 2, exploreCycle: 2,
      history: [{ roundNumber: roundNumber - 1, feedback: { survivingAssetIds: indexes.map(videoId) } }],
    }, ids)
    expect(first.targets).toHaveLength(4)
    expect(narrow(2, [1, 3, 0]).targets.map(target => target.referenceVideoIds?.[0])).toEqual([videoId(1), videoId(3), videoId(0)])
    expect(narrow(2, [1, 3])).toMatchObject({ worldDescriptionCount: 2, shotCount: 2 })
    expect(narrow(3, [0, 3])).toMatchObject({ worldDescriptionCount: 2, shotCount: 2 })
    expect(() => narrow(3, [1])).toThrow('Explore survivors are incomplete')
    expect(() => narrow(2, [1, 1])).toThrow('Explore survivors are incomplete')
    expect(planWorldLabResult(partialBatch(), request, true, true)).toMatchObject({ status: 'ready' })
  })

  it('opens Explore with three opening candidates from a terminal batch without retrying the fourth', () => {
    const batch = partialBatch()
    batch.videos[3] = fullyGenerated.videos[3]
    const remaining = [batch.videos[0], batch.videos[1], batch.videos[3]]
    expect(planWorldLabResult(batch, request, false, true)).toEqual({ status: 'ready', videos: remaining })
    expect(planWorldLabResult({ ...batch, status: 'running' }, request, false, true)).toEqual({ status: 'poll' })
    expect(planWorldLabResult({ ...batch, roundNumber: 2 }, { ...request, roundNumber: 2 }, true, true))
      .toMatchObject({ status: 'blocked' })
  })

  it('opens a two-option final ballot or regenerates if only one option is usable', () => {
    const batch = partialBatch()
    expect(planWorldLabResult(batch, request, false, true)).toEqual({ status: 'ready', videos: batch.videos.slice(0, 2) })
    batch.videos[1].status = 'failed'
    expect(planWorldLabResult(batch, request, true, true)).toEqual({ status: 'regenerate' })
    batch.videos[0].status = 'failed'
    expect(planWorldLabResult(batch, request, true, true)).toMatchObject({ status: 'blocked' })
  })

  it('uses at least two ready opening candidates from a batch under review without retrying the rest', () => {
    const batch = partialBatch()
    batch.status = 'needs_review'
    batch.videos[2].status = 'needs_review'
    batch.videos[3] = fullyGenerated.videos[3]
    expect(planWorldLabResult(batch, request, false, true)).toEqual({ status: 'ready', videos: [batch.videos[0], batch.videos[1], batch.videos[3]] })
    expect(planWorldLabResult({ ...batch, roundNumber: 2 }, { ...request, roundNumber: 2 }, false, true)).toMatchObject({ status: 'blocked' })
    batch.videos[3] = { ...batch.videos[3], waived: true }
    expect(planWorldLabResult(batch, request, false, true)).toEqual({ status: 'ready', videos: batch.videos.slice(0, 2) })
    batch.videos[1].status = 'needs_review'
    expect(planWorldLabResult(batch, request, false, true)).toEqual({ status: 'pause-for-review' })
    batch.videos[0].status = 'needs_review'
    expect(planWorldLabResult(batch, request, false, true)).toEqual({ status: 'pause-for-review' })
  })

  it('only counts validated, unambiguous opening candidates in a review batch', () => {
    const batch = structuredClone(fullyGenerated)
    batch.status = 'needs_review'
    batch.videos[2].videoUrl = 'https://example.invalid/video.mp4'
    batch.videos[3].status = 'needs_review'
    expect(planWorldLabResult(batch, request, false, true)).toEqual({ status: 'ready', videos: batch.videos.slice(0, 2) })
    batch.videos.push(batch.videos[0])
    expect(planWorldLabResult(batch, request, false, true)).toEqual({ status: 'pause-for-review' })
  })

  it('assigns four distinct candidates and keeps the request deterministic', () => {
    expect(buildWorldLabRequest('request-1', observation)).toEqual(request)
    expect(request.worldDescriptionCount).toBe(4)
    expect(request.shotCount).toBe(4)
    expect(new Set(request.targets.map(target => target.candidateId)).size).toBe(4)
  })

  it('carries known WorldLab materials forward in vote order and fills open slots', () => {
    const next = buildWorldLabRequest('request-2', {
      ...observation, roundNumber: 2, history: [{ roundNumber: 1, feedback: { tiles: [
        { assetId: videoId(0), votes: 1 }, { assetId: videoId(1), votes: 2 }, { assetId: 'legacy-asset', votes: 20 },
      ] } }],
    }, [
      { assetId: videoId(0), candidateId: 'first' }, { assetId: videoId(1), candidateId: 'winner' },
      { assetId: 'legacy-asset', candidateId: 'legacy' },
    ])
    expect(next.targets).toHaveLength(4)
    expect(next.targets[0]).toMatchObject({ candidateId: 'winner', referenceVideoIds: [videoId(1)] })
    expect(next.targets[1]).toMatchObject({ candidateId: 'first', referenceVideoIds: [videoId(0)] })
    expect(next.targets.slice(2).every(target => !target.referenceVideoIds)).toBe(true)
  })

  it('accepts valid results and keeps candidate order from the submitted request', () => {
    const reversed = { ...fullyGenerated, videos: [...fullyGenerated.videos].reverse() }
    expect(() => assertWorldLabBatch(reversed, request, fullyGenerated.batchId)).not.toThrow()
    expect(() => assertWorldLabBatch({ ...reversed, worldId: 'other' }, request, fullyGenerated.batchId)).toThrow()
    expect(planWorldLabResult(reversed, request, false)).toMatchObject({ status: 'ready', videos: fullyGenerated.videos })
  })

  it('retries only retryable failures then allows a partial batch with at least two choices', () => {
    const batch = partialBatch()
    expect(planWorldLabResult(batch, request, false)).toEqual({ status: 'retry', videoIds: [videoId(2)] })
    expect(planWorldLabResult(batch, request, true)).toMatchObject({ status: 'ready', videos: batch.videos.slice(0, 2) })
    batch.videos[1].status = 'failed'
    expect(planWorldLabResult(batch, request, true)).toMatchObject({ status: 'blocked' })
  })

  it('blocks unknown outcomes, spoofed URLs and duplicate candidate mappings', () => {
    expect(planWorldLabResult({ ...fullyGenerated, status: 'needs_review' }, request, false)).toMatchObject({ status: 'blocked' })
    const broken = structuredClone(fullyGenerated)
    broken.videos[0].videoUrl = 'https://example.com/video.mp4'
    expect(planWorldLabResult(broken, request, false)).toMatchObject({ status: 'blocked' })
    const duplicate = structuredClone(fullyGenerated)
    duplicate.videos[1].candidateId = duplicate.videos[0].candidateId
    duplicate.candidateIdByVideoId[videoId(1)] = duplicate.videos[0].candidateId
    expect(planWorldLabResult(duplicate, request, false)).toMatchObject({ status: 'blocked' })
  })

  it('accepts cover file names independently of their extension within the candidate media directory', () => {
    const batch = structuredClone(fullyGenerated)
    batch.videos[0].coverUrl = assetUrl(videoId(0), 'original.png')
    batch.videos[1].coverUrl = assetUrl(videoId(1), 'poster.webp')
    batch.videos[2].coverUrl = assetUrl(videoId(2), 'cover')
    expect(planWorldLabResult(batch, request, false, true)).toMatchObject({ status: 'ready', videos: batch.videos })

    for (const unsafeUrl of [
      'https://example.com/original.png',
      assetUrl(videoId(0), 'original.png').replace('https:', 'http:'),
      assetUrl(videoId(1), 'original.png'),
    ]) {
      batch.videos[0].coverUrl = unsafeUrl
      expect(planWorldLabResult(batch, request, false, true)).toMatchObject({ status: 'blocked' })
    }
  })
})
