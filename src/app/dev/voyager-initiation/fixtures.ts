import { INITIATION_DISPATCH_MONTHS } from '@/lib/initiation-shipping'
import { INITIATION_AMOUNT, INITIATION_UPGRADE_AMOUNT } from '@/lib/initiation-pricing'
import type { InitiationSnapshot } from '@/lib/initiation-types'

export const fixtureNames = ['initial_pack', 'initial_tracking', 'complete_pack', 'upgraded', 'initial_upgrade_pending', 'guest', 'granted', 'unpaid', 'calibrated', 'legacy_pack', 'initiated', 'claimed', 'both', 'architect', 'sold_out', 'pending', 'payment_failed', 'canceled', 'refunded', 'disputed', 'payment_review', 'unknown'] as const
export type FixtureName = typeof fixtureNames[number]
export function fixture(name: FixtureName): InitiationSnapshot {
  if (name === 'initial_tracking') {
    const snapshot = fixture('initial_pack')
    snapshot.shipments[0] = { ...snapshot.shipments[0], status: 'preparing',
      trackingNumber: '9400100000000000000000', trackingUrl: 'https://example.com/tracking/9400100000000000000000' }
    return snapshot
  }
  const initiated = ['complete_pack', 'upgraded', 'initiated', 'claimed', 'both'].includes(name)
  const legacy = ['initial_pack', 'initial_upgrade_pending', 'legacy_pack', 'both', 'upgraded'].includes(name)
  return {
    userId: name === 'guest' ? null : 'local-preview', role: name === 'architect' ? 'architect' : initiated || legacy || name === 'granted' ? 'voyager' : 'applicant',
    calibrated: !['guest', 'unpaid'].includes(name), status: name === 'granted' ? 'granted' : name === 'unknown' ? 'unknown' : initiated ? 'initiated' : legacy ? 'legacy_pack' : name === 'guest' ? 'guest' : 'unpaid',
    availability: { batch: 'S26', capacity: 100, initiated: name === 'unknown' ? null : name === 'sold_out' ? 100 : name === 'granted' ? 1 : 26, checkoutOpen: false, reason: 'Fixture checkout never creates a transaction.' },
    consoleClaim: { eligible: initiated, claimed: name === 'claimed', href: initiated ? name === 'claimed' ? '/devices/my-consoles' : '/devices' : null, batch: name === 'claimed' ? { slug: 'kyoto-one', name: 'Kyoto One' } : null },
    ownsSeat: name === 'initial_pack' || name === 'initial_upgrade_pending' || initiated,
    purchaseKind: initiated ? legacy ? 'legacy_upgrade' : 'standard' : name === 'initial_pack' || name === 'initial_upgrade_pending' ? 'initial' : null,
    legacyPackPurchased: legacy,
    offer: { kind: legacy ? 'legacy_upgrade' : 'standard', amount: legacy ? INITIATION_UPGRADE_AMOUNT : INITIATION_AMOUNT, currency: 'usd' },
    paymentStatus: name === 'unknown' ? 'unknown' : name === 'pending' || name === 'initial_upgrade_pending' ? 'pending' : name === 'payment_failed' ? 'payment_failed' : name === 'refunded' ? 'refunded' : name === 'canceled' ? 'canceled' : name === 'disputed' ? 'disputed' : name === 'payment_review' ? 'payment_review' : initiated || name === 'initial_pack' ? 'paid' : 'none',
    error: name === 'unknown' ? 'Your Initiation records are temporarily unavailable. Please try again.' : null,
    shipments: [
      ...(initiated ? ['Initial Voyager Pack', 'Mysterious Widgets', 'Multiverse Console', 'A Fourth Delivery'].map((title, i) => ({ id: `fixture-${i}`, position: i + 1, title, scheduledMonth: INITIATION_DISPATCH_MONTHS[i], status: name === 'complete_pack' ? 'planned' as const : name === 'upgraded' ? (['delivered', 'delivered', 'planned', 'planned'] as const)[i] : (['delivered', 'dispatched', 'preparing', 'planned'] as const)[i], trackingUrl: i < 2 && name !== 'complete_pack' ? 'https://tools.usps.com/go/TrackConfirmAction?tLabels=FIXTURE' : null, trackingNumber: i < 2 && name !== 'complete_pack' ? 'FIXTURE-TRACKING-ONLY' : null, carrier: i < 2 && name !== 'complete_pack' ? 'USPS' : null, source: legacy && i < 2 ? 'legacy_pack' as const : 'initiation' as const })) : []),
      ...(legacy && !initiated ? [1, 2].map((position) => ({ id: `fixture-legacy-${position}`, position, title: `Initiation Pack ${position}`, scheduledMonth: INITIATION_DISPATCH_MONTHS[position - 1], status: 'planned' as const, trackingUrl: null, source: 'legacy_pack' as const })) : []),
    ],
  }
}
