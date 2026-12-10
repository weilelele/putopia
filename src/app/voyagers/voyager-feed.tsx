'use client'
/* eslint-disable @next/next/no-img-element -- Feed attachments use the media route; local previews and profile media retain their original URLs. */
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ThumbsUp, ThumbsDown, ImagePlus, Plus, MessageCircle, MoreHorizontal, UserRound, X } from 'lucide-react'
import { ArchiveSheet } from '@/components/archive-sheet'
import { ArchiveButton } from '@/components/archive-button'
import { ArchiveLinkButton } from '@/components/archive-link-button'
import { MemberProfileSheet } from '@/components/member-profile-sheet'
import { ArchiveRouteLoading } from '@/components/archive-route-state'
import { ArchiveTextarea, ArchiveSelect } from '@/components/archive-input'
import { useAuth } from '@/lib/auth-context'
import { createKeyedClientDataCache } from '@/lib/client-data-cache'
import { matchingFeedSnapshot, mergeFeedPage, editCachedFeedEntry, removeCachedFeedEntry, addCachedFeedReply, type FeedSnapshot } from '@/lib/feed-page-cache'
import { groupFeedReplies, type FeedReplyThread } from '@/lib/feed-replies'
import { boundedFeedRequest, readFeedDraft, writeFeedDraft, type FeedDraft } from '@/lib/feed-recovery'
import { getRouteScrollContainer } from '@/lib/route-scroll-container'
import * as liveFeed from '@/lib/actions/voyager-feed'
import { withFeedVote, canInteractWithVoyagerFeed, canPublishVoyagerFeed, canPublishAsNpc, canManageFeedEntry, type FeedEntry, type FeedReplyTarget, type FeedPage } from '@/lib/voyager-feed'
import { VoyagerHeader } from './voyager-header'
import guestStyles from '../console/guest-intro.module.css'
import s from './feed.module.css'
import { REQUEST_ACCESS_HREF } from '@/lib/request-access'

type Modal = { type: 'compose' | 'permission' | 'join' } | { type: 'menu' | 'edit' | 'delete'; entry: FeedEntry }
// List position is transient; text drafts are account-scoped session storage.
const feedPositions = new Map<string, { id: string }>()
let draftAccount: string | null = null
const feedCaches = new WeakMap<object, ReturnType<typeof createKeyedClientDataCache<FeedPage>>>()
function cacheFor(services: object) {
  let store = feedCaches.get(services)
  if (!store) { store = createKeyedClientDataCache<FeedPage>(30_000); feedCaches.set(services, store) }
  return store
}
type VoyagerFeedProps = { postId?: string; services?: typeof liveFeed; baseHref?: string; mediaSource?: (entry: FeedEntry) => string; requestTimeout?: number; initialFeed?: FeedSnapshot }
const protectedMedia = (entry: FeedEntry) => `/api/voyager-feed/media/${entry.id}`

export function VoyagerFeed(props: VoyagerFeedProps) {
  const { user, accessRole, loading } = useAuth()
  if (loading) return <ArchiveRouteLoading />
  return <VoyagerFeedContent key={`${user.id ?? 'guest'}:${user.role}:${accessRole}:${props.postId ?? ''}`} {...props} />
}

