'use client'

import { useState } from 'react'
import { FloatingInitiationEntry, type InitiationEntryUpdate } from '@/components/floating-initiation-entry'
import { ArchiveSelect } from '@/components/archive-input'
import { ArchiveButton } from '@/components/archive-button'
import { PrimaryNavigation } from '@/components/primary-navigation'
import { RootBrandHeader } from '@/components/root-brand-header'
import { DashboardVoyagerHeader } from '@/components/dashboard-voyager-header'
import styles from './preview.module.css'

const states = {
  normal: undefined,
  initiation: { kind: 'initiation', summary: 'Initiation updated' },
  package: { kind: 'package', summary: 'Pack 2 shipped' },
} satisfies Record<string, InitiationEntryUpdate | undefined>

export function InitiationEntryPreview() {
  const [state, setState] = useState<keyof typeof states>('normal')
  return <>
    <main className="main" data-route-scroll>
      <RootBrandHeader />
      <div className={styles.controls}>
        <label htmlFor="entry-state">Local design preview</label>
        <ArchiveSelect id="entry-state" value={state} onChange={event => setState(event.target.value as keyof typeof states)}>
          <option value="normal">Normal</option>
          <option value="initiation">Initiation update</option>
          <option value="package">Package update</option>
        </ArchiveSelect>
        <p>Sample updates only. No account or shipment is changed.</p>
        {state !== 'normal' && <ArchiveButton variant="secondary" onClick={() => setState('normal')}>Simulate viewed</ArchiveButton>}
      </div>
      <DashboardVoyagerHeader voyager={{ role: 'applicant', name: 'Mira', avatarUrl: null, awaitingYou: 8, deviceDays: 0 }} />
      <section className={styles.context}><h2>Updates</h2><p>The floating entry repeats the original invitation’s orange surface and left edge.</p></section>
    </main>
    <PrimaryNavigation variant="bottom" activePath="/console" />
    <FloatingInitiationEntry update={states[state]} />
  </>
}
