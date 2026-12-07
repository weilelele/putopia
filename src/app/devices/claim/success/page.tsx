import { DevicePurchaseTracking } from '@/components/device-purchase-tracking'
import { getDevicePurchaseEvent } from '@/lib/device-purchase-event'
import { DeviceViewTracker } from '@/components/device-view-tracker'
import { ArchiveCard } from '@/components/archive-card'
import { ArchiveLinkButton } from '@/components/archive-link-button'
import { ArchivePageHeader } from '@/components/archive-page-header'
import { getMyDeviceOrderBySession } from '@/lib/actions/orders'
import { formatStripeMinorUnits } from '@/lib/device-checkout'

export const dynamic = 'force-dynamic'

type SuccessPageProps = {
  searchParams: Promise<{ session_id?: string | string[] }>
}

export default async function DeviceClaimSuccessPage({ searchParams }: SuccessPageProps) {
  const query = await searchParams
  const sessionId = typeof query.session_id === 'string' ? query.session_id : ''
  const order = sessionId ? await getMyDeviceOrderBySession(sessionId) : null
  const confirmed = !!order && ['paid', 'preparing', 'shipped', 'delivered'].includes(order.status)
  const pending = order?.status === 'pending'

  return (
    <main className="main join-success-page">
      <DevicePurchaseTracking event={getDevicePurchaseEvent(order)} pending={pending} />
      <DeviceViewTracker event="device_claim_success_viewed" properties={{
        batch_slug: order?.device_batch_slug ?? null, order_status: order?.status ?? 'not_found', confirmed, pending,
      }} />
      <div className="join-success-shell">

        <ArchiveCard className="join-success-card device-claim-success-card">
          <ArchivePageHeader
            accent={confirmed ? 'SECURED.' : pending ? 'PROCESSING.' : 'UNVERIFIED.'}
            title="CONSOLE ORDER"
          />

          <p className="join-success-copy">
            {confirmed
              ? 'Your Console order is confirmed.'
              : pending
                ? 'Stripe has returned your checkout. We are waiting for final payment confirmation.'
                : 'We could not verify a Console order for this account.'}
          </p>

          {order && (
            <dl className="join-success-records">
              <div>
                <dt>Distribution</dt>
                <dd>{order.pack_count} packs</dd>
              </div>
              {order.device_unit_code && (
                <div>
                  <dt>Assigned Unit</dt>
                  <dd>{order.device_unit_code}</dd>
                </div>
              )}
              <div>
                <dt>Payment</dt>
                <dd className="join-success-status">{order.status.replaceAll('_', ' ')}</dd>
              </div>
              {order.amount != null && (
                <div>
                  <dt>Total</dt>
                  <dd>{formatStripeMinorUnits(order.amount, order.currency)}</dd>
                </div>
              )}
            </dl>
          )}

          <div className="device-claim-success-actions">
            <ArchiveLinkButton
              fullWidth
              href={confirmed ? '/devices/my-consoles' : order ? '/profile' : '/devices'}
              variant="secondary"
            >
              {confirmed ? 'VIEW MY CONSOLES' : order ? 'VIEW MY ORDERS' : 'EXPLORE THE CONSOLE'}
            </ArchiveLinkButton>
          </div>
        </ArchiveCard>
      </div>
    </main>
  )
}
