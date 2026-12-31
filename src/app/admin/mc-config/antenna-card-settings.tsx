'use client'

import { useEffect, useState } from 'react'
import { ArchiveButton } from '@/components/archive-button'
import { ArchiveCard } from '@/components/archive-card'
import { ArchiveField } from '@/components/archive-field'
import { ArchiveSelect } from '@/components/archive-input'
import { CARD_DESTINATIONS, cardDestination } from '@/lib/antenna-card'
import { createClient } from '@/lib/supabase/client'

export function AntennaCardSettings() {
  const [current, setCurrent] = useState('')
  const [choice, setChoice] = useState('')
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'saved' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void createClient().from('antenna_card').select('destination')
      .abortSignal(controller.signal).single().then(({ data }) => {
        if (controller.signal.aborted) return
        const target = cardDestination(data?.destination)
        if (!target) return setStatus('error')
        setCurrent(target.id)
        setChoice(target.id)
        setStatus('ready')
      })
    return () => controller.abort()
  }, [attempt])

  async function save() {
    setStatus('saving')
    // Only an Architect can update this row. Confirm the returned value, since
    // a rejected write under RLS may match zero rows without a transport error.
    const { data } = await createClient().from('antenna_card')
      .update({ destination: choice }).eq('singleton', true).eq('destination', current)
      .select('destination').single()
    if (data?.destination !== choice) return setStatus('error')
    setCurrent(data.destination)
    setStatus('saved')
  }

  return (
    <ArchiveCard id="antenna-card" className="mb-6 grid gap-4 p-4">
      <h2 className="font-bold">ANTENNA CARD</h2>
      <ArchiveField htmlFor="card-destination" label="QR destination"
        helpText="Applies to all printed Antenna cards. NFC links and regular site visits stay unchanged.">
        <ArchiveSelect value={choice} disabled={status === 'loading' || status === 'saving' || status === 'error'}
          onChange={event => { setChoice(event.target.value); setStatus('ready') }}>
          {!choice && <option value="">{status === 'loading' ? 'Loading…' : 'Unavailable'}</option>}
          {CARD_DESTINATIONS.map(target =>
            <option key={target.id} value={target.id}>{target.label} ({target.path})</option>
          )}
        </ArchiveSelect>
      </ArchiveField>
      {status === 'error' ? <>
        <p role="alert">{current ? 'Could not confirm the change.' : 'Could not load the destination.'} Reload to check the current setting.</p>
        <ArchiveButton variant="secondary" onClick={() => { setStatus('loading'); setAttempt(n => n + 1) }}>Reload setting</ArchiveButton>
      </> : current && <>
        <p role="status">{status === 'saved' ? 'Saved. ' : ''}Current destination · {cardDestination(current)?.label}</p>
        <ArchiveButton loading={status === 'saving'} disabled={current === choice} onClick={save}>Save destination</ArchiveButton>
      </>}
    </ArchiveCard>
  )
}
