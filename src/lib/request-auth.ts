import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { accessRole } from '@/lib/digital-access'
import type { UserRole } from '@/types/database'

/** One verified auth read per server render; no cross-request user cache. */
export const getRequestUser = cache(async () => {
  const client = await createClient()
  return client.auth.getUser()
})

export const getRequestIdentity = cache(async () => {
  const session = await getRequestUser()
  const user = session.data.user
  if (!user) return { ...session, profile: null, profileError: null }
  const client = await createClient()
  const { data: profile, error: profileError } = await client.from('voyager_profiles')
    .select('id, role, account_kind, registered_at, display_name, avatar_url')
    .eq('id', user.id).single()
  return { ...session, profile, profileError }
})

/** Share the verified RPC result only within this render, including failures. */
export const getRequestAccessRole = cache(async (): Promise<UserRole> => {
  const client = await createClient()
  const { data: { user }, error } = await getRequestUser()
  if (error && error.name !== 'AuthSessionMissingError') throw new Error('Access could not be verified.')
  if (!user) return 'guest'
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- The effective-access RPC is not in the generated types yet.
  const result = await (client as any).rpc('effective_access_role')
  if (result.error || !['guest', 'applicant', 'voyager', 'architect'].includes(result.data)) throw new Error('Member access is unavailable.')
  return accessRole(result.data, true)
})
