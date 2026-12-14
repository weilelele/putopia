import { isCronAuthorized } from '@/lib/cron-auth'
import { checkAuthorizations, type PaymentAlert } from '@/lib/payment-monitor'
import { shopifyHolds, stripeHolds } from '@/lib/payment-monitor-sources'
import { sendTrackedEmail } from '@/lib/tracked-email'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (process.env.VERCEL_ENV !== 'production') return Response.json({ error: 'Production only' }, { status: 403 })
  const recipient = process.env.PAYMENT_ALERT_EMAIL?.trim() || 'misteror.ywl@gmail.com'
  const send = (message: PaymentAlert) => sendTrackedEmail({ ...message, recipient })
  const [shopify, stripe] = await Promise.all([
    checkAuthorizations(shopifyHolds(), send),
    checkAuthorizations(stripeHolds(), send),
  ])
  const failed = shopify.failures + stripe.failures > 0
  const summary = { shopify, stripe }
  if (failed) console.error('[payment-monitor] incomplete', JSON.stringify(summary))
  else console.info('[payment-monitor] complete', JSON.stringify(summary))
  return Response.json(summary, { status: failed ? 503 : 200 })
}
