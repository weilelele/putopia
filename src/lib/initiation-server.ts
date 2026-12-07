import 'server-only'
import type { getRequestUser } from '@/lib/request-auth'
import { createAdminClient } from '@/lib/supabase/server'
import { initiationMemberStatus, initiationPurchaseKind, parseInitiationAvailability } from '@/lib/initiation-membership'
import { initiationConfigurationError } from '@/lib/initiation-config'
import { INITIATION_BATCH, INITIATION_CAPACITY, INITIAL_PACK_AMOUNT, INITIATION_UPGRADE_AMOUNT, type InitiationSnapshot, type InitiationPaymentStatus, type InitiationShipment } from '@/lib/initiation-types'
import { VOYAGER_PROFILE_VERSION } from '@/lib/voyager-intake'
import { hasActiveShopifyReservation } from './initiation-checkout-access'

/** No caller-supplied user ID. Failures are unknown, never unpaid or zero seats. */
export async function readInitiationSnapshot(session: ReturnType<typeof getRequestUser>): Promise<InitiationSnapshot> {
  const snapshot: InitiationSnapshot = {
    userId: null, role: 'guest', calibrated: false, status: 'unknown',
    availability: { batch: INITIATION_BATCH, capacity: INITIATION_CAPACITY, initiated: null, checkoutOpen: false, reason: initiationConfigurationError() },
    shipments: [], consoleClaim: { eligible: false, claimed: false, href: null },
    legacyPackPurchased: false, paymentStatus: 'unknown', error: null,
  }
  try {
    const { data: { user }, error: authError } = await session
    if (authError && authError.name !== 'AuthSessionMissingError') throw authError
    snapshot.userId = user?.id ?? null
    snapshot.status = user ? 'unknown' : 'guest'
    // schema_v83 has private tables; the verified session determines ownership.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = createAdminClient() as any
    const { data: supplyData, error: supplyError } = await admin.rpc('initiation_availability')
    const supply = parseInitiationAvailability(supplyData)
    if (supplyError || !supply) {
      snapshot.availability.reason = 'Initiation inventory is temporarily unavailable.'
    } else {
      snapshot.availability.initiated = supply.initiated
      snapshot.availability.remaining = supply.remaining
      snapshot.availability.paid = supply.paid
      snapshot.availability.granted = supply.granted
      snapshot.availability.checkoutOpen = supply.open && supply.remaining > 0 && !snapshot.availability.reason
      if (!supply.open) snapshot.availability.reason = 'Initiation checkout is not open yet.'
      else if (supply.remaining <= 0) snapshot.availability.reason = 'All S26 seats are currently allocated or reserved.'
    }
    if (!user) return snapshot
    const shipmentFields = 'id,position,title,scheduled_month,status,tracking_url,legacy_order_id'
    const readShipments = async () => {
      const query = (fields: string) => admin.from('initiation_shipments').select(fields).eq('user_id', user.id).order('scheduled_month')
      const result = await query(`${shipmentFields},tracking_number`)
      // The production app can read existing packs before v116 is applied.
      return result.error?.code === '42703' && result.error.message.includes('tracking_number')
        ? query(shipmentFields) : result
    }
    const results = await Promise.all([
      admin.from('voyager_profiles').select('role').eq('id', user.id).single(),
      admin.from('voyager_intake').select('version').eq('user_id', user.id).maybeSingle(),
      admin.rpc('eligible_legacy_initiation_order', { p_user: user.id }),
      admin.from('initiation_orders').select('id,status,order_kind,amount,price_id,expires_at').eq('user_id', user.id).order('created_at', { ascending: false }),
      admin.from('initiation_entitlements').select('order_id,active,console_claimed_at,console_order_id').eq('user_id', user.id).maybeSingle(),
      readShipments(),
      admin.from('initiation_members').select('source,active,batch').eq('user_id', user.id).maybeSingle(),
      admin.rpc('eligible_initial_initiation_order', { p_user: user.id }),
    ])
    if (results.slice(0, 3).some(result => result.error)) throw new Error('Profile or historical orders could not be loaded.')
    const [profile, intake, legacy, orders, entitlement, shipments, member, initial] = results.map(result => result.data)
    let membershipId: string | null = null
    if (process.env.INITIATION_MEMBERSHIP_ENABLED === 'true') {
      const membership = await admin.rpc('eligible_voyager_membership_order', { p_user: user.id })
      if (membership.error) throw membership.error
      membershipId = membership.data
      snapshot.membershipActive = !!membershipId
      const refunds = await admin.from('initiation_shopify_checkouts').select('order_id,refunded_amount,refund_review').in('order_id', (orders ?? []).map((order: { id: string }) => order.id))
      if (refunds.error) throw refunds.error
      snapshot.hasPackRefund = (refunds.data ?? []).some((row: { order_id: string; refunded_amount: number; refund_review: boolean }) => {
        const order = (orders ?? []).find((item: { id: string }) => item.id === row.order_id)
        return row.refund_review || (order?.order_kind !== 'membership' && row.refunded_amount > 0 && row.refunded_amount < order?.amount)
      })
    }
    snapshot.role = profile.role
    snapshot.calibrated = intake?.version === VOYAGER_PROFILE_VERSION
    snapshot.legacyPackPurchased = !!legacy || !!initial
    snapshot.ownsSeat = member?.batch === INITIATION_BATCH && member.active === true
    snapshot.hasCheckoutReservation = hasActiveShopifyReservation(orders ?? [])
    const kind = snapshot.legacyPackPurchased ? 'legacy_upgrade' : 'initial'
    snapshot.offer = { kind, amount: snapshot.legacyPackPurchased ? INITIATION_UPGRADE_AMOUNT : INITIAL_PACK_AMOUNT, currency: 'usd' }
    const offerConfig = initiationConfigurationError(kind)
    if (supply) {
      const hasCapacity = supply.remaining > 0 || !!snapshot.hasCheckoutReservation || ((!!snapshot.legacyPackPurchased || !!snapshot.membershipActive) && !!snapshot.ownsSeat)
      snapshot.availability.checkoutOpen = supply.open && hasCapacity && !offerConfig
      snapshot.availability.reason = !supply.open ? 'Initiation checkout is not open yet.' : !hasCapacity ? 'All S26 seats are currently allocated or reserved.' : offerConfig
    }
    const newRecordsUnavailable = results.slice(3).some(result => result.error)
    snapshot.status = newRecordsUnavailable ? 'unknown' : initiationMemberStatus(!!entitlement?.active, member, snapshot.legacyPackPurchased, !!membershipId)
    snapshot.purchaseKind = newRecordsUnavailable ? null : initiationPurchaseKind(orders, entitlement, initial, membershipId)
    snapshot.membershipSource = newRecordsUnavailable ? null : member?.source ?? null
    const latestStatus = orders?.[0]?.status
    snapshot.paymentStatus = (newRecordsUnavailable ? 'unknown' : snapshot.hasCheckoutReservation ? 'pending'
      : latestStatus === 'canceled' && member?.active && member.source === 'paid' ? 'paid'
      : latestStatus ?? 'none') as InitiationPaymentStatus
    snapshot.shipments = [
      ...(shipments ?? []).map((s: { id: string; position: number; title: string; scheduled_month: string; status: InitiationShipment['status']; tracking_url: string | null; tracking_number?: string | null; legacy_order_id: string | null }) => ({
        id: s.id, position: s.position, title: s.title, scheduledMonth: s.scheduled_month, status: s.status,
        trackingUrl: s.tracking_url, trackingNumber: s.tracking_number ?? null, source: s.legacy_order_id ? 'legacy_pack' as const : 'initiation' as const,
      })),

    ]
    snapshot.consoleClaim = { eligible: !!entitlement?.active, claimed: !!entitlement?.console_claimed_at, href: entitlement?.active ? (entitlement.console_claimed_at ? '/devices/my-consoles' : '/devices') : null }
    if (entitlement?.console_order_id) {
      const { data: claim, error: claimError } = await admin.from('voyager_orders').select('device_batch_slug').eq('id', entitlement.console_order_id).eq('user_id', user.id).eq('product_type', 'initiation_console_claim').maybeSingle()
      if (!claimError && claim?.device_batch_slug) {
        const { data: batch } = await admin.from('device_batches').select('slug,name').eq('slug', claim.device_batch_slug).maybeSingle()
        snapshot.consoleClaim.batch = { slug: claim.device_batch_slug, name: batch?.name ?? claim.device_batch_slug }
      }
    }
    if (newRecordsUnavailable) {
      snapshot.error = 'Initiation records are temporarily unavailable. Your historical Pack records are shown below.'
      snapshot.availability.checkoutOpen = false
      snapshot.availability.reason = snapshot.error
    }
    if (member?.active && member.source === 'granted') {
      snapshot.availability.checkoutOpen = false
      snapshot.availability.reason = 'Your granted S26 membership is already registered. Paid Voyager Packs are separate from granted membership.'
    }
    if (snapshot.hasPackRefund && snapshot.membershipActive) {
      snapshot.availability.checkoutOpen = false
      snapshot.availability.reason = 'Your Pack refund is recorded. Contact support before purchasing additional Packs.'
    }
    if (entitlement && (process.env.INITIATION_MEMBERSHIP_ENABLED !== 'true' || entitlement.active || entitlement.console_claimed_at)) {
      snapshot.availability.checkoutOpen = false
      if (!entitlement.active) snapshot.availability.reason = 'Your earlier Console payment needs review. Please contact support before another upgrade.'
    }
    return snapshot
  } catch {
    snapshot.status = 'unknown'
    snapshot.error = 'Your Initiation records are temporarily unavailable. Please try again.'
    snapshot.availability.checkoutOpen = false
    snapshot.availability.reason = snapshot.error
    return snapshot
  }
}
