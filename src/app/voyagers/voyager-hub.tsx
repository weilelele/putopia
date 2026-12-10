'use client'
import { useAuth } from '@/lib/auth-context'
import { VoyagerLogs } from '@/app/logs/logs-view'
import { SectionTracker } from '@/components/section-tracker'
import VoyagerMembers from './members'
import { VoyagerHeader } from './voyager-header'
import { VoyagerFeed } from './voyager-feed'
import type { FeedSnapshot } from '@/lib/feed-page-cache'
export function VoyagerHub({ tab, initialFeed }: { tab: 'feed' | 'members' | 'logs'; initialFeed?: FeedSnapshot }) {
  const { user } = useAuth()
  if (tab === 'feed') return <VoyagerFeed initialFeed={initialFeed} />
  return <main className="main pilot-archive-page" data-route-scroll><SectionTracker section="voyagers" /><VoyagerHeader tab={tab} profile={Boolean(user.id)} />{tab === 'members' ? <VoyagerMembers /> : <VoyagerLogs embedded />}</main>
}
