import type { Intel } from '@/types/database'
import { intelStillImage } from './intel-media'
export type DashboardUpdate = { id: string; occurredAt: string; category: string; title: string; description?: string; image?: string | null; href: string; locked?: boolean; images?: string[]; authorName?: string; authorAvatar?: string | null; entityKey?: string }
export type DashboardEvent = { id: string; kind: string; title: string; description: string; href: string; action: string; image?: string; images?: string[]; voteTaskId?: string; endsAt?: string | null; openedAt?: string }
const UPDATE_CATEGORIES = new Set(['Intel', 'Voyager activated', 'Established world', 'Device update'])
const UPDATE_CAPS = new Map([['Voyager activated', 2], ['Established world', 3]])
const VOYAGER_UPDATE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

/** Project a server-only cached source for the current viewer, without mutating it. */
export function dashboardIntelUpdate(item: Pick<Intel, 'id' | 'timestamp' | 'title' | 'content' | 'images' | 'classified' | 'publisher_name'> & Partial<Pick<Intel, 'video_poster_url'>>, avatar: string | null, canSeeClassified: boolean): DashboardUpdate {
  const locked = item.classified && !canSeeClassified
  return { id: `intel-${item.id}`, occurredAt: item.timestamp, category: 'Intel', title: item.title,
    description: locked ? undefined : item.content.slice(0, 180), image: locked ? null : intelStillImage(item),
    images: locked ? undefined : item.images, authorName: locked ? undefined : item.publisher_name ?? 'Multiverse Collective',
    authorAvatar: locked ? null : avatar, href: `/intel/${encodeURIComponent(item.id)}`, locked }
}

/** Apply the approved Dashboard pool rules, then keep the eight newest entries. */
export function latestUpdates(updates: DashboardUpdate[], now = Date.now()): DashboardUpdate[] {
  const counts = new Map<string, number>()
  const entities = new Set<string>()
  const result: DashboardUpdate[] = []
  const content = [...new Map(updates.map(item => [item.id, item])).values()]
    .filter(item => UPDATE_CATEGORIES.has(item.category) && Number.isFinite(Date.parse(item.occurredAt)))
    .sort((a,b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || a.id.localeCompare(b.id))

  for (const item of content) {
    if (item.category === 'Voyager activated' && now - Date.parse(item.occurredAt) > VOYAGER_UPDATE_WINDOW_MS) continue
    if (item.entityKey && entities.has(item.entityKey)) continue
    const cap = UPDATE_CAPS.get(item.category)
    const count = counts.get(item.category) ?? 0
    if (cap !== undefined && count >= cap) continue

    result.push({
      ...item,
      description: item.locked ? undefined : item.description,
      image: item.locked ? null : item.image,
      images: item.locked ? undefined : item.images,
      authorName: item.locked ? undefined : item.authorName,
      authorAvatar: item.locked ? null : item.authorAvatar,
    })
    counts.set(item.category, count + 1)
    if (item.entityKey) entities.add(item.entityKey)
    if (result.length === 8) break
  }
  return result
}
export type OpenTuningWorld = { id: string; name: string; openedAt: string; taskId?: string; round?: number; endsAt?: string | null }
type PublicWorldVote = OpenTuningWorld & { taskId: string; endsAt: string }

/** The public rail shows one current Explore ballot per world. */
export function latestDashboardWorldVotes(worlds: OpenTuningWorld[], now: number) {
  const byWorld = new Map<string, PublicWorldVote>()
  const open = worlds.filter((world): world is PublicWorldVote =>
    !!world.taskId && !!world.endsAt && Date.parse(world.openedAt) <= now && Date.parse(world.endsAt) > now)
  open.sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt) || a.taskId.localeCompare(b.taskId))
  for (const world of open) {
    if (!byWorld.has(world.id)) byWorld.set(world.id, world)
    if (byWorld.size === 5) break
  }
  return [...byWorld.values()]
}
