import 'server-only'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { WorldLabBatch, WorldLabRequest } from './dreamcatcher-worldlab-model'

export const WORLDLAB_MCP_URL = 'https://putopia-worldlab.multiverseco.org/mcp'
const CALL_TIMEOUT_MS = 8_000

export class WorldLabToolError extends Error {
  constructor(readonly code: string) { super(`WorldLab ${code}`) }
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
    if (answer.isError) {
      const code = typeof data?.code === 'string' && /^[A-Z_]+$/.test(data.code) ? data.code : 'INVALID_TOOL_RESPONSE'
      throw new WorldLabToolError(code)
    }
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
