'use server'

import { isRetiredChatSubject } from '@/lib/retired-chat'
import { isAntennaThread, validObservationImages } from '@/lib/antenna-guide'
import { revalidatePath } from 'next/cache'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { after } from 'next/server'
import { notifyArchitectReply } from '@/lib/architect-reply-notifications'
import type { Comment, CommentSubjectType, ImpersonatableProfile } from '@/types/database'
import { withoutHiddenComments } from '@/lib/moderation'
import { getAllNpcIdentities, requireNpcArchitect } from '@/lib/npc-repository'

// Path to revalidate when a thread changes.
function subjectPath(type: CommentSubjectType, id: string): string | null {
  if (type === 'antenna') return '/a'
  if (type === 'dreamcatcher') return '/worlds/live'
  if (type === 'device') return '/devices'
  if (type === 'device_batch') return `/devices/batches/${id}/discussion`
  if (type === 'intel')  return `/intel/${id}`
  if (type === 'world')  return `/worlds/${id}`
  return null
}

// ─── Read ─────────────────────────────────────────────────────────────────────

export async function getComments(
  subjectType: CommentSubjectType,
  subjectId: string,
): Promise<Comment[]> {
  if (isRetiredChatSubject(subjectType)) return []
  if (subjectType === 'antenna' && !isAntennaThread(subjectId)) return []
  const admin = createAdminClient()
  const { data, error } = await (admin.from('comments' as never) as ReturnType<typeof admin.from>)
    .select('id, created_at, subject_type, subject_id, author_id, author_name, author_avatar_url, body, is_visible, parent_id, image_paths')
    .eq('subject_type', subjectType)
    .eq('subject_id', subjectId)
    .eq('is_visible', true)
    .order('created_at', { ascending: true })
    .limit(400)
  if (error && subjectType === 'antenna') throw new Error('Observation log unavailable.')

  const comments = await withoutHiddenComments((data ?? []) as Comment[])
  if (comments.length === 0) return comments

  // Enrich with each author's CURRENT profile so avatars/names stay live, and
  // gate the avatar by role: applicants render initials; voyagers/architects
  // show their custom avatar. Deleted profiles keep the denormalized snapshot.
  // NOTE: for impersonated comments author_id is the impersonated member, so the
  // public thread naturally renders that member's live profile — the real
  // architect (posted_by_id) is never selected into this payload.
  const authorIds = [...new Set(comments.map((c) => c.author_id).filter(Boolean))] as string[]
  if (authorIds.length === 0) return comments

  const { data: profiles } = await admin
    .from('voyager_profiles')
    .select('id, display_name, avatar_url, role')
    .in('id', authorIds)

  const byId = new Map((profiles ?? []).map((p) => [p.id, p]))
  return comments.map((c) => {
    const p = c.author_id ? byId.get(c.author_id) : null
    if (!p) return c
    const showAvatar = p.role === 'voyager' || p.role === 'architect'
    return {
      ...c,
      author_name:       p.display_name ?? c.author_name,
      author_avatar_url: showAvatar ? (p.avatar_url ?? null) : null,
    }
  })
}

// Every NPC profile a human architect may post as. Device allocation is an
// inventory concern and does not limit editorial/comment identities.
export async function listImpersonatableProfiles(
  subjectType: CommentSubjectType,
): Promise<ImpersonatableProfile[]> {
  if (subjectType === 'dreamcatcher' || subjectType === 'antenna') return []
  try {
    await requireNpcArchitect()
    const identities = await getAllNpcIdentities()
    return identities.map((identity) => ({
      id: identity.id,
      display_name: identity.display_name,
      avatar_url: identity.avatar_url,
      role: identity.role,
      account_kind: 'npc',
    }))
  } catch {
    return []
  }
}

// Bulk comment counts for a list of subjects of the same type.
// Returns { [subjectId]: count } — missing keys mean 0 comments.
export async function getCommentCountsBulk(
  subjectType: CommentSubjectType,
  subjectIds: string[],
): Promise<Record<string, number>> {
  if (!subjectIds.length) return {}
  if (isRetiredChatSubject(subjectType)) return {}
  const admin = createAdminClient()
  const { data, error } = await (admin.from('comments' as never) as ReturnType<typeof admin.from>)
    .select('subject_id')
    .eq('subject_type', subjectType)
    .in('subject_id', subjectIds)
    .eq('is_visible', true)
  if (error) throw new Error('Comment counts could not be loaded.')
  const counts: Record<string, number> = {}
  for (const row of (data ?? []) as { subject_id: string }[]) {
    counts[row.subject_id] = (counts[row.subject_id] ?? 0) + 1
  }
  return counts
}

// ─── Write ────────────────────────────────────────────────────────────────────

