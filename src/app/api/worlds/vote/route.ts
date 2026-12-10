import { getExploreVoteDialog } from '@/lib/actions/signal-tasks'

const headers = { 'Cache-Control': 'private, no-store' }

export async function GET(request: Request) {
  const taskId = new URL(request.url).searchParams.get('taskId')
  try {
    return Response.json(taskId ? await getExploreVoteDialog(taskId) : null, { headers })
  } catch {
    return Response.json(null, { status: 503, headers })
  }
}
