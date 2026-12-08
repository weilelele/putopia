import 'server-only'

import { createAdminClient } from '@/lib/supabase/server'
import { sendTrackedEmail } from '@/lib/tracked-email'
import { sendPushToUser } from '@/lib/push/apns'
import { isRetiredChatSubject } from '@/lib/retired-chat'
import type { CommentSubjectType } from '@/types/database'

export type ReplyReference = { kind: 'comment' | 'feed'; id: string }
export type ReplyNotificationResult = {
  email: 'sent' | 'skipped' | 'failed'
  push: 'sent' | 'skipped' | 'failed'
  reason?: string
}

type ReplyRow = {
  id: string
  author_id: string | null
  reply_to_id?: string | null
  parent_id: string | null
  body: string
  posted_by_id?: string | null
  creator_id?: string | null
  is_visible?: boolean
  subject_type?: CommentSubjectType
  subject_id?: string
}

function commentPath(type: CommentSubjectType, id: string): string | null {
  switch (type) {
    case 'intel': return `/intel/${encodeURIComponent(id)}`
    case 'world': return `/worlds/${encodeURIComponent(id)}`
    case 'device': return `/devices/${encodeURIComponent(id)}`
    case 'device_batch': return `/devices/batches/${encodeURIComponent(id)}/discussion`
    default: return null
  }
}

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// Accept a persisted reply ID, never recipient/body values from an untrusted
// request. Also used by audited editorial publishing after database readback.
export async function notifyArchitectReply(ref: ReplyReference): Promise<ReplyNotificationResult> {
  const skip = (reason: string): ReplyNotificationResult => ({ email: 'skipped', push: 'skipped', reason })
  try {
    const admin = createAdminClient()
    const table = ref.kind === 'comment' ? 'comments' : 'voyager_feed_entries'
    const fields = ref.kind === 'comment'
      ? 'id,author_id,parent_id,body,posted_by_id,is_visible,subject_type,subject_id'
      : 'id,author_id,parent_id,reply_to_id,body,creator_id'
    const read = async (id: string) => {
      const { data, error } = await (admin.from(table as never) as ReturnType<typeof admin.from>)
        .select(fields).eq('id', id).maybeSingle()
      if (error) throw new Error('Reply lookup failed')
      return data as unknown as ReplyRow | null
    }
    const reply = await read(ref.id)
    if (!reply?.parent_id || !reply.author_id || reply.is_visible === false) return skip('No visible reply')
    if (reply.subject_type && isRetiredChatSubject(reply.subject_type)) return skip('Archived chat')
    const publisherId = ref.kind === 'comment' ? reply.posted_by_id ?? reply.author_id : reply.creator_id
    if (!publisherId) return skip('Missing publisher')
    const { data: publisher, error: publisherError } = await admin.from('voyager_profiles')
      .select('role,account_kind').eq('id', publisherId).maybeSingle()
    if (publisherError) throw new Error('Publisher lookup failed')
    if (publisher?.role !== 'architect' || publisher.account_kind !== 'human') return skip('Not a human Architect reply')
    let parent = await read(reply.parent_id)
    if (!parent?.author_id || parent.is_visible === false) return skip('No visible recipient')
    if (ref.kind === 'comment' && (parent.subject_type !== reply.subject_type || parent.subject_id !== reply.subject_id)) return skip('Thread mismatch')
    if (ref.kind === 'feed' && parent.parent_id) return skip('Invalid Feed parent')
    const feedRootId = parent.id
    if (ref.kind === 'feed' && reply.reply_to_id) {
      const target = await read(reply.reply_to_id)
      // A removed/invalid comment must never fall back to notifying the post author.
      if (!target?.author_id || target.parent_id !== feedRootId) return skip('No matching Feed comment')
      parent = target
    }
    const recipientId = parent.author_id!
    if (parent.author_id === reply.author_id || parent.author_id === publisherId) return skip('Self reply')
    const { data: recipientRaw, error: recipientError } = await (admin.from('voyager_profiles' as never) as ReturnType<typeof admin.from>)
      .select('email,display_name,account_kind').eq('id', parent.author_id).maybeSingle()
    if (recipientError) throw new Error('Recipient lookup failed')
    const recipient = recipientRaw as { email: string | null; display_name: string | null; account_kind: string } | null
    if (!recipient || recipient.account_kind === 'npc') return skip('No human recipient')
    const { data: author, error: authorError } = await admin.from('voyager_profiles')
      .select('display_name,role').eq('id', reply.author_id).maybeSingle()
    if (authorError) throw new Error('Author lookup failed')
    // Label the public author, independently of the human publishing actor.
    const authorName = author?.display_name?.trim()
    const replier = author?.role === 'architect'
      ? authorName ? `Architect ${authorName}` : 'Architect'
      : authorName || 'Voyager'
    const path = ref.kind === 'feed' ? `/voyagers/posts/${feedRootId}` : commentPath(reply.subject_type!, reply.subject_id!)
    if (!path) return skip('No active thread')
    const site = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://multiverseco.org').replace(/\/$/, '')
    const link = `${site}${path}`
    const where = ref.kind === 'feed' && !reply.reply_to_id ? 'post' : 'comment'
    const snippet = reply.body.length > 280 ? `${reply.body.slice(0, 280)}…` : reply.body
    const greet = recipient.display_name ?? 'Voyager'
    const subject = `${replier} replied to your ${where}`
    const html = `<div style="font-family:'Courier New',monospace;background:#0A0E27;color:#F5F5F5;padding:32px;">
      <p style="letter-spacing:0.2em;color:#FF6B35;font-size:12px;">MULTIVERSE COLLECTIVE</p>
      <p>${escapeHtml(greet)},</p><p>${escapeHtml(subject)}:</p>
      <blockquote style="border-left:2px solid #E85D04;margin:0 0 20px;padding:8px 16px;white-space:pre-wrap;">${escapeHtml(snippet)}</blockquote>
      <a href="${escapeHtml(link)}" style="display:inline-block;background:#FF6B35;color:#0A0E27;text-decoration:none;padding:10px 20px;font-weight:700;font-size:13px;">VIEW THE THREAD</a>
      <p style="margin:24px 0 0;font-size:12px;">— Multiverse Collective</p></div>`
    const text = `${greet},\n\n${subject}:\n\n${snippet}\n\nView the thread: ${link}\n\n— Multiverse Collective`

    // Start both channels independently. A delivered, rejected, or stalled push
    // must never suppress or delay the email request.
    const emailTask = async () => {
      let email = recipient.email
      try {
        const { data } = await admin.auth.admin.getUserById(parent.author_id!)
        email = data.user?.email ?? email
      } catch { /* Existing profile email remains a valid fallback. */ }
      if (!email) return { error: null, sent: false, skipped: true }
      return sendTrackedEmail({
        eventKey: `architect-reply/${ref.kind}/${reply.id}`,
        userId: parent.author_id,
        recipient: email,
        category: 'architect_reply',
        replyTo: process.env.COLLECTIVE_REPLY_TO ?? 'architect@multiverseco.org',
        subject, html, text,
      })
    }
    const [email, push] = await Promise.allSettled([
      emailTask(),
      sendPushToUser(recipientId, {
        eventType: 'comment_reply', title: `${replier} replied`, body: snippet,
        route: path, collapseId: `reply-${ref.kind}-${parent.id}`,
      }),
    ])
    const emailFailed = email.status === 'rejected' || Boolean(email.value.error)
    const pushFailed = push.status === 'rejected'
    if (emailFailed) console.error('[replies] Email notification failed', { kind: ref.kind, replyId: reply.id })
    if (pushFailed) console.error('[replies] Push notification failed', { kind: ref.kind, replyId: reply.id })
    return {
      email: emailFailed ? 'failed' : email.status === 'fulfilled' && email.value.sent ? 'sent' : 'skipped',
      push: pushFailed ? 'failed' : push.status === 'fulfilled' && push.value.delivered > 0 ? 'sent' : 'skipped',
    }
  } catch (error) {
    console.error('[replies] Notification lookup failed', { kind: ref.kind, replyId: ref.id, error })
    return { email: 'failed', push: 'failed', reason: 'Notification lookup failed' }
  }
}
