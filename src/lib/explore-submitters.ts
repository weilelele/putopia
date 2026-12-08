import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { visibleMemberProfiles } from '@/lib/member-visibility'

export type ExploreSubmitter = { profileId: string; name: string; avatar: string | null }

/** Resolve only the fields that can appear on a public author byline. */
export async function readExploreSubmitters(ids: readonly string[]): Promise<Map<string, ExploreSubmitter>> {
  if (!ids.length) return new Map()
  const client = await createClient()
  const { data, error } = await client.from('voyager_profiles')
    .select('id,display_name,avatar_url').in('id', [...new Set(ids)])
  if (error) throw error
  const visible = await visibleMemberProfiles(data ?? [])
  return new Map(visible.map(profile => [profile.id, {
    profileId: profile.id, name: profile.display_name?.trim() || 'Unnamed operative', avatar: profile.avatar_url,
  }]))
}
