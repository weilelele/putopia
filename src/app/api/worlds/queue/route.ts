import { readParallaxQueue } from '@/lib/dreamcatchers'
import { getRequestUser } from '@/lib/request-auth'

const headers = { 'Cache-Control': 'private, no-store' }

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const offset = Number(params.get('offset') ?? 0)
  const version = params.get('version')
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 2_147_483_647 || (offset > 0 && !/^[a-f0-9]{32,64}$/.test(version ?? ''))) {
    return Response.json(null, { status: 400, headers })
  }
  try {
    if (offset > 0) {
      const snapshot = await readParallaxQueue(null, null, offset, version)
      return Response.json(snapshot?.queue ?? null, { headers })
    }
    const { data, error } = await getRequestUser()
    if (error && error.name !== 'AuthSessionMissingError') throw error
    const snapshot = await readParallaxQueue(data.user?.id ?? null)
    return Response.json(snapshot, { headers })
  } catch {
    return Response.json(null, { status: 503, headers })
  }
}
