import { describe, expect, it } from 'vitest'
import { createInitiationReadMeter, initiationEntryUpdate, initiationUpdateHref, parseInitiationUpdates, readableInitiationUpdates, validUpdateIds, type InitiationUpdate } from './initiation-updates'
import type { InitiationSnapshot } from './initiation-types'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const shipment: InitiationUpdate = { id: id(1), kind: 'package', section: 'pack_2', summary: 'Pack 2 shipped', detail: null, personal: true, createdAt: '2026-12-08T03:00:00Z' }
const content: InitiationUpdate = { ...shipment, id: id(2), kind: 'initiation', section: 'intro', summary: 'Initiation updated', personal: false, detail: 'Published information.' }
const member: InitiationUpdate = { ...content, id: id(3), personal: true }
const snapshot = { userId: id(7), status: 'initiated', notificationRevisions: [member.id], shipments: [{ notificationRevision: shipment.id }] } as InitiationSnapshot

describe('Initiation updates', () => {
  it('accepts exact bounded event IDs, not arbitrary account or timestamp values', () => {
    expect(validUpdateIds([id(1)])).toBe(true)
    for (const value of [[], [null], ['now'], Array(21).fill(id(1)), null]) expect(validUpdateIds(value)).toBe(false)
  })
  it('rejects malformed or unavailable data instead of interpreting it as no updates', () => {
    expect(parseInitiationUpdates([])).toEqual([])
    expect(parseInitiationUpdates([shipment, content])).toEqual([shipment, content])
    for (const value of [null, {}, [{ ...shipment, section: 'checkout' }], [{ ...shipment, createdAt: 'bad' }], [{ ...shipment, personal: 'true' }], [{ ...shipment, summary: '' }]]) expect(parseInitiationUpdates(value)).toBeNull()
  })
  it('links to the corresponding visible update, including multi-update summaries', () => {
    expect(initiationUpdateHref()).toBe('/voyager-initiation')
    expect(initiationUpdateHref(shipment)).toBe(`/voyager-initiation#initiation-update-${shipment.id}`)
    expect(initiationEntryUpdate([])).toBeUndefined()
    expect(initiationEntryUpdate([shipment])).toEqual({ kind: 'package', summary: 'Pack 2 shipped' })
    expect(initiationEntryUpdate([shipment, content])?.summary).toBe('2 updates')
  })
  it('keeps entry labels concise while the corresponding notice retains the full content title', () => {
    expect(initiationEntryUpdate([{ ...content, summary: 'A detailed publication title explaining a new Initiation release' }])?.summary).toBe('Initiation updated')
    expect(initiationEntryUpdate([{ ...shipment, summary: 'Pack 2 tracking updated' }])?.summary).toBe('Pack 2 updated')
    expect(content.summary).toBe('Initiation updated')
  })
  it('renders only personal revisions actually present in the account snapshot', () => {
    expect(readableInitiationUpdates([shipment, content, member], snapshot)).toEqual([shipment, content, member])
    const stale = { ...shipment, id: id(4) }
    expect(readableInitiationUpdates([stale, content], snapshot)).toEqual([content])
    expect(readableInitiationUpdates([member], { ...snapshot, notificationRevisions: [] })).toEqual([])
    expect(readableInitiationUpdates([content], { ...snapshot, userId: null })).toEqual([])
    expect(readableInitiationUpdates([content], { ...snapshot, status: 'unknown' })).toEqual([])
  })
  it('requires 1.5 continuous seconds of readable foreground exposure', () => {
    const sample = createInitiationReadMeter()
    expect(sample(0, true)).toBe(false)
    expect(sample(1499, true)).toBe(false)
    expect(sample(1500, true)).toBe(true)
  })
  it('restarts dwell after leaving view, opening a modal, blur or a hidden document', () => {
    const sample = createInitiationReadMeter()
    sample(0, true)
    expect(sample(1400, false)).toBe(false)
    expect(sample(4000, true)).toBe(false)
    expect(sample(5499, true)).toBe(false)
    expect(sample(5500, true)).toBe(true)
  })
})
