'use server'

import { createAdminClient, createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { parseInitiationUpdates, validUpdateIds, type InitiationUpdatesResult, type InitiationUpdateReadResult, type InitiationUpdateSection } from '@/lib/initiation-updates'

export async function getInitiationUpdates(): Promise<InitiationUpdatesResult> {
  try {
    const client = await createClient()
    const { data: { user }, error: authError } = await client.auth.getUser()
    if (authError || !user) return { status: 'signed_out' }
    // Private RPC: account identity always comes from the verified session.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = createAdminClient() as any
    const [{ data, error }, purchases, legacy] = await Promise.all([
      admin.rpc('list_initiation_updates', { p_user: user.id }),
      admin.from('initiation_orders').select('id').eq('user_id', user.id).not('paid_at', 'is', null).limit(1),
      admin.from('voyager_orders').select('id').eq('user_id', user.id).eq('product_type', 'voyager_pack').not('paid_at', 'is', null).limit(1),
    ])
    // Ever paid, including later refunds/holds. Pending checkouts and roles do not count.
    const hasPaid = purchases.data?.length || legacy.data?.length ? true
      : purchases.error || legacy.error ? null : false
    const updates = error ? null : parseInitiationUpdates(data)
    return updates ? { status: 'ready', userId: user.id, updates, hasPaid } : { status: 'unavailable', userId: user.id, hasPaid }
  } catch { return { status: 'unavailable' } }
}

export async function readInitiationUpdates(expectedUserId: string, ids: string[]): Promise<InitiationUpdateReadResult> {
  if (!validUpdateIds(ids)) return { status: 'unavailable' }
  try {
    const client = await createClient()
    const { data: { user }, error: authError } = await client.auth.getUser()
    // A page left open before an account switch cannot write the new account's reads.
    if (authError || !user || user.id !== expectedUserId) return { status: 'signed_out' }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (createAdminClient() as any).rpc('read_initiation_updates', { p_user: user.id, p_updates: ids })
    if (error || !Array.isArray(data) || !data.every(id => ids.includes(id))) return { status: 'unavailable' }
    return { status: 'ready', userId: user.id, acknowledged: data }
  } catch { return { status: 'unavailable' } }
}

async function publicationActor() {
  const client = await createClient()
  const { data: { user }, error } = await client.auth.getUser()
  if (error || !user) return null
  const { data: profile } = await createAdminClient().from('voyager_profiles').select('role,account_kind,registered_at').eq('id', user.id).single()
  return profile?.role === 'architect' && profile.account_kind === 'human' && profile.registered_at ? user.id : null
}

export async function publishInitiationContent(input: { revision: string; section: InitiationUpdateSection; summary: string; detail: string }): Promise<{ id?: string; error: string | null }> {
  try {
    const actor = await publicationActor()
    if (!actor) return { error: 'Human Architect access is required.' }
    if (!input || typeof input.revision !== 'string' || typeof input.summary !== 'string' || typeof input.detail !== 'string'
      || !['intro', 'pack_1', 'pack_2', 'pack_3', 'pack_4'].includes(input.section)) return { error: 'Complete all publication fields.' }
    // The SQL function validates length, enforces immutable release IDs and records the verified publisher.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (createAdminClient() as any).rpc('publish_initiation_update', { p_actor: actor, p_revision: input.revision, p_section: input.section, p_summary: input.summary, p_detail: input.detail })
    if (error || typeof data !== 'string') return { error: 'The update could not be published. Check the fields and use a new Release ID for changed content.' }
    revalidatePath('/voyager-initiation')
    revalidatePath('/admin/initiation-updates')
    return { id: data, error: null }
  } catch { return { error: 'Publication could not be confirmed. Retry with the same Release ID and text to avoid a duplicate.' } }
}

export async function getInitiationPublicationHistory(): Promise<{ allowed: boolean; unavailable?: boolean; publications: { id: string; revision: string; section: string; summary: string; detail: string; createdAt: string }[] }> {
  try {
    if (!(await publicationActor())) return { allowed: false, publications: [] }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (createAdminClient() as any).from('initiation_updates').select('id,publication_key,section,summary,detail,created_at').is('user_id', null).order('created_at', { ascending: false }).limit(20)
    if (error) return { allowed: true, unavailable: true, publications: [] }
    return { allowed: true, publications: (data ?? []).map((row: { id: string; publication_key: string; section: string; summary: string; detail: string; created_at: string }) => ({ id: row.id, revision: row.publication_key, section: row.section, summary: row.summary, detail: row.detail, createdAt: row.created_at })) }
  } catch { return { allowed: false, unavailable: true, publications: [] } }
}
