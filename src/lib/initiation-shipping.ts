import type { InitiationShipment } from './initiation-types'

/** Current S26 estimates, shared by purchased records and the public offer. */
export const INITIATION_DISPATCH_MONTHS = ['2026-11', '2026-12', '2027-01', '2027-02'] as const
export const INITIATION_DISPATCH_LABELS = ['November 2026', 'December 2026', 'January 2027', 'February 2027'] as const
export const INITIATION_DISPATCH_SUMMARY = 'Package 1: November 2026; Package 2: December 2026; Package 3: January 2027; Package 4: February 2027.'

export interface InitiationShipmentRow {
  notification_revision?: string | null
  id: string
  position: number
  title: string
  scheduled_month: string
  status: InitiationShipment['status']
  tracking_url: string | null
  tracking_number?: string | null
  legacy_order_id: string | null
}

/** Only HTTPS carrier links may become clickable. Never infer a carrier from a number. */
export function initiationTracking(value: string | null) {
  try {
    const url = new URL(value ?? '')
    if (url.protocol !== 'https:' || url.username || url.password) return { url: null, carrier: null }
    const host = url.hostname.toLowerCase()
    const carriers = [['usps.com', 'USPS'], ['ups.com', 'UPS'], ['fedex.com', 'FedEx'], ['dhl.com', 'DHL']] as const
    const carrier = carriers.find(([domain]) => host === domain || host.endsWith(`.${domain}`))?.[1] ?? null
    return { url: url.href, carrier }
  } catch {
    return { url: null, carrier: null }
  }
}

export function initiationShipment(row: InitiationShipmentRow): InitiationShipment {
  const tracking = initiationTracking(row.tracking_url)
  return {
    notificationRevision: row.notification_revision ?? null,
    id: row.id, position: row.position, title: row.title,
    scheduledMonth: INITIATION_DISPATCH_MONTHS[row.position - 1] ?? row.scheduled_month,
    status: row.status, trackingUrl: tracking.url,
    trackingNumber: row.tracking_number?.trim() || null, carrier: tracking.carrier,
    source: row.legacy_order_id ? 'legacy_pack' : 'initiation',
  }
}
