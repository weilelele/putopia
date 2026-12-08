'use server'
import { getRequestAccessRole } from '@/lib/request-auth'
import type { UserRole } from '@/types/database'

/** Same no-argument DB decision used by RLS. No role fallback grants membership. */
export async function getMyDigitalAccessRole(): Promise<UserRole> {
  return getRequestAccessRole()
}
