'use client'

import { useCallback, useRef, useState } from 'react'
import { IntegratedFeedPreview } from '../voyager-feed-integrated/preview'
import { InitiationUpdatesSession } from '@/components/initiation-updates-provider'
import { InitiationEntry } from '@/components/site-initiation-entry'
import { DashboardVoyagerHeader } from '@/components/dashboard-voyager-header'
import { PrimaryNavigation } from '@/components/primary-navigation'
import { RootBrandHeader } from '@/components/root-brand-header'
import type { InitiationUpdatesResult } from '@/lib/initiation-updates'

const previewPaths: Record<string, string> = {
  dashboard: '/console', feed: '/voyagers', detail: '/voyagers/posts/example',
  intel: '/intel', devices: '/devices', worlds: '/worlds', profile: '/profile',
  initiation: '/voyager-initiation', task: '/signal/local-preview',
}

const USER = '00000000-0000-4000-8000-000000000001'
/** Real components and provider; payment/update services are entirely in memory. */
export function FeedComposeLayoutPreview({ initialScreen = 'dashboard', initialPaid = false }: { initialScreen?: string; initialPaid?: boolean }) {
  const [screen, setScreen] = useState(Object.hasOwn(previewPaths, initialScreen) ? initialScreen : 'dashboard')
  const paid = useRef(initialPaid)
  const unavailable = useRef(false)
  const viewed = useRef(false)
  const [hasPaid, setPaid] = useState(initialPaid)
  const load = useCallback(async (): Promise<InitiationUpdatesResult> => {
    if (unavailable.current) return { status: 'unavailable', userId: USER, hasPaid: paid.current }
    return ({
    status: 'ready', userId: USER, hasPaid: paid.current, updates: paid.current && !viewed.current ? [{
      id: '00000000-0000-4000-8000-000000000011', kind: 'package', section: 'pack_2',
      summary: 'Pack 2 shipped', detail: null, personal: true, createdAt: '2026-12-08T03:00:00Z',
    }] : [],
    })
  }, [])
  const pathname = previewPaths[screen]
  return <InitiationUpdatesSession userId={USER} load={load}>
    <div data-qa-controls style={{ position: 'fixed', top: 0, zIndex: 60, background: 'var(--color-deep)' }}>
      {Object.keys(previewPaths).map(value => <button key={value} onClick={() => setScreen(value)}>{value}</button>)}
      <button onClick={() => { paid.current = !paid.current; setPaid(paid.current); window.dispatchEvent(new Event('focus')) }}>{hasPaid ? 'Set unpaid' : 'Confirm payment'}</button>
      <button onClick={() => { viewed.current = true; window.dispatchEvent(new Event('focus')) }}>Mark update viewed</button>
      <button onClick={() => { unavailable.current = true; paid.current = true; setPaid(true); window.dispatchEvent(new Event('focus')) }}>Confirm payment during update outage</button>
    </div>
    {screen === 'dashboard' ? <main className="main" data-route-scroll><RootBrandHeader /><DashboardVoyagerHeader voyager={{role: hasPaid ? 'voyager' : 'applicant', name: 'Fly LINK', avatarUrl: null, awaitingYou: 0, deviceDays: 0}} /></main>
      : screen === 'feed' || screen === 'detail' ? <IntegratedFeedPreview controls={false} postId={screen === 'detail' ? '20000000-0000-4000-8000-000000000001' : undefined} />
        : <main className="main" data-route-scroll><RootBrandHeader /><h1>{screen}</h1><p>Local navigation fixture. No database writes.</p></main>}
    <PrimaryNavigation variant="bottom" activePath={pathname} />
    <InitiationEntry pathname={pathname} />
  </InitiationUpdatesSession>
}
