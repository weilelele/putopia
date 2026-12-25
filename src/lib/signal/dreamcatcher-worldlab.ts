import 'server-only'
import { createAdminClient } from '@/lib/supabase/server'
import {
  assertWorldLabBatch, buildWorldLabRequest, planWorldLabResult, WORLDLAB_BATCH_ID,
  type RoundInput, type WorldLabBatch, type WorldLabRequest,
} from './dreamcatcher-worldlab-model'
import { downloadWorldLabMedia, makeWorldLabStill, type WorldLabMediaSource } from './dreamcatcher-worldlab-media'
import { connectWorldLab, WorldLabToolError } from './worldlab-client'

const TERMINAL_ERRORS = new Set(['INVALID_ARGUMENT', 'REFERENCE_NOT_AVAILABLE', 'REQUEST_CONFLICT', 'RETRY_CONFLICT', 'INVALID_TOOL_RESPONSE', 'INVALID_BATCH_RESPONSE'])

type State = {
  payload?: WorldLabRequest
  batchId?: string
  retry?: { id: string; videoIds?: string[]; sent?: boolean }
  receipt?: WorldLabBatch
  regeneratedFrom?: string
  reviewPaused?: boolean
  outageRetry?: { id: string; videoIds: string[]; sent: boolean }
}
type Work = { id: string; lease: string; input: RoundInput; state: State }
type WorldLabClient = Awaited<ReturnType<typeof connectWorldLab>>
type SignalBucket = ReturnType<ReturnType<typeof createAdminClient>['storage']['from']>
type Candidate = Extract<ReturnType<typeof planWorldLabResult>, { status: 'ready' }>['videos'][number]

async function archiveFile(bucket: SignalBucket, basePath: string, source: WorldLabMediaSource) {
  const downloaded = await downloadWorldLabMedia(source)
  const { data, extension, contentType } = source.kind === 'cover' ? await makeWorldLabStill(downloaded.data) : downloaded
  const path = `${basePath}.${extension}`
  const { error } = await bucket.upload(path, data, { contentType, upsert: true, cacheControl: '31536000' })
  if (error) throw new Error('Could not archive WorldLab media')
  return { path, url: bucket.getPublicUrl(path).data.publicUrl }
}

async function archiveCandidate(bucket: SignalBucket, worldId: string, candidate: Candidate, order: number) {
  const identity = { worldId, videoId: candidate.videoId }
  const root = `worldlab/${candidate.videoId}`
  const [video, cover] = await Promise.all([
    archiveFile(bucket, `${root}/video`, { ...identity, url: candidate.videoUrl, kind: 'video' }),
    archiveFile(bucket, `${root}/still`, { ...identity, url: candidate.coverUrl, kind: 'cover' }),
  ])
  return {
    assetId: candidate.videoId, candidateId: candidate.candidateId, media: 'video', url: candidate.videoUrl,
    processedUrl: video.url, processedPath: video.path, posterUrl: cover.url, order,
  }
}

