import type Stripe from 'stripe'
import { shopifyLiveShop } from './shopify-checkout-url'

const thresholdMs = 10 * 60_000
type Alert = {
  provider: 'Shopify' | 'Stripe'
  authorization: string
  reference: string
  amount: string
  authorizedAt: number
  link: string
}

type Transaction = {
  id: string; kind: string; status: string; test: boolean
  processedAt: string | null; createdAt: string; authorizationExpiresAt: string | null
  parentTransaction: { id: string } | null
  amountSet: { presentmentMoney: { amount: string; currencyCode: string } }
  totalUnsettledSet: Transaction['amountSet'] | null
}
export type MonitoredOrder = {
  id: string; name: string; test: boolean; cancelledAt: string | null
  displayFinancialStatus: string; transactions: Transaction[]
}

export function overdueShopify(order: MonitoredOrder, now: number): Alert[] {
  const number = order.id.match(/^gid:\/\/shopify\/Order\/(\d+)$/)?.[1]
  if (!number || order.test || order.cancelledAt ||
    !['AUTHORIZED', 'PARTIALLY_PAID', 'PENDING'].includes(order.displayFinancialStatus)) return []
  const successful = order.transactions.filter(tx => !tx.test && tx.status === 'SUCCESS')
  return successful.flatMap(tx => {
    if (tx.kind !== 'AUTHORIZATION' || !/^gid:\/\/shopify\/OrderTransaction\/\d+$/.test(tx.id)) return []
    const authorizedAt = Date.parse(tx.processedAt ?? tx.createdAt)
    if (!Number.isFinite(authorizedAt) || now - authorizedAt <= thresholdMs
      || (tx.authorizationExpiresAt && Date.parse(tx.authorizationExpiresAt) <= now)) return []
    const children = successful.filter(child => child.parentTransaction?.id === tx.id)
    if (children.some(child => child.kind === 'VOID')) return []
    // A submitted capture is still outstanding until Shopify confirms success.
    if (!tx.totalUnsettledSet && children.some(child => child.kind === 'CAPTURE')) return []
    const money = (tx.totalUnsettledSet ?? tx.amountSet).presentmentMoney
    if (!/^[A-Z]{3}$/.test(money.currencyCode) || !/^\d+(\.\d+)?$/.test(money.amount) || Number(money.amount) <= 0) return []
    return [{
      provider: 'Shopify' as const, authorization: tx.id.split('/').pop()!,
      reference: /^#\d+$/.test(order.name) ? order.name : number,
      amount: money.currencyCode + ' ' + money.amount, authorizedAt,
      link: 'https://admin.shopify.com/store/' + shopifyLiveShop.split('.')[0] + '/orders/' + number,
    }]
  })
}

export function overdueStripe(intent: Stripe.PaymentIntent, now: number): Alert[] {
  if (!intent.livemode || intent.status !== 'requires_capture' || intent.amount_capturable <= 0) return []
  const charge = intent.latest_charge
  if (!charge || typeof charge === 'string') throw new Error('Missing charge evidence')
  if (!charge.livemode || !charge.paid || charge.status !== 'succeeded' || charge.refunded) return []
  // An intent can predate the successful authorization by hours or days.
  const authorizedAt = charge.created * 1000
  const expires = charge.payment_method_details?.card?.capture_before
  if (now - authorizedAt <= thresholdMs || (expires && expires * 1000 <= now)) return []
  if (!/^pi_\w+$/.test(intent.id) || !/^ch_\w+$/.test(charge.id) || !/^[a-z]{3}$/.test(intent.currency)) throw new Error('Invalid intent')
  const currency = intent.currency.toUpperCase()
  const amount = currency === 'USD' ? 'USD ' + (intent.amount_capturable / 100).toFixed(2)
    : currency + ' ' + intent.amount_capturable + '（最小货币单位）'
  return [{ provider: 'Stripe', authorization: charge.id, reference: intent.id, amount, authorizedAt,
    link: 'https://dashboard.stripe.com/payments/' + intent.id }]
}

export function paymentAlert(alert: Alert) {
  const time = new Date(alert.authorizedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
  const subject = '[Putopia] ' + alert.provider + ' ' + alert.reference + ' 授权超过 10 分钟未收款'
  const summary = alert.provider + ' ' + alert.reference + ' 仍有 ' + alert.amount + ' 未收取。授权时间为北京时间 ' + time + '。'
  const note = '请先核对最新收款状态和账号权益，避免重复扣款。'
  return {
    eventKey: 'payment-overdue:' + alert.provider + ':' + alert.authorization,
    category: 'payment_authorization_overdue', subject,
    text: [summary, note, alert.link].join('\n'),
    html: '<p>' + summary + '</p><p>' + note + '</p><a href="' + alert.link + '">查看支付后台</a>',
  }
}

export type PaymentAlert = ReturnType<typeof paymentAlert>

// Keep the providers independent. One mail failure must not mask other authorizations.
export async function checkAuthorizations(source: AsyncIterable<Alert>,
  send: (email: PaymentAlert) => Promise<{ sent: boolean; error: string | null }>) {
  const seen = new Set<string>()
  let sent = 0, failures = 0
  try {
    for await (const alert of source) {
      const message = paymentAlert(alert)
      if (seen.has(message.eventKey)) continue
      seen.add(message.eventKey)
      try {
        const result = await send(message)
        if (result.error) failures++
        else if (result.sent) sent++
      } catch { failures++ }
    }
  } catch { failures++ }
  return { overdue: seen.size, sent, failures }
}