function VoyagerFeedContent({ postId, services = liveFeed, baseHref = '/voyagers', mediaSource = protectedMedia, requestTimeout = 15000, initialFeed }: VoyagerFeedProps) {
  const { user, accessRole, loading: authLoading } = useAuth()
  const store = cacheFor(services)
  const cache = store.forKey(`${user.id ?? 'guest'}:${user.role}:${accessRole}:${baseHref}:${postId ?? 'feed'}`)
  const seed = postId || services !== liveFeed ? undefined : matchingFeedSnapshot(initialFeed, user)
  const readVersion = useRef(0)
  const router = useRouter()
  const root = useRef<HTMLElement>(null)
  const dialogTrigger = useRef<HTMLElement | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (authLoading) return
    if (draftAccount !== user.id) { feedPositions.clear(); draftAccount = user.id ?? null }
  }, [authLoading, user.id])
  const [page, setPage] = useState<FeedPage | null>(() => cache.peek() ?? seed?.page ?? null)
  const [loading, setLoading] = useState(() => cache.peek() === undefined && !seed)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [modal, setModal] = useState<Modal | null>(null)
  const [profileId, setProfileId] = useState<string | null>(null)
  const [authorId, setAuthorId] = useState('')
  const [identities, setIdentities] = useState<Awaited<ReturnType<typeof liveFeed.getFeedPublishingIdentities>>>([])
  const [identityLoading, setIdentityLoading] = useState(false)
  const [identityError, setIdentityError] = useState('')
  const [body, setBody] = useState('')
  const [image, setImage] = useState<File | null>(null)
  const [imageUrl, setImageUrl] = useState('')
  const [preparingImage, setPreparingImage] = useState(false)
  const preparingImageRef = useRef(false)
  const [uncertainEdit, setUncertainEdit] = useState(false)
  const [uncertainDelete, setUncertainDelete] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const requestId = useRef('')
  const draftKey = `${baseHref}:${page?.viewer?.id ?? user.id ?? 'guest'}:${postId ? `reply:${postId}` : 'compose'}`
  const composeKey = `${baseHref}:${page?.viewer?.id ?? user.id ?? 'guest'}:compose`
  const [reply, setReplyState] = useState('')
  const [replyTo, setReplyTo] = useState<FeedReplyTarget | null>(null)
  const [replyPending, setReplyPending] = useState(false)
  const replyId = useRef('')
  const [replyTouched, setReplyTouched] = useState(false)
  const [recovery, setRecovery] = useState<{kind: 'compose' | 'reply' | 'edit'; draft: FeedDraft} | null>(null)
  const [attachment, setAttachment] = useState<FeedDraft['attachment']>()
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [storageFailed, setStorageFailed] = useState(false)
  const [offline, setOffline] = useState(false)
  const draftLoaded = useRef(false)
  const confirmed = useRef(false)
  const call = <T,>(promise: Promise<T>) => boundedFeedRequest(promise, requestTimeout)
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine)
    update(); window.addEventListener('online', update); window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [])
  useEffect(() => {
    if (!page?.viewer || page.locked || draftLoaded.current) return
    draftLoaded.current = true
    const saved = readFeedDraft(draftKey)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Offer persisted input only after server-verified account eligibility.
    if (saved) setRecovery({kind: postId ? 'reply' : 'compose', draft: saved})
  }, [page, draftKey, postId])
  useEffect(() => {
    if (!page?.viewer || recovery || confirmed.current) return
    if (modal?.type === 'compose' || modal?.type === 'edit') {
      const edit = modal.type === 'edit'
      const key = edit ? `${composeKey}:edit:${modal.entry.id}` : composeKey
      const draft: FeedDraft = { id: edit ? modal.entry.id : requestId.current, body, authorId: authorId || page.viewer.id, updated: Date.now(), pending: edit ? uncertainEdit : submitted, ...(edit ? {original: modal.entry.body} : {attachment}) }
      const saved = writeFeedDraft(key, body || attachment || submitted ? draft : null)
      setStorageFailed(!saved)
    } else if (postId && replyTouched) {
      const saved = writeFeedDraft(draftKey, reply || replyPending || replyTo ? {replyTo: replyTo ?? undefined, id: replyId.current, body: reply, authorId: page.viewer.id, updated:Date.now(), pending:replyPending} : null)
      setStorageFailed(!saved)
    }
  }, [body, attachment, authorId, submitted, modal, page, recovery, composeKey, postId, replyTouched, reply, replyTo, replyPending, draftKey, uncertainEdit])
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const load = useCallback(async (more = false, previous = page) => {
    const version = ++readVersion.current
    setLoading(true); setError('')
    // A confirmed write invalidates list/detail snapshots, including in-flight reads.
    if (!more) store.invalidate()
    try {
      const result = await boundedFeedRequest(services.getVoyagerFeed(postId, more ? page?.next ?? undefined : undefined), requestTimeout)
      if (!alive.current || version !== readVersion.current) return
      const next = mergeFeedPage(previous ?? undefined, result, more)
      cache.set(next)
      setPage(next)
    } catch (cause) { if (alive.current && version === readVersion.current) setError(cause instanceof Error ? cause.message : 'The feed could not be loaded.') }
    finally { if (alive.current && version === readVersion.current) setLoading(false) }
  }, [postId, page, services, requestTimeout, cache, store])
  useEffect(() => {
    let cancelled = false
    const version = ++readVersion.current
    // Seed only an empty cache, never overwrite a confirmed edit or a newer
    // paginated range on return. Stale router snapshots revalidate normally.
    if (!cache.peek() && seed && Date.now() - seed.loadedAt < 30_000) cache.set(seed.page)
    cache.load(async () => mergeFeedPage(cache.peek(), await boundedFeedRequest(services.getVoyagerFeed(postId), requestTimeout)))
      .then(result => { if (!cancelled && version === readVersion.current) setPage(result) })
      .catch(() => { if (!cancelled && version === readVersion.current) setError('The feed could not be loaded. Please retry.') })
      .finally(() => { if (!cancelled && version === readVersion.current) setLoading(false) })
    return () => { cancelled = true }
  }, [postId, services, requestTimeout, cache, seed])
  const restored = useRef(false)
  useEffect(() => {
    if (!page || restored.current) return
    restored.current = true
    const frame = requestAnimationFrame(() => {
      const position = feedPositions.get(user.id ?? '')
      if (!postId && position) {
        document.getElementById(`feed-${position.id}`)?.focus({ preventScroll: true })
      } else if (postId) document.getElementById('feed-post-heading')?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [page, postId, user.id])
  useEffect(() => {
    if (!image) return
    const url = URL.createObjectURL(image)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Object URLs are browser resources with an explicit cleanup lifecycle.
    setImageUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [image])
  useEffect(() => {
    if (!reply) return
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', protect)
    return () => window.removeEventListener('beforeunload', protect)
  }, [reply])
  const viewer = page?.viewer ?? null
  const canInteract = canInteractWithVoyagerFeed(viewer)
  const returnPath = postId ? `${baseHref}/posts/${postId}` : baseHref
  const loginHref = `/login?redirect=${encodeURIComponent(returnPath)}`
  const registerHref = `/register?redirect=${encodeURIComponent(returnPath)}`
  const joinActions = <div className={guestStyles.actions}>{viewer
    ? <ArchiveLinkButton href={registerHref} variant="primary">COMPLETE REGISTRATION</ArchiveLinkButton>
    : <><ArchiveLinkButton href={loginHref} variant="primary">LOG IN</ArchiveLinkButton><ArchiveLinkButton href={REQUEST_ACCESS_HREF}>REQUEST ACCESS</ArchiveLinkButton></>}</div>
  const openJoin = () => {
    dialogTrigger.current = document.activeElement as HTMLElement
    setError(''); setModal({ type: 'join' })
  }
  const setReply = (text: string) => {
    confirmed.current = false
    if (!replyId.current) replyId.current = crypto.randomUUID()
    setReplyTouched(true); setReplyState(text)
  }
  const chooseReply = (entry: FeedEntry | null) => {
    if (!canInteract) { openJoin(); return }
    if (busyRef.current || replyPending || recovery) return
    confirmed.current = false
    setReplyTo(entry ? { id: entry.id, display_name: entry.display_name, body: entry.body } : null)
    replyId.current = crypto.randomUUID(); setReplyTouched(true)
    requestAnimationFrame(() => document.getElementById('feed-reply')?.focus())
  }
  const recoverDraft = () => {
    if (!recovery) return
    const {draft,kind} = recovery
    confirmed.current = false
    if (kind === 'reply') { setReplyTo(draft.replyTo ?? null); replyId.current = draft.id; setReplyState(draft.body); setReplyPending(draft.pending); setReplyTouched(true) }
    else {
      requestId.current = draft.id; setBody(draft.body); setAuthorId(draft.authorId); setSubmitted(draft.pending); setAttachment(draft.attachment); setImage(null)
      if (kind === 'edit') setUncertainEdit(draft.pending)
      if (kind === 'compose') { setModal({type:'compose'}); if (canPublishAsNpc(viewer)) void loadIdentities() }
    }
    setRecovery(null); setConfirmDiscard(false)
  }
  const discardRecovery = () => {
    if (!recovery) return
    if (recovery.draft.pending && !confirmDiscard) { setConfirmDiscard(true); return }
    setConfirmDiscard(false)
    const key = recovery.kind === 'reply' ? draftKey : recovery.kind === 'edit' ? `${composeKey}:edit:${recovery.draft.id}` : composeKey
    writeFeedDraft(key, null); setRecovery(null)
  }
  const loadIdentities = async () => {
    setIdentityLoading(true); setIdentityError('')
    try { setIdentities(await call(services.getFeedPublishingIdentities())) }
    catch { setIdentityError('NPC identities could not be loaded. You can still post as yourself.') }
    finally { if (alive.current) setIdentityLoading(false) }
  }
  const openCompose = () => {
    dialogTrigger.current = document.activeElement as HTMLElement
    setError('')
    if (!canInteract) { openJoin(); return }
    if (!canPublishVoyagerFeed(viewer)) { setModal({ type: 'permission' }); return }
    setAuthorId(viewer!.id); setIdentities([]); setIdentityError('');
    if (canPublishAsNpc(viewer)) void loadIdentities()
    confirmed.current = false
    const saved = readFeedDraft(composeKey)
    setRecovery(saved ? {kind:'compose',draft:saved} : null)
    requestId.current = crypto.randomUUID(); setBody(''); setImage(null); setAttachment(undefined); setSubmitted(false); setModal({ type: 'compose' })
  }
  const run = async (work: () => Promise<void>) => {
    if (busyRef.current || preparingImageRef.current) return
    if (!navigator.onLine) { setError('You are offline. Your input is kept. Reconnect before trying again.'); return }
    busyRef.current = true; setBusy(true); setError('')
    try { await work() } catch { setError('The result could not be confirmed. Retry or reload to check the latest state.') }
    finally { busyRef.current = false; if (alive.current) setBusy(false) }
  }
  const prepareImage = async (selected: File) => {
    if (preparingImageRef.current || busyRef.current) return
    if (selected.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(selected.type)) {
      setError('Choose a JPG, PNG or WebP image up to 5 MB.'); return
    }
    preparingImageRef.current = true; setPreparingImage(true); setError('')
    try {
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await selected.arrayBuffer()))).map(value => value.toString(16).padStart(2, '0')).join('')
      if (!alive.current) return
      if (submitted && attachment?.hash !== hash) { setError('Choose the same image used in the original request.'); return }
      setAttachment({ name: selected.name, size: selected.size, hash }); setImage(selected)
    } catch {
      if (alive.current) setError('This image could not be prepared. Select it again before publishing.')
    } finally {
      preparingImageRef.current = false
      if (alive.current) setPreparingImage(false)
    }
  }
  const publish = () => run(async () => {
    if (attachment && !image) { setError('Reselect the original image before retrying, or check whether this post was already published.'); return }
    setSubmitted(true)
    setStorageFailed(!writeFeedDraft(composeKey, {id:requestId.current,body,authorId,updated:Date.now(),pending:true,attachment}))
    const form = new FormData(); form.set('id', requestId.current); form.set('body', body); form.set('authorId', authorId)
    if (image) form.set('image', image)
    const result = await call(services.createVoyagerPost(form))
    if (!alive.current) return
    if (result.error) { setError(result.error); if (result.outcome === 'rejected') { setSubmitted(false); requestId.current = crypto.randomUUID() }; return }
    confirmed.current = true; writeFeedDraft(composeKey, null)
    closeModal(); setBody(''); setImage(null); setSubmitted(false); setNotice('Your post is published.')
    feedPositions.delete(user.id ?? '')
    if (postId) { store.invalidate(); router.push(baseHref) }
    else { await load(); getRouteScrollContainer(root.current)?.scrollTo({ top: 0 }) }
  })
  const sendReply = () => run(async () => {
    if (!canInteract) { openJoin(); return }
    if (!replyId.current) replyId.current = crypto.randomUUID()
    setReplyTouched(true); setReplyPending(true)
    setStorageFailed(!writeFeedDraft(draftKey, {id:replyId.current,body:reply,replyTo:replyTo ?? undefined,authorId:viewer!.id,updated:Date.now(),pending:true}))
    const form = new FormData(); form.set('id', replyId.current); form.set('body', reply); form.set('parentId', postId!); if (replyTo) form.set('replyToId', replyTo.id)
    const result = await call(services.createVoyagerPost(form))
    if (!alive.current) return
    if (result.error) { setError(result.error); if (result.outcome === 'rejected') { setReplyPending(false); replyId.current = crypto.randomUUID() }; return }
    confirmed.current = true; writeFeedDraft(draftKey, null); setReplyState(''); setReplyTo(null); setReplyPending(false); setReplyTouched(false); replyId.current = ''; setNotice('Reply added.'); store.update(value => addCachedFeedReply(value, postId!)); await load()
  })
  const checkSubmission = (kind: 'compose' | 'reply') => run(async () => {
    const id = kind === 'compose' ? requestId.current : replyId.current
    const result = await call(services === liveFeed ? fetch(`/api/voyager-feed/submissions/${id}`, {cache:'no-store'}).then(async response => { if (!response.ok) throw new Error('Result unavailable'); return response.json() as Promise<Awaited<ReturnType<typeof liveFeed.getVoyagerSubmission>>> }) : services.getVoyagerSubmission(id))
    if (!alive.current) return
    if (!result) { setError('No published content is visible yet. The earlier request may still be processing. Check again or retry with the same request.'); return }
    if (result.parent_id !== (kind === 'reply' ? postId : null) || (result.reply_to_id ?? null) !== (kind === 'reply' ? replyTo?.id ?? null : null) || result.body !== (kind === 'reply' ? reply.trim() : body.trim())) {
      setError('The saved request belongs to different content or a different discussion. Your draft has been kept.'); return
    }
    confirmed.current = true; writeFeedDraft(kind === 'compose' ? composeKey : draftKey, null)
    if (kind === 'compose') { closeModal(); setBody(''); setSubmitted(false); setAttachment(undefined) }
    else { setReplyState(''); setReplyTo(null); setReplyPending(false); setReplyTouched(false); replyId.current = '' }
    setNotice('Publication confirmed.'); await load()
  })
  const save = () => run(async () => {
    if (!modal || !('entry' in modal)) return
    setUncertainEdit(true)
    setStorageFailed(!writeFeedDraft(`${composeKey}:edit:${modal.entry.id}`, {id:modal.entry.id,body,authorId:viewer!.id,updated:Date.now(),pending:true,original:modal.entry.body}))
    const result = await call(services.editVoyagerPost(modal.entry.id, body))
    if (!alive.current) return
    if (result.error) { setError(result.error); return }
    setUncertainEdit(false)
    confirmed.current = true; writeFeedDraft(`${composeKey}:edit:${modal.entry.id}`, null)
    const update = (value: FeedPage) => editCachedFeedEntry(value, modal.entry.id, body)
    store.update(update)
    closeModal(); setNotice('Changes saved.'); await load(false, page ? update(page) : null)
  })
  const checkChange = () => run(async () => {
    if (!modal || !('entry' in modal)) return
    const result = await call(services === liveFeed ? fetch(`/api/voyager-feed/submissions/${modal.entry.id}`, {cache:'no-store'}).then(async response => {if (!response.ok) throw new Error('Result unavailable'); return response.json() as Promise<Awaited<ReturnType<typeof liveFeed.getVoyagerSubmission>>>}) : services.getVoyagerSubmission(modal.entry.id))
    if (!alive.current) return
    if (modal.type === 'delete' && !result) { store.update(value => removeCachedFeedEntry(value, modal.entry)); setUncertainDelete(false); closeModal(); setNotice('Deletion confirmed.'); if (modal.entry.id === postId) { store.invalidate(); router.replace(baseHref) } else await load(false, page ? removeCachedFeedEntry(page, modal.entry) : null); return }
    if (modal.type === 'edit' && result?.body === body) { confirmed.current = true; writeFeedDraft(`${composeKey}:edit:${modal.entry.id}`, null); setUncertainEdit(false); closeModal(); setNotice('Changes confirmed.'); store.update(value => editCachedFeedEntry(value, modal.entry.id, body)); await load(false, page ? editCachedFeedEntry(page, modal.entry.id, body) : null); return }
    setError(result ? 'This change is not visible yet. Check again before retrying.' : 'This content is no longer available. Keep your draft or return to the feed.')
  })
  const remove = () => run(async () => {
    if (!modal || !('entry' in modal)) return
    setUncertainDelete(true)
    const result = await call(services.deleteVoyagerPost(modal.entry.id))
    if (!alive.current) return
    if (result.error) { setError(result.error); return }
    setUncertainDelete(false)
    store.update(value => removeCachedFeedEntry(value, modal.entry))
    closeModal(); setNotice('Content deleted.')
    if (modal.entry.id === postId) { store.invalidate(); writeFeedDraft(draftKey, null); router.replace(baseHref) } else await load(false, page ? removeCachedFeedEntry(page, modal.entry) : null)
  })
  const vote = (entry: FeedEntry, direction: -1 | 1) => run(async () => {
    if (!canInteract) { openJoin(); return }
    const next = (direction === 1 ? entry.liked : entry.downvoted) ? 0 : direction
    const result = await call(services.setVoyagerVote(entry.id, next))
    if (!alive.current) return
    if (result.error) { setError(result.error); return }
    const update = (value: FeedEntry): FeedEntry => value.id === entry.id ? withFeedVote(value, next) : value
    const updatePage = (current: FeedPage): FeedPage => ({ ...current, entries: current.entries.map(update), replyContext: current.replyContext?.map(update), post: current.post ? update(current.post) : current.post })
    readVersion.current++
    store.update(updatePage)
    setLoading(false)
    if (page) { const nextPage = updatePage(page); cache.set(nextPage); setPage(nextPage) }
  })
  const closeModal = () => { setModal(null); setImage(null); setError(''); requestAnimationFrame(() => dialogTrigger.current?.focus({ preventScroll: true })) }
  const remember = (id: string) => feedPositions.set(user.id ?? '', { id })
  const renderEntry = (entry: FeedEntry, detail = false, nested = false) => {
    return <article key={entry.id} id={entry.parent_id ? `feed-${entry.id}` : undefined} tabIndex={entry.parent_id ? -1 : undefined} className={`${entry.parent_id ? s.reply : s.post} ${detail ? s.detailPost : ''}`}>
      <button className={s.avatarLink} aria-label={`View ${entry.display_name}'s profile`} onClick={() => setProfileId(entry.author_id)}><span className={s.avatar}>{entry.avatar_url ?  <img src={entry.avatar_url} alt="" loading="lazy" /> : <UserRound size={24} aria-hidden />}</span></button>
      <div className={s.postMain}><div className={s.postHeader}><strong className={s.identity}>{entry.display_name}</strong><small className={s.timestamp}><time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</time>{entry.updated_at !== entry.created_at && ' · Edited'}</small>
        {(entry.can_manage ?? canManageFeedEntry(viewer, entry.author_id)) && <button className={s.iconButton} aria-label={`Options for your ${entry.parent_id ? 'reply' : 'post'}`} onClick={event => { dialogTrigger.current = event.currentTarget; setError(''); setModal({ type: 'menu', entry }) }}><MoreHorizontal size={18} /></button>}</div>
        {detail && <small className={s.detailRole}>{entry.author_role.toUpperCase()}</small>}
        {entry.reply_to_id && <aside className={s.replyContext} aria-label="Reply context">{entry.reply_to_body != null
          ? <><p>Replying to {entry.reply_to_name || 'Voyager'}</p>{!nested && <blockquote>{entry.reply_to_body}</blockquote>}</>
          : <p>Replying to a comment that is no longer available.</p>}</aside>}
        {!entry.parent_id && !detail ? <Link id={`feed-${entry.id}`} className={s.postLink} href={`${baseHref}/posts/${entry.id}`} onClick={() => remember(entry.id)} aria-label={`Read post by ${entry.display_name}: ${entry.body}`}><p className={s.body}>{entry.body}</p>{entry.image_path &&  <img className={s.photo} src={mediaSource(entry)} alt={`Image shared by ${entry.display_name}`} loading="lazy" />}</Link> : <><p className={s.body}>{entry.body}</p>{entry.image_path &&  <img className={s.photo} src={mediaSource(entry)} alt={`Image shared by ${entry.display_name}`} />}</>}
        <div className={s.postActions}><button disabled={busy} aria-pressed={Boolean(entry.liked)} title="Upvote" aria-label={`${entry.liked ? 'Remove ' : ''}upvote ${entry.display_name}'s ${entry.parent_id ? 'reply' : 'post'}`} onClick={() => void vote(entry, 1)}><ThumbsUp size={18} fill={entry.liked ? 'currentColor' : 'none'} aria-hidden="true" /><span>{entry.like_count ?? 0}</span></button><button disabled={busy} aria-pressed={Boolean(entry.downvoted)} title="Downvote" aria-label={`${entry.downvoted ? 'Remove ' : ''}downvote ${entry.display_name}'s ${entry.parent_id ? 'reply' : 'post'}`} onClick={() => void vote(entry, -1)}><ThumbsDown size={18} fill={entry.downvoted ? 'currentColor' : 'none'} aria-hidden="true" /><span>{entry.down_count ?? 0}</span></button>{!entry.parent_id && (detail ? <button aria-label="Write a reply" disabled={busy || replyPending || Boolean(recovery)} onClick={() => chooseReply(null)}><MessageCircle size={18} /><span>{entry.reply_count}</span></button> : <Link href={`${baseHref}/posts/${entry.id}`} onClick={() => remember(entry.id)} aria-label={`View ${entry.reply_count} replies to ${entry.display_name}'s post`}><MessageCircle size={18} /><span>{entry.reply_count}</span></Link>)}{entry.parent_id && <button disabled={busy || replyPending || Boolean(recovery)} aria-label={`Reply to ${entry.display_name}'s comment`} onClick={() => chooseReply(entry)}><MessageCircle size={18} aria-hidden="true" /><span>Reply</span></button>}</div>
      </div>
    </article>
  }
  const renderReplyThread = (node: FeedReplyThread, depth = 0): ReactNode => <div key={node.entry.id} data-feed-thread={node.entry.id}>
    {renderEntry(node.entry, false, depth > 0)}
    {node.replies.length > 0 && <div className={depth === 0 ? s.nestedReplies : undefined} role="group" aria-label={`Replies to ${node.entry.display_name}`}>
      {node.replies.map(reply => renderReplyThread(reply, depth + 1))}
    </div>}
  </div>
  const recoveryPrompt = recovery && <section className={s.recovery} aria-label="Saved draft"><p>{recovery.draft.pending ? 'An earlier publishing result is still unconfirmed.' : 'You have a saved draft.'} Saved {new Date(recovery.draft.updated).toLocaleString()}.</p>{confirmDiscard && <p>Discarding this draft does not cancel or delete a post that may already have been published. You will lose its result-checking reference.</p>}{recovery.kind === 'edit' && recovery.draft.original !== (modal && 'entry' in modal ? modal.entry.body : '') && <p>The published content changed since this draft. Review it before saving.</p>}<div><ArchiveButton onClick={recoverDraft}>RESTORE DRAFT</ArchiveButton><ArchiveButton variant="secondary" onClick={discardRecovery}>{confirmDiscard ? 'CONFIRM DISCARD' : 'DISCARD DRAFT'}</ArchiveButton></div></section>
  const locked = page?.locked
  const title = modal?.type === 'compose' ? 'New post' : modal?.type === 'join' ? 'Join the conversation' : modal?.type === 'permission' ? 'Become a Voyager to post' : modal?.type === 'edit' ? 'Edit your content' : modal?.type === 'delete' ? 'Delete your content?' : 'Content options'
  return <main ref={root} className="main pilot-archive-page" data-route-scroll><div className={s.feed}>
    {postId && !locked ? <header className={s.detailHeader}><Link href={baseHref} aria-label="Back to feed"><ArrowLeft size={22} /></Link><h1 id="feed-post-heading" tabIndex={-1}>Post</h1></header> : <VoyagerHeader tab="feed" showBrand profile={Boolean(viewer || user.id)} />}
    {(loading || authLoading) && !page && <ArchiveRouteLoading label="LOADING CONVERSATIONS" />}
    {offline && <p role="status" className={s.status}>You are offline. Drafts stay on this device; reconnect to send.</p>}
    {storageFailed && <p role="alert">Draft storage is unavailable. Keep this page open to retain your input.</p>}
    {!modal && recovery && recoveryPrompt}
    {error && !modal && <div role="alert" className={s.error}>{error}<ArchiveButton variant="secondary" onClick={() => void load()}>Retry</ArchiveButton></div>}
    {notice && <p role="status" className={s.notice}>{notice}<button aria-label="Dismiss notification" onClick={() => setNotice('')}><X size={18} /></button></p>}
    {locked ? <section className={s.gate} aria-label="Join Multiverse Collective"><h2>Join the conversation</h2><p className={s.gateDescription}>{viewer ? 'Complete your registration to read and join Voyager conversations.' : 'Create an account or log in to read and join Voyager conversations.'}</p><div className={guestStyles.actions}><ArchiveLinkButton href={viewer ? '/register?redirect=%2Fvoyagers' : REQUEST_ACCESS_HREF} variant="primary">CREATE ACCOUNT</ArchiveLinkButton><ArchiveLinkButton href="/login?redirect=%2Fvoyagers">LOG IN</ArchiveLinkButton></div></section> : page && <>
      {!postId && <div className={s.feedActions}><ArchiveButton className={s.composeAction} data-feed-compose onClick={openCompose} aria-label="Share an update"><Plus size={20} strokeWidth={1.75} aria-hidden="true" /><span>Share an update</span></ArchiveButton></div>}
      {postId ? page.post ? <section aria-label="Post detail" className={s.thread}>{renderEntry(page.post, true)}{canInteract ? <div className={s.replyComposer}><label htmlFor="feed-reply">Reply to {replyTo?.display_name ?? page.post.display_name}</label>{replyTo && <aside className={s.replyTarget} aria-label="Selected comment"><blockquote>{replyTo.body}</blockquote><button className={s.clear} disabled={busy || replyPending || Boolean(recovery)} onClick={() => chooseReply(null)}>Cancel reply</button></aside>}<ArchiveTextarea id="feed-reply" maxLength={500} value={reply} disabled={busy || replyPending || Boolean(recovery)} placeholder="Add your perspective…" onChange={event => setReply(event.target.value)} /><div><small>{reply.length}/500</small>{replyPending && <ArchiveButton variant="secondary" disabled={busy} onClick={() => void checkSubmission('reply')}>CHECK RESULT</ArchiveButton>}{reply && <button disabled={busy || replyPending} className={s.clear} onClick={() => { writeFeedDraft(draftKey, null); setReplyState(''); setReplyTo(null); replyId.current = ''; setReplyTouched(false) }}>Clear</button>}<ArchiveButton disabled={busy || Boolean(recovery) || !reply.trim()} onClick={() => void sendReply()}>{busy ? 'SAVING…' : replyPending ? 'RETRY REPLY' : 'REPLY'}</ArchiveButton></div></div> : <div className={s.replyComposer}><p>{viewer ? 'Complete your registration to reply.' : 'Log in to reply and join the conversation.'}</p>{joinActions}</div>}<h2 className={s.replyHeading}>Replies <span>{page.post.reply_count}</span></h2>{groupFeedReplies(page.entries, page.replyContext).map(node => renderReplyThread(node))}{page.entries.length === 0 && <p className={s.empty}>No replies yet. Start the conversation.</p>}</section> : <section className={s.empty}><h2>Post unavailable</h2><p>It may have been deleted.</p><ArchiveLinkButton href={baseHref}>BACK TO FEED</ArchiveLinkButton></section> : <section aria-label="Voyager feed">{page.entries.map(entry => renderEntry(entry))}{page.entries.length === 0 && <p className={s.empty}>No posts yet. Share the first discovery.</p>}</section>}

      {page.next && <div className={s.more}><ArchiveButton variant="secondary" disabled={loading || busy} onClick={() => void load(true)}>{loading ? 'LOADING…' : 'LOAD MORE'}</ArchiveButton></div>}

    </>}
    {profileId && <MemberProfileSheet profileId={profileId} onClose={() => setProfileId(null)} />}
    {modal && <ArchiveSheet key={modal.type} open title={title} busy={busy || preparingImage} dirty={modal.type === 'compose' ? !submitted && Boolean(body || image) : modal.type === 'edit' && !uncertainEdit && body !== modal.entry.body} onClose={() => { if (recovery) { setRecovery(null); closeModal(); return }; if (modal.type === 'compose' && !submitted) writeFeedDraft(composeKey, null); if (modal.type === 'edit' && !uncertainEdit) writeFeedDraft(`${composeKey}:edit:${modal.entry.id}`, null); setRecovery(null); closeModal() }} footer={
      modal.type === 'join' ? joinActions : modal.type === 'permission' ? <ArchiveLinkButton href="/voyager-initiation" variant="primary" fullWidth>Voyager Initiation</ArchiveLinkButton> : modal.type === 'compose' ? <ArchiveButton fullWidth disabled={busy || preparingImage || Boolean(recovery) || !body.trim() || Boolean(attachment && !image)} onClick={() => void publish()}>{preparingImage ? 'PREPARING IMAGE…' : busy ? 'PUBLISHING…' : submitted ? 'RETRY POST' : 'POST'}</ArchiveButton> : modal.type === 'edit' ? <ArchiveButton fullWidth disabled={busy || Boolean(recovery) || !body.trim() || body === modal.entry.body} onClick={() => void save()}>SAVE CHANGES</ArchiveButton> : modal.type === 'delete' ? <div className="archive-sheet__actions"><ArchiveButton variant="secondary" disabled={busy} onClick={closeModal}>Cancel</ArchiveButton><ArchiveButton disabled={busy} onClick={() => void remove()}>DELETE</ArchiveButton></div> : undefined}>
      {storageFailed && <p role="alert">Draft storage is unavailable. Keep this page open to retain your input.</p>}
      {error && <p role="alert" className={s.error}>{error}</p>}
      {recovery && recoveryPrompt}
      {modal.type === 'compose' && submitted && <div><p>The publishing result needs confirmation. Your original request is retained.</p><ArchiveButton variant="secondary" disabled={busy} onClick={() => void checkSubmission('compose')}>CHECK RESULT</ArchiveButton></div>}
      {modal.type === 'compose' && attachment && !image && <div><p>Reselect {attachment.name}. Local images are not saved with drafts.</p>{!submitted && <ArchiveButton variant="ghost" onClick={() => setAttachment(undefined)}>REMOVE ATTACHMENT</ArchiveButton>}</div>}
      {((modal.type === 'edit' && uncertainEdit) || (modal.type === 'delete' && uncertainDelete)) && <ArchiveButton variant="secondary" disabled={busy} onClick={() => void checkChange()}>CHECK RESULT</ArchiveButton>}
      {modal.type === 'join' && <p>{viewer ? 'Complete your registration to reply and react to posts.' : 'Log in or request access to reply and react to posts.'}</p>}
      {modal.type === 'permission' && <div className={s.permission}><p>Become a Voyager to publish posts and share your updates here.</p></div>}
      {modal.type === 'compose' && !recovery && <ArchiveButton variant="ghost" disabled={busy || preparingImage} onClick={() => { const saved = writeFeedDraft(composeKey, {id:requestId.current,body,authorId,updated:Date.now(),pending:submitted,attachment}); if (!saved) { setStorageFailed(true); setError('Draft could not be saved. Keep this page open or explicitly discard your changes.'); return }; closeModal() }}>SAVE DRAFT & CLOSE</ArchiveButton>}
      {modal.type === 'compose' && <section className={s.composer} aria-label="Create a post">{canPublishAsNpc(viewer) && <div className={s.identityPicker}><label htmlFor="feed-publishing-identity">Post as</label><ArchiveSelect id="feed-publishing-identity" value={authorId} disabled={busy || submitted || identityLoading} onChange={event => setAuthorId(event.target.value)}><option value={viewer!.id}>{viewer!.display_name} (you)</option>{identities.map(identity => <option key={identity.id} value={identity.id}>{identity.display_name} (NPC)</option>)}</ArchiveSelect>{authorId !== viewer!.id && <p>Posting as {identities.find(identity => identity.id === authorId)?.display_name}</p>}{!identityLoading && !identityError && !identities.length && <p>No NPC identities are available.</p>}{identityLoading && <p role="status">Loading NPC identities…</p>}{identityError && <div role="alert"><p>{identityError}</p><ArchiveButton variant="ghost" disabled={busy || submitted} onClick={() => void loadIdentities()}>Retry identities</ArchiveButton></div>}</div>}<ArchiveTextarea aria-label="Post text" maxLength={500} rows={4} value={body} disabled={busy || submitted || Boolean(recovery)} placeholder="What’s happening in your world?" onChange={event => setBody(event.target.value)} />{image && imageUrl && <div className={s.attachment}>{}<img src={imageUrl} alt="Attached image preview" /><button disabled={busy || preparingImage || submitted} className={s.iconButton} aria-label="Remove attached image" onClick={() => { setImage(null); setAttachment(undefined) }}><X size={20} /></button></div>}<div className={s.composerActions}><input type="file" ref={fileInput} hidden accept="image/jpeg,image/png,image/webp" onChange={event => { const selected = event.target.files?.[0]; event.target.value = ''; if (selected) void prepareImage(selected) }} /><button className={s.iconButton} disabled={busy || preparingImage || (submitted && Boolean(image))} aria-label="Attach image" onClick={() => fileInput.current?.click()}><ImagePlus size={22} /></button><small>{body.length}/500</small></div></section>}
      {modal.type === 'menu' && <div className={s.menu}><ArchiveButton variant="secondary" onClick={() => { confirmed.current = false; const saved = readFeedDraft(`${composeKey}:edit:${modal.entry.id}`); setRecovery(saved ? {kind:'edit',draft:saved} : null); setUncertainEdit(false); setBody(modal.entry.body); setModal({ ...modal, type: 'edit' }) }}>Edit</ArchiveButton><ArchiveButton variant="secondary" onClick={() => { setUncertainDelete(false); setModal({ ...modal, type: 'delete' }) }}>Delete</ArchiveButton></div>}
      {modal.type === 'edit' && <ArchiveTextarea aria-label="Your content" rows={5} maxLength={500} value={body} disabled={busy || uncertainEdit || Boolean(recovery)} onChange={event => setBody(event.target.value)} />}
      {modal.type === 'delete' && <p>{modal.entry.parent_id ? 'This reply will be removed.' : 'This post and its replies will be removed.'} This cannot be undone.</p>}
    </ArchiveSheet>}
  </div></main>
}
