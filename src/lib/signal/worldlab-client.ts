import 'server-only'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { WorldLabBatch, WorldLabRequest } from './dreamcatcher-worldlab-model'
import { readInputReviewFindings, type InputReviewFinding } from '@/lib/observation-input-review'

export const WORLDLAB_MCP_URL = 'https://putopia-worldlab.multiverseco.org/mcp'
const CALL_TIMEOUT_MS = 12_000

export class WorldLabToolError extends Error {
  constructor(readonly code: string, readonly findings: InputReviewFinding[] = []) { super(`WorldLab ${code}`) }
}

function toolError(data: Record<string, unknown> | undefined, content: unknown) {
  let details = data
  if (typeof details?.code !== 'string' && Array.isArray(content)) {
    for (const item of content) {
      if (!item || item.type !== 'text' || typeof item.text !== 'string') continue
      try {
        const parsed = JSON.parse(item.text) as Record<string, unknown> | null
        if (typeof parsed?.code === 'string') { details = parsed; break }
      } catch { /* Unstructured tool errors have no machine-readable code. */ }
    }
  }
  const code = typeof details?.code === 'string' && /^[A-Z_]+$/.test(details.code) ? details.code : 'INVALID_TOOL_RESPONSE'
  return new WorldLabToolError(code, code === 'INPUT_REJECTED' ? readInputReviewFindings(details?.details) : [])
}

export async function connectWorldLab(token: string) {
  const client = new Client({ name: 'putopia-dreamcatcher', version: '1.0.0' })
  const transport = new StreamableHTTPClientTransport(new URL(WORLDLAB_MCP_URL), {
    requestInit: { headers: { Authorization: `Bearer ${token}` }, redirect: 'error' },
    fetch: (input, init) => {
      const timeout = AbortSignal.timeout(CALL_TIMEOUT_MS)
      const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout
      return fetch(input, { ...init, cache: 'no-store', redirect: 'error', signal })
    },
  })
  try {
    await client.connect(transport, { timeout: CALL_TIMEOUT_MS })
  } catch (error) {
    await client.close().catch(() => undefined)
    throw error
  }

  async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const answer = await client.callTool({ name, arguments: args }, undefined, { timeout: CALL_TIMEOUT_MS })
    const data = 'structuredContent' in answer ? answer.structuredContent as Record<string, unknown> | undefined : undefined
    if (answer.isError) throw toolError(data, answer.content)
    if (!data) throw new WorldLabToolError('INVALID_TOOL_RESPONSE')
    return data as T
  }

  return {
    submit: (payload: WorldLabRequest) => call<{ batchId: string; requestId: string; worldId: string }>('explore_submit_round', payload),
    getBatch: (batchId: string) => call<WorldLabBatch>('explore_get_batch', { batchId }),
    retryFailed: (batchId: string, retryRequestId: string, videoIds?: string[]) =>
      call<{ accepted: string[] }>('explore_retry_failed', { batchId, retryRequestId, ...(videoIds ? { videoIds } : {}) }),
    async close() {
      await transport.terminateSession().catch(() => undefined)
      await client.close().catch(() => undefined)
    },
  }
}
