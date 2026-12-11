import { getRequestUser } from '@/lib/request-auth'
import { worldObservationHref } from '@/lib/worlds-navigation'

function returnTo(location: string) {
  return new Response(null, { status: 307, headers: { Location: location, 'Cache-Control': 'private, no-store' } })
}

export async function GET(request: Request) {
  const worldId = new URL(request.url).searchParams.get('observation')
  if (!worldId || worldId.length > 160) return returnTo('/worlds')

  const observation = worldObservationHref(worldId)
  const { data: { user } } = await getRequestUser()
  return returnTo(user && !user.is_anonymous ? observation : `/login?redirect=${encodeURIComponent(observation)}`)
}
