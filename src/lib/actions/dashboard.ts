'use server'
import { cache } from 'react'
import { getDashboardStats } from './dashboard-stats'
import { readDashboardCovers } from '@/lib/dashboard-covers'
import { readDashboardUpdates } from '@/lib/dashboard-updates'
import { readDashboardDispatch } from '@/lib/dashboard-dispatch'
import { getRequestIdentity } from '@/lib/request-auth'
import { latestDashboardWorldVotes, latestUpdates, type DashboardEvent } from '@/lib/dashboard-model'

const identity = cache(async () => {
  const { data: { user }, profile } = await getRequestIdentity()
  const role = profile?.role ?? 'guest'
  return {
    user, role,
    voyager: user ? { role, name: profile?.display_name ?? 'Voyager', avatarUrl: profile?.avatar_url ?? null, awaitingYou: null as number | null, deviceDays: 0 } : null,
    guest: !user,
  }
})

export async function getDashboardIdentity() {
  const { user, voyager, guest } = await identity()
  return { viewerId: user?.id ?? null, voyager, guest }
}

export async function getDashboardOverview() {
  try { return { stats: await getDashboardStats(), errors: [] as string[] } }
  catch { return { stats: null, errors: ['Statistics'] } }
}

export async function getDashboardUpdates() {
  try {
    const feed = await readDashboardUpdates(identity().then(({ role }) => role === 'voyager' || role === 'architect'))
    return { updates: latestUpdates(feed.updates), errors: feed.incomplete ? ['Updates'] : [] }
  } catch { return { updates: [], errors: ['Updates'] } }
}

export async function getDashboardEvents() {
  const viewer = identity().then(({ user, role }) => user ? { id: user.id, role } : null)
  const errors: string[] = []
  const dispatch = await readDashboardDispatch(viewer).catch(() => {
    errors.push('Signal Dispatch')
    return null
  })
  const worlds = latestDashboardWorldVotes(dispatch?.openWorlds ?? [], Date.now())
  const covers = await readDashboardCovers(worlds.map(world => world.taskId)).catch(() => {
    errors.push('Event images')
    return new Map<string, string[]>()
  })
  const events: DashboardEvent[] = worlds.map(world => {
    const images = covers.get(world.taskId)
    return {
      id: `vote-${world.taskId}`, kind: 'Explore vote', title: world.name,
      description: world.round ? `Round ${world.round}` : 'Community voting is open.',
      href: `/worlds?vote=${encodeURIComponent(world.taskId)}`, action: 'View and vote',
      image: images?.[0], images, voteTaskId: world.taskId, endsAt: world.endsAt, openedAt: world.openedAt,
    }
  })
  return { events, awaitingYou: dispatch?.awaitingExploreVotes ?? null, errors }
}

/** Complete snapshot retained for offline consumers; the route streams each section. */
export async function getDashboard() {
  const [viewer, overview, feed, participation] = await Promise.all([
    getDashboardIdentity(), getDashboardOverview(), getDashboardUpdates(), getDashboardEvents(),
  ])
  return {
    ...viewer,
    voyager: viewer.voyager ? { ...viewer.voyager, awaitingYou: participation.awaitingYou } : null,
    stats: overview.stats, updates: feed.updates, events: participation.events,
    errors: [...overview.errors, ...feed.errors, ...participation.errors],
    fetchedAt: new Date().toISOString(),
  }
}