export async function syncDreamcatcherWorldLab(token: string) {
  const admin = createAdminClient()
  // WorldLab's new migration is deployed separately from the generated Database types.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = admin as any
  const { data, error } = await db.rpc('claim_dreamcatcher_worldlab', { p_limit: 4 })
  if (error) throw new Error('WorldLab request claim unavailable')
  const work = (data ?? []) as Work[]
  if (!work.length) return []

  async function save(job: Work, status: 'running' | 'failed' | null, message: string | null = null, available: string | null = null) {
    const { data, error } = await db.rpc('save_dreamcatcher_worldlab', {
      p_request: job.id, p_lease: job.lease, p_state: job.state, p_status: status, p_error: message, p_available: available,
    })
    if (error) throw new Error('WorldLab request update failed')
    return !!data
  }

  async function release(job: Work, status: 'running' | 'failed', message: string | null, delay: number | null) {
    return save(job, status, message, delay === null ? 'infinity' : new Date(Date.now() + delay).toISOString())
  }

  async function pauseForReview(job: Work) {
    const { data, error } = await db.rpc('pause_dreamcatcher_worldlab_review', {
      p_request: job.id, p_lease: job.lease, p_state: job.state,
    })
    if (error) throw new Error('Could not pause WorldLab batch for review')
    return data ? 'review-paused' : 'superseded'
  }

  async function prepare(job: Work) {
    let prior = []
    if (job.input.roundNumber > 1) {
      let query = db.from('dreamcatcher_generation_requests')
        .select('result,dreamcatcher_rounds!inner(world_id,round_number)')
        .eq('dreamcatcher_rounds.world_id', job.input.worldId).eq('dreamcatcher_rounds.round_number', job.input.roundNumber - 1)
      if (job.input.exploreCycle !== undefined) query = query.eq('dreamcatcher_rounds.explore_cycle', job.input.exploreCycle)
      const { data, error } = await query.maybeSingle()
      if (error) throw new Error('Could not read prior WorldLab round')
      prior = data?.result?.assets ?? []
    }
    const payload = buildWorldLabRequest(job.id, job.input, prior)
    const { data, error } = await db.rpc('prepare_dreamcatcher_worldlab', { p_request: job.id, p_lease: job.lease, p_payload: payload })
    if (error) throw new Error('Could not save WorldLab request')
    if (!data) return null
    job.state.payload = payload
    return payload
  }

  async function processJob(job: Work, client: WorldLabClient) {
    const payload = job.state.payload ?? await prepare(job)
    if (!payload) return 'superseded'
    if (!job.state.batchId) {
      const accepted = await client.submit(payload)
      if (!WORLDLAB_BATCH_ID.test(accepted.batchId) || accepted.requestId !== payload.requestId || accepted.worldId !== payload.worldId) {
        throw new WorldLabToolError('INVALID_TOOL_RESPONSE')
      }
      job.state.batchId = accepted.batchId
      return await release(job, 'running', null, 25_000) ? 'submitted' : 'superseded'
    }

    const batchId = job.state.batchId
    const planBatch = (batch: WorldLabBatch) => {
      try {
        assertWorldLabBatch(batch, payload, batchId)
      } catch {
        throw new WorldLabToolError('INVALID_BATCH_RESPONSE')
      }
      return planWorldLabResult(batch, payload, !!job.state.retry?.sent, job.input.exploreRules === 2)
    }

    // A recheck can archive an already received opening ballot. Keep the exact
    // reviewed receipt and leave its unfinished candidates with WorldLab.
    const savedReview = !job.state.reviewPaused && job.state.receipt?.status === 'needs_review' ? job.state.receipt : undefined
    const savedPlan = savedReview && planBatch(savedReview)
    const batch = savedReview && savedPlan?.status === 'ready' ? savedReview : await client.getBatch(batchId)
    const plan = batch === savedReview && savedPlan ? savedPlan : planBatch(batch)
    if (plan.status !== 'poll') job.state.receipt = batch
    // A normal recheck is read-only. Only an explicit recovery request can
    // spend another retry, using the saved id and exact same subset on replay.
    const recovery = job.state.outageRetry
    if (job.state.reviewPaused && recovery && !recovery.sent && batch.status === 'failed') {
      const eligible = new Set(batch.videos.filter(v => v.status === 'failed' && v.retryable && !v.waived
        && v.error?.code === 'VIDEO_TASK_FAILED' && v.error.stage === 'video_poll'
        && v.error.message?.includes('upstream_unavailable')).map(v => v.videoId))
      if (recovery.videoIds.length < 2 || !recovery.videoIds.every(id => eligible.has(id))) return pauseForReview(job)
      await client.retryFailed(batchId, recovery.id, recovery.videoIds)
      recovery.sent = true
      return await release(job, 'running', null, 25_000) ? 'retried' : 'superseded'
    }
    if (recovery && (plan.status === 'poll' || plan.status === 'ready')) recovery.sent = true
    if (plan.status === 'pause-for-review' || (job.state.reviewPaused && plan.status !== 'ready' && plan.status !== 'poll')) {
      return pauseForReview(job)
    }
    if (job.state.reviewPaused && plan.status === 'poll') return await release(job, 'running', null, 25_000) ? 'generating' : 'superseded'
    if (plan.status === 'blocked') return await release(job, 'failed', plan.error, null) ? 'needs-attention' : 'superseded'
    if (plan.status === 'regenerate') {
      if (job.state.regeneratedFrom) {
        return await release(job, 'failed', 'Explore needs two playable candidates after regeneration', null) ? 'needs-attention' : 'superseded'
      }
      const { data, error } = await db.rpc('regenerate_dreamcatcher_worldlab', { p_request: job.id, p_lease: job.lease, p_batch: batchId })
      if (error) throw new Error('Could not restart WorldLab opening batch')
      return data ? 'regenerating' : 'superseded'
    }

    // Save the exact retry call before sending it. Replay only that call after a lost response.
    if (plan.status === 'retry' && !job.state.retry) {
      job.state.retry = { id: `${payload.requestId}-retry-1`, videoIds: plan.videoIds }
      if (!await save(job, null)) return 'superseded'
    }
    const retry = job.state.retry
    if (retry && !retry.sent && plan.status !== 'ready') {
      await client.retryFailed(batchId, retry.id, retry.videoIds)
      retry.sent = true
      return await release(job, 'running', null, 25_000) ? 'retried' : 'superseded'
    }
    if (plan.status !== 'ready') return await release(job, 'running', null, 25_000) ? 'generating' : 'superseded'

    const bucket = admin.storage.from('signal-assets')
    const uploads = plan.videos.map((video, order) => archiveCandidate(bucket, payload.worldId, video, order))
    const assets = batch.status === 'needs_review'
      ? (await Promise.allSettled(uploads)).flatMap(upload => upload.status === 'fulfilled' ? [upload.value] : [])
      : await Promise.all(uploads)
    if (assets.length < 2) return pauseForReview(job)
    const { data, error } = await db.rpc('complete_dreamcatcher_worldlab', {
      p_request: job.id,
      p_lease: job.lease,
      p_state: job.state.reviewPaused ? { ...job.state, reviewPaused: false } : job.state,
      p_result: { sessionId: batch.sessionId, assets },
    })
    if (error) throw new Error('Could not publish WorldLab candidate receipt')
    return data ? 'ready' : 'superseded'
  }

  const client = await connectWorldLab(token).catch(() => null)
  if (!client) {
    return Promise.all(work.map(async job => {
      await release(job, 'failed', 'WorldLab connection unavailable', 60_000)
      return { requestId: job.id, status: 'retry-sync' }
    }))
  }
  try {
    return await Promise.all(work.map(async job => {
      try {
        return { requestId: job.id, status: await processJob(job, client) }
      } catch (error) {
        if (error instanceof WorldLabToolError && error.code === 'INPUT_REJECTED') {
          const { data, error: rejectionError } = await db.rpc('reject_dreamcatcher_worldlab_input', {
            p_request: job.id, p_lease: job.lease, p_findings: error.findings,
          })
          if (rejectionError) throw new Error('Could not record WorldLab input review')
          return { requestId: job.id, status: data ? 'input-rejected' : 'superseded' }
        }
        const terminal = error instanceof WorldLabToolError && TERMINAL_ERRORS.has(error.code)
        const message = error instanceof WorldLabToolError ? error.message : 'WorldLab sync or archive failed'
        await release(job, 'failed', message, terminal ? null : 60_000)
        return { requestId: job.id, status: terminal ? 'needs-attention' : 'retry-sync' }
      }
    }))
  } finally {
    await client.close()
  }
}
