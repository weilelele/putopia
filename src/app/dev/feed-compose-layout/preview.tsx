'use client'

import { useCallback, useRef, useState } from 'react'
import { IntegratedFeedPreview } from '../voyager-feed-integrated/preview'
import { InitiationUpdatesSession } from '@/components/initiation-updates-provider'
import { InitiationEntry } from '@/components/site-initiation-entry'
import { DashboardVoyagerHeader } from '@/components/dashboard-voyager-header'
import { PrimaryNavigation } from '@/components/primary-navigation'
import { RootBrandHeader } from '@/components/root-brand-header'
import type { UserRole } from '@/types/database'
import type { InitiationUpdatesResult } from '@/lib/initiation-updates'

const previewPaths: Record<string, string> = {
  dashboard: '/console', feed: '/voyagers', detail: '/voyagers/posts/example',
  intel: '/intel', devices: '/devices', worlds: '/worlds', profile: '/profile',
  initiation: '/voyager-initiation', task: '/signal/local-preview',
}

const previewRoles: Record<string, UserRole> = { guest: 'guest', applicant: 'applicant', voyager: 'voyager', architect: 'architect' }

const USER = '00000000-0000-4000-8000-000000000001'
/** Real components and provider; roles and notification services stay in memory. */
export function FeedComposeLayoutPreview({ initialScreen = 'dashboard', initialRole = 'applicant', initialPaid = false }: { initialScreen?: string; initialRole?: string; initialPaid?: boolean }) {
  const [screen, setScreen] = useState(Object.hasOwn(previewPaths, initialScreen) ? initialScreen : 'dashboard')
  const unavailable = useRef(false)
  const viewed = useRef(false)
  const unread = useRef(false)
  const [role, setRole] = useState<UserRole>(previewRoles[initialRole] ?? 'applicant')
  const [loading, setLoading] = useState(false)
  const load = useCallback(async (): Promise<InitiationUpdatesResult> => {
    if (unavailable.current) return { status: 'unavailable' }
    return ({
    status: 'ready', userId: USER, updates: unread.current && !viewed.current ? [{
      id: '00000000-0000-4000-8000-000000000011', kind: 'package', section: 'pack_2',
      summary: 'Pack 2 shipped', detail: null, personal: true, createdAt: '2026-12-08T03:00:00Z',
    }] : [],
    })
  }, [])
  const pathname = previewPaths[screen]
  return <InitiationUpdatesSession userId={role === 'guest' ? null : USER} load={load}>
    <div data-qa-controls style={{ position: 'fixed', top: 0, zIndex: 60, maxWidth: 220, maxHeight: 120, overflow: 'auto', background: 'var(--color-deep)' }}>
      {Object.keys(previewPaths).map(value => <button key={value} onClick={() => setScreen(value)}>{value}</button>)}
      <label>Preview role <select aria-label="Preview role" value={role} onChange={event => setRole(previewRoles[event.target.value])}>{Object.keys(previewRoles).map(value => <option key={value}>{value}</option>)}</select></label>
      <label><input type="checkbox" aria-label="Auth loading" checked={loading} onChange={event => setLoading(event.target.checked)} />Auth loading</label>
      <output data-qa-history>{initialPaid ? 'past-payment' : 'no-payment'}</output>
      <button onClick={() => { viewed.current = false; unread.current = true; window.dispatchEvent(new Event('focus')) }}>New package update</button>
      <button onClick={() => { viewed.current = true; window.dispatchEvent(new Event('focus')) }}>Mark update viewed</button>
      <button onClick={() => { unavailable.current = !unavailable.current; window.dispatchEvent(new Event('focus')) }}>Toggle notification outage</button>
    </div>
    {screen === 'dashboard' ? <main className="main" data-route-scroll><RootBrandHeader />{role === 'guest' ? <h1>Welcome, explorer</h1> : <DashboardVoyagerHeader voyager={{role, name: 'Fly LINK', avatarUrl: null, awaitingYou: 0, deviceDays: 0}} />}</main>
      : screen === 'feed' || screen === 'detail' ? <IntegratedFeedPreview controls={false} postId={screen === 'detail' ? '20000000-0000-4000-8000-000000000001' : undefined} />
        : <main className="main" data-route-scroll><RootBrandHeader /><h1>{screen}</h1><p>Local navigation fixture. No database writes.</p></main>}
    <PrimaryNavigation variant="bottom" activePath={pathname} />
    <InitiationEntry pathname={pathname} role={role} loading={loading} />
  </InitiationUpdatesSession>
}
