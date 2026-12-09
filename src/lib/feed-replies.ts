import type { FeedEntry } from './voyager-feed'

export type FeedReplyThread = { entry: FeedEntry; replies: FeedReplyThread[] }
const newestFirst = (a: FeedEntry, b: FeedEntry) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id)

/** Read only the ancestors needed by this cursor page, without moving its cursor. */
export async function loadFeedReplyContext(
  entries: FeedEntry[],
  read: (ids: string[]) => Promise<FeedEntry[]>,
): Promise<FeedEntry[]> {
  const seen = new Set(entries.map(entry => entry.id))
  const context: FeedEntry[] = []
  let frontier = entries
  while (frontier.length) {
    const wanted = new Map<string, string>()
    for (const entry of frontier) {
      if (entry.parent_id && entry.reply_to_id && !seen.has(entry.reply_to_id)) wanted.set(entry.reply_to_id, entry.parent_id)
    }
    if (!wanted.size) break
    for (const id of wanted.keys()) seen.add(id)
    // Same-post filtering is also enforced by the caller's database query.
    frontier = (await read([...wanted.keys()])).filter(entry => wanted.get(entry.id) === entry.parent_id)
    context.push(...frontier)
  }
  return context
}

/** Match Intel: newest root comments, chronological replies, one visual indent. */
export function groupFeedReplies(entries: FeedEntry[], context: FeedEntry[] = []): FeedReplyThread[] {
  // A row reached by LOAD MORE replaces its contextual copy, never duplicates it.
  const byId = new Map([...retainFeedReplyContext(entries, context), ...entries].map(entry => [entry.id, entry]))
  const parents = new Map<string, string>()
  for (const entry of byId.values()) {
    const target = entry.reply_to_id ? byId.get(entry.reply_to_id) : undefined
    if (target && target.id !== entry.id && entry.parent_id && target.parent_id === entry.parent_id) parents.set(entry.id, target.id)
  }
  // Defensive against malformed historical references: keep every row visible.
  for (const entry of byId.values()) {
    const path = new Set([entry.id])
    let current = entry.id
    while (parents.has(current)) {
      const next = parents.get(current)!
      if (path.has(next)) { parents.delete(current); break }
      path.add(next)
      current = next
    }
  }
  const nodes = new Map([...byId.values()].map(entry => [entry.id, { entry, replies: [] } as FeedReplyThread]))
  const roots: FeedReplyThread[] = []
  for (const node of nodes.values()) {
    const parent = parents.get(node.entry.id)
    if (parent) nodes.get(parent)!.replies.push(node)
    else roots.push(node)
  }
  for (const node of nodes.values()) node.replies.sort((a, b) => newestFirst(b.entry, a.entry))
  return roots.sort((a, b) => newestFirst(a.entry, b.entry))
}

/** Retain only context that still connects a loaded row to its ancestors. */
export function retainFeedReplyContext(entries: FeedEntry[], context: FeedEntry[]): FeedEntry[] {
  const byId = new Map(context.map(entry => [entry.id, entry]))
  const seen = new Set(entries.map(entry => entry.id))
  const kept: FeedEntry[] = []
  for (const entry of entries) {
    let current = entry
    while (current.reply_to_id && !seen.has(current.reply_to_id)) {
      const parent = byId.get(current.reply_to_id)
      if (!parent || parent.parent_id !== entry.parent_id) break
      seen.add(parent.id)
      kept.push(parent)
      current = parent
    }
  }
  return kept
}