export async function postComment(
  subjectType: CommentSubjectType,
  subjectId: string,
  body: string,
  opts?: { parentId?: string | null; asProfileId?: string | null; subjectTitle?: string; imagePaths?: string[] },
): Promise<{ error: string | null; data: Comment | null }> {
  if (isRetiredChatSubject(subjectType)) return { error: 'This chat has closed. Existing records are preserved.', data: null }
  if (subjectType === 'antenna' && !isAntennaThread(subjectId)) return { error: 'Unknown Antenna file.', data: null }
  const text = body.trim()
  if (!text) return { error: 'Empty comment', data: null }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated', data: null }

  // The caller's own profile (also gates whether impersonation is allowed).
  const { data: caller } = await supabase
    .from('voyager_profiles')
    .select('display_name, avatar_url, role, account_kind')
    .eq('id', user.id)
    .single()

  // Resolve the effective author. By default it's the caller. An architect may
  // post as an NPC — in that case author_* point at the managed identity and
  // posted_by_id records the real architect for audit.
  if (subjectType === 'antenna') {
    if (!caller || caller.account_kind === 'npc' || opts?.asProfileId) {
      return { error: 'Share your own observation from your member account.', data: null }
    }
    if (!validObservationImages(opts?.imagePaths ?? [], process.env.NEXT_PUBLIC_SUPABASE_URL, user.id)) {
      return { error: 'Please attach your own uploaded photos.', data: null }
    }
  }
  let authorId = user.id
  let authorName = caller?.display_name ?? 'Voyager'
  let authorAvatar = (caller?.role === 'voyager' || caller?.role === 'architect') ? (caller?.avatar_url ?? null) : null
  let postedById: string | null = null

  const admin = createAdminClient()

  if (opts?.asProfileId && opts.asProfileId !== user.id) {
    if (caller?.role !== 'architect' || caller.account_kind === 'npc') {
      return { error: 'Only architects may post as another identity', data: null }
    }
    const { data: target } = await admin
      .from('voyager_profiles')
      .select('id, display_name, avatar_url, role, account_kind')
      .eq('id', opts.asProfileId)
      .eq('account_kind', 'npc')
      .maybeSingle()
    if (!target) {
      return { error: 'Only NPC identities can be selected for comments.', data: null }
    }
    authorId = target.id
    authorName = target.display_name
    authorAvatar = target.avatar_url ?? null
    postedById = user.id
  }

  // Validate parent (if replying): must belong to the same thread.
  let parentId: string | null = null
  if (opts?.parentId) {
    const { data: parent } = await (admin.from('comments' as never) as ReturnType<typeof admin.from>)
      .select('id, subject_type, subject_id')
      .eq('id', opts.parentId)
      .single()
    const p = parent as { id: string; subject_type: CommentSubjectType; subject_id: string } | null
    if (!p || p.subject_type !== subjectType || p.subject_id !== subjectId) {
      return { error: 'Invalid reply target', data: null }
    }
    parentId = p.id
  }

  const { data, error } = await (admin.from('comments' as never) as ReturnType<typeof admin.from>)
    .insert({
      subject_type:      subjectType,
      subject_id:        subjectId,
      author_id:         authorId,
      author_name:       authorName,
      author_avatar_url: authorAvatar,
      body:              text.slice(0, 2000),
      parent_id:         parentId,
      posted_by_id:      postedById,
      image_paths:       (opts?.imagePaths ?? []).slice(0, 3),
    })
    .select('id, created_at, subject_type, subject_id, author_id, author_name, author_avatar_url, body, is_visible, parent_id, image_paths')
    .single()

  if (error) return { error: error.message, data: null }

  // The persisted public author decides Architect notification eligibility.
  // Publishing authorization and actual-actor attribution are checked above.
  if (parentId) {
    after(() => notifyArchitectReply({ kind: 'comment', id: (data as Comment).id }))
  }

  const path = subjectPath(subjectType, subjectId)
  if (path) revalidatePath(path)
  return { error: null, data: data as Comment }
}

// ─── Moderation: author or architect may remove ───────────────────────────────

export async function deleteComment(id: string): Promise<{ error: string | null }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }

  const { data: me } = await supabase
    .from('voyager_profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  const admin = createAdminClient()
  const { data: row } = await (admin.from('comments' as never) as ReturnType<typeof admin.from>)
    .select('author_id, subject_type, subject_id')
    .eq('id', id)
    .single()

  const comment = row as { author_id: string | null; subject_type: CommentSubjectType; subject_id: string } | null
  if (!comment) return { error: 'Not found' }
  if (isRetiredChatSubject(comment.subject_type)) return { error: 'This chat is archived. Existing records are preserved.' }
  if (comment.author_id !== user.id && me?.role !== 'architect') return { error: 'Forbidden' }

  // Cascade is handled by the FK (parent_id ... on delete cascade): removing a
  // parent also removes its replies.
  const { error } = await (admin.from('comments' as never) as ReturnType<typeof admin.from>)
    .delete()
    .eq('id', id)

  if (error) return { error: error.message }

  const path = subjectPath(comment.subject_type, comment.subject_id)
  if (path) revalidatePath(path)
  return { error: null }
}
