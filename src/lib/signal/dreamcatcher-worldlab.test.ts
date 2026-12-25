import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { buildWorldLabRequest, type RoundInput } from './dreamcatcher-worldlab-model'
import { downloadWorldLabMedia } from './dreamcatcher-worldlab-media'
import { syncDreamcatcherWorldLab } from './dreamcatcher-worldlab'
import { WorldLabToolError } from './worldlab-client'
import { originalReportReasons, readInputReviewFindings } from '@/lib/observation-input-review'

const mock = vi.hoisted(() => ({
  rpc: vi.fn(), submit: vi.fn(), getBatch: vi.fn(), retryFailed: vi.fn(), close: vi.fn(), upload: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('./worldlab-client', async (importOriginal) => ({
  ...await importOriginal<typeof import('./worldlab-client')>(), connectWorldLab: async () => mock,
}))
vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: () => ({ rpc: mock.rpc, storage: { from: () => ({
    upload: mock.upload,
    getPublicUrl: (path: string) => ({ data: { publicUrl: `https://storage.example.com/${path}` } }),
  }) } }),
}))

const input: RoundInput = { worldId: 'PROP-TEST', roundNumber: 1, dream: { name: 'Station', description: 'A station on the cliffs.' }, history: [] }
const payload = buildWorldLabRequest('observatory', input)
const batchId = 'bat_123abc123abc'
const sessionId = `explore-r1-${payload.requestId}`
let state: Record<string, unknown>

beforeEach(() => {
  vi.resetAllMocks()
  state = {}
  mock.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
    switch (name) {
      case 'claim_dreamcatcher_worldlab': return { data: [{ id: 'observatory', lease: 'lease', input, state: structuredClone(state) }], error: null }
      case 'prepare_dreamcatcher_worldlab': state.payload = args.p_payload; return { data: true, error: null }
      case 'reject_dreamcatcher_worldlab_input': return { data: true, error: null }
      case 'save_dreamcatcher_worldlab':
      case 'complete_dreamcatcher_worldlab':
        Object.assign(state, structuredClone(args.p_state))
        return { data: true, error: null }
      default: throw new Error(`Unexpected RPC ${name}`)
    }
  })
})
afterEach(() => { vi.unstubAllGlobals() })

