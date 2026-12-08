import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, Check, Clock3, Package } from 'lucide-react'
import { ArchivePageHeader } from '@/components/archive-page-header'
import { ArchiveSectionLabel } from '@/components/archive-section-label'
import { getMyConsoleShipments } from '@/lib/actions/device-supply'
import { getMyDeviceConsoles } from '@/lib/actions/orders'
import { DeviceViewTracker } from '@/components/device-view-tracker'
import { DevicePurchaseTerms } from '../_components/device-purchase-terms'
import styles from '../device-batches.module.css'

export const metadata: Metadata = {
  title: 'My Consoles — Multiverse Collective',
  description: 'Review your Console orders and delivery records.',
}

export const dynamic = 'force-dynamic'

export default async function MyConsolesPage() {
  const [records, shipments] = await Promise.all([getMyDeviceConsoles(), getMyConsoleShipments()])

  return (
    <main className={`main pilot-archive-page archive-collection-page ${styles.archivePage}`}>
      <DeviceViewTracker event="device_my_consoles_viewed" properties={{ owned_count: records.length }} />
      <ArchivePageHeader
        accent="CONSOLES"
        action={<Link className={styles.myConsolesLink} href="/devices">EXPLORE THE CONSOLE <ArrowRight aria-hidden size={14} /></Link>}
        title="MY"
      />

      <section className={styles.myConsolesSection}>
        <ArchiveSectionLabel>ORDERS</ArchiveSectionLabel>
        <div className={styles.ownedBatchList}>
          {records.map(({ order, packs, unitCode }) => {
            const shipment = shipments.find(record => record.orderId === order.id)
            const stages = shipment
              ? [{
                  stage_id: 'initiation-3',
                  label: 'Multiverse Console',
                  expected_window: shipment.scheduledMonth,
                  status: shipment.status,
                  tracking_url: shipment.trackingUrl,
                }]
              : packs
            const firstOpenStage = stages.findIndex(stage => stage.status !== 'delivered')

            return (
              <article className={styles.ownedBatchCard} key={order.id}>
                <header className={styles.ownedBatchIdentity}>
                  <h2>Multiverse Console</h2>
                </header>
                <div className={styles.ownedRecordFacts}>
                  <div>
                    <span>ORDER DATE</span>
                    <strong>{new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(order.paid_at ?? order.created_at))}</strong>
                  </div>
                  <div>
                    <span>ORDER</span>
                    <strong>{`MC-${order.device_batch_code ?? 'DEVICE'}-${order.id.slice(0, 8).toUpperCase()}`}</strong>
                  </div>
                  <div>
                    <span>UNIT</span>
                    <strong>{unitCode ?? 'PENDING'}</strong>
                  </div>
                </div>

                {order.product_type === 'device_batch_claim' && order.device_batch_slug === 'kyoto-one' && (
                  <DevicePurchaseTerms slug={order.device_batch_slug} />
                )}
                <div className={styles.ownedTimeline}>
                  <div className={styles.ownedTimelineHeading}><Package aria-hidden size={16} />DELIVERY</div>
                  {stages.length === 0 ? <p>Shipment details are unavailable.</p> : (
                    <ol>
                      {stages.map((stage, index) => {
                        const complete = stage.status === 'delivered'
                        return (
                          <li className={complete ? styles.ownedStageComplete : index === firstOpenStage ? styles.ownedStageNext : undefined} key={stage.stage_id}>
                            <span className={styles.ownedStageMarker}>
                              {complete ? <Check aria-hidden size={14} /> : <Clock3 aria-hidden size={14} />}
                            </span>
                            <span>
                              <strong>{stage.label}</strong>
                              <small>{stage.expected_window}</small>
                              {stage.tracking_url && <a href={stage.tracking_url} target="_blank" rel="noopener noreferrer">Track shipment</a>}
                            </span>
                            <em>{stage.status.toUpperCase()}</em>
                          </li>
                        )
                      })}
                    </ol>
                  )}
                </div>
              </article>
            )
          })}
          {records.length === 0 && <div className={styles.emptyArchive}>No confirmed Console orders.</div>}
        </div>
      </section>
    </main>
  )
}
