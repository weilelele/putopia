import type { InitiationSnapshot } from './initiation-types'

export type InitiationUpdateSection = 'intro' | 'pack_1' | 'pack_2' | 'pack_3' | 'pack_4'
export interface InitiationUpdate {
  id: string
  kind: 'initiation' | 'package'
  section: InitiationUpdateSection
  summary: string
  detail: string | null
  personal: boolean
  createdAt: string
}
export type InitiationUpdatesResult = { status: 'ready'; userId: string; updates: InitiationUpdate[]; hasPaid: boolean | null } | { status: 'unavailable'; userId?: string; hasPaid?: boolean | null } | { status: 'signed_out' }
export type InitiationUpdateReadResult = { status: 'ready'; userId: string; acknowledged: string[] } | { status: 'unavailable' | 'signed_out' }
export const INITIATION_UPDATES_READ_EVENT = 'mc:initiation:updates-read'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const sections = new Set(['intro', 'pack_1', 'pack_2', 'pack_3', 'pack_4'])

export function validUpdateIds(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 20 && value.every(id => typeof id === 'string' && UUID.test(id))
}

export function parseInitiationUpdates(value: unknown): InitiationUpdate[] | null {
  if (!Array.isArray(value)) return null
  for (const row of value) {
    if (!row || typeof row !== 'object' || typeof row.id !== 'string' || !UUID.test(row.id) || !['initiation', 'package'].includes(row.kind)
      || !sections.has(row.section) || typeof row.summary !== 'string' || !row.summary.trim()
      || row.summary.length > 80 || (row.detail !== null && (typeof row.detail !== 'string' || row.detail.length > 2000))
      || (row.personal === false && (row.kind !== 'initiation' || typeof row.detail !== 'string' || !row.detail.trim()))
      || typeof row.personal !== 'boolean' || typeof row.createdAt !== 'string' || !Number.isFinite(Date.parse(row.createdAt))) return null
  }
  return value as InitiationUpdate[]
}

export function initiationUpdateHref(update?: Pick<InitiationUpdate, 'id'>) {
  return update ? `/voyager-initiation#initiation-update-${update.id}` : '/voyager-initiation'
}

export function initiationEntryUpdate(updates: InitiationUpdate[]) {
  if (!updates.length) return undefined
  const latest = updates[0]
  const summary = latest.kind === 'initiation' ? 'Initiation updated'
    : /^Pack [1-4] (shipped|delivered|preparing|canceled)$/.test(latest.summary) ? latest.summary
      : `Pack ${latest.section.slice(-1)} updated`
  return { kind: latest.kind, summary: updates.length === 1 ? summary : `${updates.length} updates` }
}

/** Read only the exact source revision included in this page's server snapshot. */
export function readableInitiationUpdates(updates: InitiationUpdate[], snapshot: InitiationSnapshot) {
  if (!snapshot.userId || snapshot.status === 'unknown') return []
  return updates.filter(update => {
    if (!update.personal) return true // The published text itself is rendered.
    if (update.kind === 'package') return snapshot.shipments.some(shipment => shipment.notificationRevision === update.id)
    return snapshot.notificationRevisions?.includes(update.id) ?? false
  })
}

/** Continuous foreground exposure; interruptions reset the dwell time. */
export function createInitiationReadMeter(dwell = 1500) {
  let since: number | null = null
  return (now: number, visible: boolean) => {
    if (!visible) { since = null; return false }
    since ??= now
    return now - since >= dwell
  }
}
