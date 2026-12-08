'use client'

import { useCallback, useRef, useState } from 'react'
import { InitiationView } from '@/app/voyager-initiation/initiation-view'
import { fixture } from '../voyager-initiation/fixtures'
import { InitiationUpdatesSession, useInitiationUpdates } from '@/components/initiation-updates-provider'
import { FloatingInitiationEntry } from '@/components/floating-initiation-entry'
import { DashboardVoyagerHeader } from '@/components/dashboard-voyager-header'
import { ArchiveButton } from '@/components/archive-button'
import { PrimaryNavigation } from '@/components/primary-navigation'
import { RootBrandHeader } from '@/components/root-brand-header'
import { initiationEntryUpdate, initiationUpdateHref, type InitiationUpdate, type InitiationUpdatesResult, type InitiationUpdateReadResult } from '@/lib/initiation-updates'
import styles from './preview.module.css'
import { InitiationUpdateEditor } from '@/app/admin/initiation-updates/update-editor'

const USER = '00000000-0000-4000-8000-000000000001'
const OTHER_USER = '00000000-0000-4000-8000-000000000002'
const packageUpdate: InitiationUpdate = { id: '00000000-0000-4000-8000-000000000011', kind: 'package', section: 'pack_2', summary: 'Pack 2 shipped', detail: null, personal: true, createdAt: '2026-12-08T03:00:00Z' }
const contentUpdate: InitiationUpdate = { id: '00000000-0000-4000-8000-000000000012', kind: 'initiation', section: 'intro', summary: 'Initiation updated', detail: 'Local fixture: the latest Initiation information appears here. This is not a published announcement.', personal: false, createdAt: '2026-12-08T02:00:00Z' }

function Invitation() {
  const updates = useInitiationUpdates()
  return <FloatingInitiationEntry update={initiationEntryUpdate(updates)} href={initiationUpdateHref(updates[0])} />
}

/** Uses the real provider, page and reading observer; all services stay in memory. */
export function InitiationUpdatesPreview() {
  const [userId, setUserId] = useState(USER)
  const account = useRef(USER)
  const [screen, setScreen] = useState<'dashboard' | 'initiation' | 'editor'>('dashboard')
  const [publications, setPublications] = useState(0)
  const [events, setEvents] = useState([packageUpdate, contentUpdate])
  const eventsRef = useRef(events)
  const receipts = useRef(new Set<string>())
  const [readIds, setReadIds] = useState<string[]>([])
  const [failReads, setFailReads] = useState(false)
  const fail = useRef(false)
  const [requestCount, setRequestCount] = useState(0)
  const load = useCallback(async (): Promise<InitiationUpdatesResult> => ({ status: 'ready', userId: account.current,
    updates: account.current === USER ? eventsRef.current.filter(event => !receipts.current.has(event.id)) : [],
  }), [])
  const read = useCallback(async (expected: string, ids: string[]): Promise<InitiationUpdateReadResult> => {
    setRequestCount(count => count + 1)
    if (fail.current) return { status: 'unavailable' }
    if (account.current !== expected) return { status: 'signed_out' }
    for (const id of ids) receipts.current.add(id)
    setReadIds([...receipts.current])
    return { status: 'ready', userId: account.current, acknowledged: ids }
  }, [])
  const snapshot = { ...fixture('initiated'), userId, shipments: fixture('initiated').shipments.map(shipment => ({ ...shipment, ...(shipment.position === 2 && events[0].id.endsWith('13') ? { status: 'delivered' as const } : {}), notificationRevision: shipment.position === 2 ? events.find(event => event.section === 'pack_2')?.id : undefined })) }
  const switchAccount = () => {
    account.current = userId === USER ? OTHER_USER : USER
    setUserId(account.current)
    setScreen('dashboard')
  }
  const addDelivery = () => {
    const delivery = { ...packageUpdate, id: '00000000-0000-4000-8000-000000000013', summary: 'Pack 2 delivered' }
    eventsRef.current = [delivery, contentUpdate]
    setEvents(eventsRef.current)
    window.dispatchEvent(new Event('focus'))
  }
  return <InitiationUpdatesSession key={userId} userId={userId} load={load}>
    <div className={styles.tools} aria-label="Local notification controls">
      <span>LOCAL QA · No database writes</span>
      <ArchiveButton variant="secondary" onClick={() => setScreen(screen === 'dashboard' ? 'initiation' : 'dashboard')}>{screen === 'dashboard' ? 'Open Initiation' : 'Back to Dashboard'}</ArchiveButton>
      <ArchiveButton variant="secondary" onClick={switchAccount}>Switch account</ArchiveButton>
      <ArchiveButton variant="secondary" onClick={() => setScreen('editor')}>Open publisher</ArchiveButton>
      <ArchiveButton variant="secondary" onClick={addDelivery}>New delivery update</ArchiveButton>
      <label><input type="checkbox" checked={failReads} onChange={event => { fail.current = event.target.checked; setFailReads(event.target.checked) }} />Fail read writes</label>
      <output data-qa-receipts>{JSON.stringify(readIds)}</output><output data-qa-read-requests>{requestCount}</output>
      <output data-qa-publications>{publications}</output>
    </div>
    {screen === 'editor' ? <main className="main" data-route-scroll><RootBrandHeader /><h1>Local publisher preview</h1><InitiationUpdateEditor publish={async () => { setPublications(count => count + 1); return { id: contentUpdate.id, error: null } }} /></main>
      : screen === 'dashboard' ? <main className="main" data-route-scroll><RootBrandHeader /><DashboardVoyagerHeader voyager={{role:'voyager',name:'Local QA',avatarUrl:null,awaitingYou:0,deviceDays:0}} /><p>Local notification flow. Open Initiation to read the actual update sections.</p></main>
      : <InitiationView key={userId} snapshot={snapshot} updates={events} onUpdateViewed={read} analyticsEnvironment="fixture" startCheckout={async () => ({status:'error',message:'Local fixture only.'})} />}
    {screen === 'dashboard' && <Invitation />}
    <PrimaryNavigation variant="bottom" activePath="/console" />
  </InitiationUpdatesSession>
}
