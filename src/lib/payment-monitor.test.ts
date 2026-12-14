import type Stripe from 'stripe'
import { describe, expect, it } from 'vitest'
import { checkAuthorizations, overdueShopify, overdueStripe, paymentAlert, type MonitoredOrder } from './payment-monitor'

const time = Date.parse('2026-12-01T12:00:00Z')
const now = time + 600_001
const money = { presentmentMoney: { amount: '460.00', currencyCode: 'USD' } }
const auth = {
  id: 'gid://shopify/OrderTransaction/22', test: false, status: 'SUCCESS', kind: 'AUTHORIZATION',
  createdAt: new Date(time - 30_000).toISOString(), processedAt: new Date(time).toISOString(),
  authorizationExpiresAt: null, parentTransaction: null, amountSet: money, totalUnsettledSet: money,
}
const order: MonitoredOrder = { id: 'gid://shopify/Order/11', name: '#1011', test: false,
  cancelledAt: null, displayFinancialStatus: 'AUTHORIZED', transactions: [auth] }
const intent = { id: 'pi_fixture', status: 'requires_capture', livemode: true, currency: 'usd',
  amount_capturable: 48800, created: time / 1000 - 6000,
  latest_charge: { id: 'ch_fixture', created: time / 1000, status: 'succeeded', livemode: true, paid: true },
} as Stripe.PaymentIntent

describe('production payment alerts', () => {
  it('uses successful authorization time and a strict ten-minute threshold without a local reservation', () => {
    expect(overdueShopify(order, now - 1)).toEqual([])
    expect(overdueStripe(intent, now - 1)).toEqual([])
    expect(paymentAlert(overdueShopify(order, now)[0])).toMatchObject({
      subject: expect.stringContaining('#1011'), text: expect.stringContaining('USD 460.00'),
      eventKey: 'payment-overdue:Shopify:22',
    })
    expect(paymentAlert(overdueStripe(intent, now)[0])).toMatchObject({
      text: expect.stringContaining('USD 488.00'), eventKey: 'payment-overdue:Stripe:ch_fixture',
    })
  })

  it('ignores refused, canceled, expired, captured, test and voided payments', () => {
    for (const patch of [{ test: true }, { cancelledAt: auth.createdAt }, { displayFinancialStatus: 'PAID' },
      { transactions: [{ ...auth, status: 'FAILURE' }] }, { transactions: [{ ...auth, test: true }] },
      { transactions: [{ ...auth, authorizationExpiresAt: auth.processedAt }] },
      { transactions: [auth, { ...auth, kind: 'VOID', parentTransaction: { id: auth.id } }] },
      { transactions: [{ ...auth, totalUnsettledSet: null }, { ...auth, kind: 'CAPTURE', parentTransaction: { id: auth.id } }] },
    ]) expect(overdueShopify({ ...order, ...patch }, now)).toEqual([])
    for (const patch of [{ livemode: false }, { status: 'succeeded' }, { status: 'canceled' }, { amount_capturable: 0 }] as const) {
      expect(overdueStripe({ ...intent, ...patch }, now)).toEqual([])
    }
  })

  it('alerts on an unsettled authorization even during a pending capture', () => {
    expect(overdueShopify({ ...order, transactions: [auth,
      { ...auth, kind: 'CAPTURE', status: 'PENDING', parentTransaction: { id: auth.id } }] }, now)).toHaveLength(1)
    expect(overdueShopify({ ...order, displayFinancialStatus: 'PARTIALLY_PAID', transactions: [
      { ...auth, totalUnsettledSet: { presentmentMoney: { ...money.presentmentMoney, amount: '10' } } },
    ] }, now)[0].amount).toBe('USD 10')
  })

  it('deduplicates repeated pages, uses stable retry keys, and surfaces delivery and source failures', async () => {
    async function* source() {
      yield* overdueShopify(order, now)
      yield* overdueShopify(order, now + 60000)
      yield* overdueStripe(intent, now)
      throw new Error('provider offline')
    }
    const keys: string[] = []
    const result = await checkAuthorizations(source(), async message => {
      keys.push(message.eventKey)
      if (keys.length === 1) throw new Error('email offline')
      return { sent: true, error: null }
    })
    expect(result).toEqual({ overdue: 2, sent: 1, failures: 2 })
    expect(keys[0]).toBe(paymentAlert(overdueShopify(order, now + 120000)[0]).eventKey)
  })
})