describe('Parallax WorldLab worker', () => {
  it('stops on explicit input rejection and keeps diagnostics out of routine retry and poll calls', async () => {
    const findings = readInputReviewFindings([
      { source: 'worldDescription', field: 'worldDescription', candidateId: null, rule: 'real_person', reason: 'Report reason', checkId: 'chk_owner' },
      { source: 'instruction', field: 'targets[0].instruction', candidateId: 'one', rule: 'real_person', reason: 'Internal reason', checkId: 'chk_internal' },
    ])
    mock.submit.mockRejectedValueOnce(new WorldLabToolError('INPUT_REJECTED', findings))
    expect(await syncDreamcatcherWorldLab('test')).toEqual([{ requestId: 'observatory', status: 'input-rejected' }])
    expect(mock.rpc).toHaveBeenCalledWith('reject_dreamcatcher_worldlab_input', expect.objectContaining({ p_lease: 'lease', p_findings: findings }))
    expect(mock.rpc.mock.calls.some(([name]) => name === 'save_dreamcatcher_worldlab')).toBe(false)
    expect(mock.submit).toHaveBeenCalledTimes(1)
    expect(mock.getBatch).not.toHaveBeenCalled()
    expect(mock.retryFailed).not.toHaveBeenCalled()
    expect(originalReportReasons(findings)).toEqual(['The original report depicts an identifiable real person.'])
    expect(originalReportReasons(findings.slice(1))).toEqual([])
  })

  it('resends the saved request after a lost submit response and keeps the received batch', async () => {
    mock.submit.mockRejectedValueOnce(new Error('connection timed out')).mockResolvedValueOnce({ batchId, requestId: payload.requestId, worldId: input.worldId })
    expect(await syncDreamcatcherWorldLab('test')).toEqual([{ requestId: 'observatory', status: 'retry-sync' }])
    expect(state.payload).toEqual(payload)
    expect(await syncDreamcatcherWorldLab('test')).toEqual([{ requestId: 'observatory', status: 'submitted' }])
    expect(mock.submit.mock.calls).toEqual([[payload], [payload]])
    expect(state.batchId).toBe(batchId)
    expect(mock.rpc.mock.calls.filter(([name]) => name === 'prepare_dreamcatcher_worldlab')).toHaveLength(1)
  })

  it('schedules a fresh batch for a single Explore option and does not loop if it happens again', async () => {
    const exploreInput = { ...input, exploreRules: 2 }
    const original = buildWorldLabRequest('observatory', exploreInput)
    const oneOptionBatch = (requestId: string) => {
      const videoId = 'vid_123456789000'
      const candidateId = original.targets[0].candidateId
      const folder = `https://cosmo-o1.oss-cn-hongkong.aliyuncs.com/putopia-explore/PROP-TEST/${videoId}/att_123456789000/`
      return { batchId, sessionId: `explore-r1-${requestId}`, requestId, status: 'partial', worldId: input.worldId,
        roundNumber: 1, descriptions: [], batchError: null, candidateIdByVideoId: { [videoId]: candidateId },
        videos: [{ candidateId, videoId, status: 'done', videoUrl: `${folder}video.mp4`, coverUrl: `${folder}original.png` }],
      }
    }
    mock.rpc.mockImplementation(async (name: string) => ({
      data: name === 'claim_dreamcatcher_worldlab' ? [{ id: 'observatory', lease: 'lease', input: exploreInput, state: structuredClone(state) }] : true,
      error: null,
    }))
    state = { payload: original, batchId }
    mock.getBatch.mockResolvedValueOnce(oneOptionBatch(original.requestId))
    expect(await syncDreamcatcherWorldLab('test')).toEqual([{ requestId: 'observatory', status: 'regenerating' }])
    expect(mock.rpc).toHaveBeenCalledWith('regenerate_dreamcatcher_worldlab', { p_request: 'observatory', p_lease: 'lease', p_batch: batchId })

    const requestId = `${original.requestId}-regenerate-1`
    state = { payload: { ...original, requestId }, batchId, regeneratedFrom: batchId }
    mock.getBatch.mockResolvedValueOnce(oneOptionBatch(requestId))
    expect(await syncDreamcatcherWorldLab('test')).toEqual([{ requestId: 'observatory', status: 'needs-attention' }])
    expect(mock.rpc.mock.calls.filter(([name]) => name === 'regenerate_dreamcatcher_worldlab')).toHaveLength(1)
    expect(mock.rpc.mock.calls.filter(([name]) => name === 'complete_dreamcatcher_worldlab')).toHaveLength(0)
  })

  it('replays a saved batch-stage retry and only archives validated candidate media', async () => {
    state = { payload, batchId }
    mock.getBatch.mockResolvedValueOnce({ batchId, sessionId, status: 'failed', requestId: payload.requestId,
      worldId: input.worldId, roundNumber: 1, descriptions: [], videos: [], candidateIdByVideoId: {}, batchError: { retryable: true },
    }).mockResolvedValueOnce({ batchId, sessionId, status: 'running', requestId: payload.requestId,
      worldId: input.worldId, roundNumber: 1, descriptions: [], videos: [], candidateIdByVideoId: {}, batchError: null,
    })
    mock.retryFailed.mockRejectedValueOnce(new Error('connection timed out')).mockResolvedValueOnce({ accepted: ['batch'] })
    await syncDreamcatcherWorldLab('test')
    await syncDreamcatcherWorldLab('test')
    const retryId = `${payload.requestId}-retry-1`
    expect(mock.retryFailed.mock.calls).toEqual([[batchId, retryId, undefined], [batchId, retryId, undefined]])

    const videos = payload.targets.slice(0, 2).map(({ candidateId }, index) => {
      const videoId = `vid_12345678900${index}`
      const folder = `https://cosmo-o1.oss-cn-hongkong.aliyuncs.com/putopia-explore/PROP-TEST/${videoId}/att_123456789000/`
      const coverExt = index === 0 ? 'png' : 'webp'
      return { candidateId, videoId, status: 'done', videoUrl: `${folder}video.mp4`, coverUrl: `${folder}original.${coverExt}` }
    })
    mock.getBatch.mockResolvedValueOnce({ batchId, sessionId, status: 'partial', requestId: payload.requestId,
      worldId: input.worldId, roundNumber: 1, descriptions: [], videos,
      candidateIdByVideoId: Object.fromEntries(videos.map(video => [video.videoId, video.candidateId])), batchError: null,
    })
    const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#e35205' } }).png().toBuffer()
    const frameBytes = 12 * 12 * 3
    const frames = Buffer.concat([Buffer.alloc(frameBytes, 35), Buffer.alloc(frameBytes, 180)])
    const animated = await sharp(frames, { raw: { width: 12, height: 24, channels: 3, pageHeight: 12 } })
      .webp({ delay: [100, 100], loop: 0 }).toBuffer()
    expect((await sharp(animated).metadata()).pages).toBe(2)
    const bodies = new Map([[videos[0].coverUrl, new Uint8Array(png)], [videos[1].coverUrl, new Uint8Array(animated)]])
    const mp4 = Uint8Array.from([0, 0, 0, 12, 102, 116, 121, 112, 0, 0, 0, 0])
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(bodies.get(url) ?? mp4)))
    mock.upload.mockResolvedValue({ error: null })
    expect(await syncDreamcatcherWorldLab('test')).toEqual([{ requestId: 'observatory', status: 'ready' }])
    expect(mock.upload.mock.calls.map(([path, data, options]) => [path, data.type, options.contentType]).sort()).toEqual(videos.flatMap(({ videoId }) => [
      [`worldlab/${videoId}/still.webp`, 'image/webp', 'image/webp'],
      [`worldlab/${videoId}/video.mp4`, 'video/mp4', 'video/mp4'],
    ]).sort())
    const coverSizes = [[320, 240], [12, 12]]
    for (const [index, video] of videos.entries()) {
      const cover = mock.upload.mock.calls.find(([path]) => path === `worldlab/${video.videoId}/still.webp`)?.[1] as Blob
      const metadata = await sharp(Buffer.from(await cover.arrayBuffer())).metadata()
      expect(metadata.format).toBe('webp')
      expect(metadata.pages ?? 1).toBe(1)
      expect([metadata.width, metadata.height]).toEqual(coverSizes[index])
    }
    const saved = mock.rpc.mock.calls.find(([name]) => name === 'complete_dreamcatcher_worldlab')?.[1]
    expect(saved).toMatchObject({ p_request: 'observatory', p_lease: 'lease', p_result: { sessionId, assets: videos.map((video, order) => ({
      assetId: video.videoId, candidateId: video.candidateId, order,
      processedUrl: `https://storage.example.com/worldlab/${video.videoId}/video.mp4`,
      posterUrl: `https://storage.example.com/worldlab/${video.videoId}/still.webp`,
    })) } })
  })

  it('requires an anonymous successful download with real image bytes for a cover', async () => {
    const source = {
      url: 'https://cosmo-o1.oss-cn-hongkong.aliyuncs.com/putopia-explore/PROP-TEST/vid_123456789000/att_123456789000/original.png',
      worldId: 'PROP-TEST', videoId: 'vid_123456789000', kind: 'cover' as const,
    }
    const fetchMedia = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(new Response('<html>Not an image</html>', { headers: { 'content-type': 'image/png' } }))
    vi.stubGlobal('fetch', fetchMedia)
    await expect(downloadWorldLabMedia(source)).rejects.toThrow('WorldLab media download failed')
    await expect(downloadWorldLabMedia(source)).rejects.toThrow('WorldLab media does not match its format')
    expect(fetchMedia).toHaveBeenCalledWith(source.url, expect.objectContaining({ credentials: 'omit', redirect: 'error' }))
  })

  it('rechecks the exact archived receipt and keeps unresolved candidates for provider review', async () => {
    const exploreInput = { ...input, exploreRules: 2 }
    const original = buildWorldLabRequest('observatory', exploreInput)
    const videos = original.targets.map(({ candidateId }, index) => {
      const videoId = `vid_12345678900${index}`
      const folder = `https://cosmo-o1.oss-cn-hongkong.aliyuncs.com/putopia-explore/PROP-TEST/${videoId}/att_123456789000/`
      return index === 1 ? { candidateId, videoId, status: 'needs_review', error: { code: 'SUBMISSION_UNKNOWN' } }
        : { candidateId, videoId, status: 'done', videoUrl: folder + 'video.mp4', coverUrl: folder + 'original.png' }
    })
    const receipt = { batchId, sessionId, requestId: original.requestId, worldId: input.worldId, roundNumber: 1, status: 'needs_review',
      descriptions: [], videos, candidateIdByVideoId: Object.fromEntries(videos.map(video => [video.videoId, video.candidateId])) }
    state = { payload: original, batchId, receipt }
    mock.rpc.mockImplementation(async (name: string) => ({
      data: name === 'claim_dreamcatcher_worldlab' ? [{ id: 'observatory', lease: 'lease', input: exploreInput, state }] : true, error: null,
    }))
    const png = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#101010' } }).png().toBuffer()
    const mp4 = Uint8Array.from([0, 0, 0, 12, 102, 116, 121, 112, 0, 0, 0, 0])
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(url.endsWith('.png') ? new Uint8Array(png) : mp4)))
    mock.upload.mockResolvedValue({ error: null })
    expect(await syncDreamcatcherWorldLab('test')).toEqual([{ requestId: 'observatory', status: 'ready' }])
    expect(mock.getBatch).not.toHaveBeenCalled()
    expect(mock.submit).not.toHaveBeenCalled()
    expect(mock.retryFailed).not.toHaveBeenCalled()
    expect(mock.upload).toHaveBeenCalledTimes(6)
    expect(mock.rpc).toHaveBeenCalledWith('complete_dreamcatcher_worldlab', expect.objectContaining({
      p_state: expect.objectContaining({ receipt }), p_result: { sessionId, assets: [0, 2, 3].map(index => expect.objectContaining({ candidateId: videos[index].candidateId })) },
    }))
  })

  it('replays only the operator-approved outage subset after a lost response', async () => {
    const videoIds = ['vid_000000000000', 'vid_000000000001']
    state = { payload, batchId, reviewPaused: true, retry: { sent: true }, outageRetry: { id: 'probe', videoIds, sent: false } }
    const videos = videoIds.map(videoId => ({ videoId, status: 'failed', retryable: true, waived: false,
      error: { code: 'VIDEO_TASK_FAILED', stage: 'video_poll', message: 'upstream_unavailable' } }))
    mock.getBatch.mockResolvedValue({ batchId, sessionId, requestId: payload.requestId, worldId: input.worldId,
      status: 'failed', roundNumber: 1, descriptions: [], videos, candidateIdByVideoId: {} })
    mock.retryFailed.mockRejectedValueOnce(new Error('lost')).mockResolvedValueOnce({ accepted: videoIds })
    expect((await syncDreamcatcherWorldLab('test'))[0].status).toBe('retry-sync')
    expect((await syncDreamcatcherWorldLab('test'))[0].status).toBe('retried')
    expect(mock.retryFailed.mock.calls).toEqual([[batchId, 'probe', videoIds], [batchId, 'probe', videoIds]])
    expect(state.outageRetry).toMatchObject({ sent: true })
    expect(mock.submit).not.toHaveBeenCalled()
  })

  it('pauses an empty opening review and never creates a fresh batch when an operator rechecks it', async () => {
    const exploreInput = { ...input, exploreRules: 2 }
    const original = buildWorldLabRequest('observatory', exploreInput)
    state = { payload: original, batchId }
    mock.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
      if (name === 'claim_dreamcatcher_worldlab') return { data: [{ id: 'observatory', lease: 'lease', input: exploreInput, state: structuredClone(state) }], error: null }
      if (name === 'pause_dreamcatcher_worldlab_review') {
        state = { ...(args.p_state as Record<string, unknown>), reviewPaused: true }
        return { data: true, error: null }
      }
      throw new Error(`Unexpected RPC: ${name}`)
    })
    const receipt = { batchId, sessionId, requestId: original.requestId, worldId: input.worldId, roundNumber: 1,
      descriptions: [], videos: [], candidateIdByVideoId: {} }
    mock.getBatch.mockResolvedValueOnce({ ...receipt, status: 'needs_review' })
      .mockResolvedValueOnce({ ...receipt, status: 'failed', batchError: { retryable: true } })
    expect(await syncDreamcatcherWorldLab('test')).toEqual([{ requestId: 'observatory', status: 'review-paused' }])
    expect(await syncDreamcatcherWorldLab('test')).toEqual([{ requestId: 'observatory', status: 'review-paused' }])
    expect(mock.getBatch.mock.calls).toEqual([[batchId], [batchId]])
    expect(mock.submit).not.toHaveBeenCalled()
    expect(mock.retryFailed).not.toHaveBeenCalled()
    expect(mock.upload).not.toHaveBeenCalled()
  })
})
