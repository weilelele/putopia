import 'server-only'
import { shopifyLiveAdminQuery } from './shopify-live-reconciliation'
import { createAdminClient } from './supabase/server'
import { matchesOriginalCart, type ShopifyCartIdentity } from './shopify-live-order'
import { shopifyLiveShop } from './shopify-checkout-url'
import { getStripe } from './stripe'
import { overdueShopify, overdueStripe, type MonitoredOrder } from './payment-monitor'

const query = `query UncollectedOrders($after: String) {
  orders(first: 10, after: $after, query: "financial_status:authorized OR financial_status:partially_paid OR financial_status:pending") {
    pageInfo { hasNextPage endCursor }
    nodes {
      id name test cancelledAt displayFinancialStatus
      transactions {
        id kind status test processedAt createdAt authorizationExpiresAt parentTransaction { id }
        amountSet { presentmentMoney { amount currencyCode } }
        totalUnsettledSet { presentmentMoney { amount currencyCode } }
      }
    }
  }
}`

type OrdersPage = { orders: { nodes: MonitoredOrder[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } }

// Check provider cart format drift against recent settled orders. No PII, URL,
// order ID or cart token in logs. This probe never gates a payment or an alert.
let nextCartCheck = 0
async function checkCartIdentity(api: Awaited<ReturnType<typeof shopifyLiveAdminQuery>>) {
  if (Date.now() < nextCartCheck) return
  nextCartCheck = Date.now() + 3600_000
  const { data, error } = await createAdminClient().from('initiation_shopify_checkouts' as never)
    .select('checkout_url,shopify_order_id').eq('shop', shopifyLiveShop).eq('reference_version', 2)
    .not('capture_id', 'is', null).gte('capture_attempted_at', new Date(Date.now() - 30 * 86400000).toISOString())
    .order('capture_attempted_at', { ascending: false }).limit(5).abortSignal(AbortSignal.timeout(3000))
  if (error) throw error
  const rows = data as { checkout_url: string; shopify_order_id: string }[]
  if (!rows.length) return
  const { nodes } = await api.graphql<{ nodes: (ShopifyCartIdentity | null)[] }>(
    'query RecentCarts($ids: [ID!]!) { nodes(ids: $ids) { ... on Order { id test cartToken } } }',
    { ids: rows.map(row => row.shopify_order_id) })
  const matches = rows.filter(row => nodes.some(node => node?.test === false && node.id === row.shopify_order_id
    && matchesOriginalCart(row.checkout_url, node.cartToken))).length
  const result = { checked: rows.length, matches, missing: nodes.filter(node => !node?.cartToken).length }
  if (matches === rows.length) console.info('[payment-monitor] cart check', JSON.stringify(result))
  else console.warn('[payment-monitor] cart mismatch', JSON.stringify(result))
}

// Scan the providers directly. Missing local orders and failed webhooks must not hide a hold.
export async function* shopifyHolds() {
  const clientId = process.env.SHOPIFY_LIVE_CLIENT_ID, clientSecret = process.env.SHOPIFY_LIVE_CLIENT_SECRET
  if (!clientId || !clientSecret) throw new Error('Missing Shopify credentials')
  const api = await shopifyLiveAdminQuery({ shop: shopifyLiveShop, clientId, clientSecret })
  let after: string | null = null
  do {
    const page: OrdersPage = await api.graphql<OrdersPage>(query, { after })
    for (const order of page.orders.nodes) yield* overdueShopify(order, Date.now())
    const { hasNextPage, endCursor } = page.orders.pageInfo
    if (!hasNextPage) break
    if (!endCursor || after === endCursor) throw new Error('Incomplete Shopify scan')
    after = endCursor
  } while (after)
  try { await checkCartIdentity(api) } catch { console.warn('[payment-monitor] cart check unavailable') }
}

export async function* stripeHolds() {
  const stripe = getStripe()
  if (!stripe || !/^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY ?? '')) throw new Error('Missing live Stripe credentials')
  const options = { timeout: 8000, maxNetworkRetries: 1 }
  // Search can lag a capture. Re-read each candidate, including its current charge, before alerting.
  for await (const candidate of stripe.paymentIntents.search({ query: "status:'requires_capture'", limit: 100 }, options)) {
    const current = await stripe.paymentIntents.retrieve(candidate.id, { expand: ['latest_charge'] }, options)
    yield* overdueStripe(current, Date.now())
  }
}
