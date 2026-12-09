import { describe, expect, it } from 'vitest'
import { INITIATION_DISPATCH_MONTHS, initiationShipment, initiationTracking, type InitiationShipmentRow } from './initiation-shipping'

const row: InitiationShipmentRow = {
  id: 'own-shipment', position: 1, title: 'Initial Voyager Pack', scheduled_month: '2026-10',
  status: 'dispatched', tracking_url: 'https://tools.usps.com/go/TrackConfirmAction?tLabels=TEST',
  tracking_number: ' TEST ', legacy_order_id: null,
}

describe('Initiation shipping records', () => {
  it('uses the revised S26 estimates while preserving actual fulfillment and tracking', () => {
    for (const [index, month] of INITIATION_DISPATCH_MONTHS.entries()) {
      expect(initiationShipment({ ...row, position: index + 1 })).toMatchObject({
        scheduledMonth: month, status: 'dispatched', trackingNumber: 'TEST', carrier: 'USPS', trackingUrl: row.tracking_url,
      })
    }
    expect(initiationShipment({ ...row, status: 'delivered' }).status).toBe('delivered')
  })
  it('preserves legacy provenance and does not invent missing logistics', () => {
    expect(initiationShipment({ ...row, legacy_order_id: 'legacy-order', tracking_number: null, tracking_url: null })).toMatchObject({
      source: 'legacy_pack', trackingNumber: null, trackingUrl: null, carrier: null,
    })
  })
  it('rejects unsafe links and does not identify lookalike hosts as carriers', () => {
    for (const url of ['javascript:alert(1)', 'http://usps.com', 'https://user:password@usps.com', '/track']) {
      expect(initiationTracking(url)).toEqual({ url: null, carrier: null })
    }
    expect(initiationTracking('https://usps.com.example.org/track').carrier).toBeNull()
    expect(initiationTracking('https://notusps.com/track').carrier).toBeNull()
    expect(initiationTracking('https://www.ups.com/track').carrier).toBe('UPS')
    expect(initiationTracking('https://carrier.example/track')).toEqual({ url: 'https://carrier.example/track', carrier: null })
  })
})
