import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  cartAuthorization, legacyWalletAuthorization, shopifyLiveCheckoutAttribute, shopifyLiveReservationReference, verifyShopifyLiveOrder,
  verifyShopifyLiveWebhook, withShopifyOrderVariantIdentity, type ShopifyLiveOrder,
} from './shopify-live-order'

const secret = 'test-secret'
const reservation = {
  shop:'jtuuus-k3.myshopify.com', id:'82000000-0000-4000-8000-000000000001', userId:'82000000-0000-4000-8000-000000000002',
  email:'checkout@example.com', kind:'initial' as const, variantId:'gid://shopify/ProductVariant/30',
}
const money = (amount: string) => ({ shopMoney:{amount,currencyCode:'USD'}, presentmentMoney:{amount,currencyCode:'USD'} })
const authId = 'gid://shopify/OrderTransaction/444'

describe('Shopify order snapshot identity', () => {
  const digital = () => ({ ...order(), lineItems: { pageInfo: { hasNextPage: false }, nodes: [{
    id: 'gid://shopify/LineItem/123', sku: 'VOYAGER-MEMBERSHIP-S26', quantity: 1, requiresShipping: false, lineItemGroup: null,
  }] } })
  it('uses the order snapshot instead of a product relation and preserves the source response', () => {
    const source = digital()
    const result = withShopifyOrderVariantIdentity(source, { order: { id: 886, line_items: [{ id: 123, variant_id: 30 }] } })
    expect(result.lineItems.nodes[0].variant?.id).toBe('gid://shopify/ProductVariant/30')
    expect(source.lineItems.nodes[0]).not.toHaveProperty('variant')
  })
  it('rejects foreign orders, mismatched items, missing variants and unsafe identifiers', () => {
    for (const snapshot of [
      {}, { order: { id: 887, line_items: [{ id: 123, variant_id: 30 }] } },
      { order: { id: 886, line_items: [{ id: 124, variant_id: 30 }] } },
      { order: { id: 886, line_items: [{ id: 123, variant_id: null }] } },
      { order: { id: 886, line_items: [{ id: 123, variant_id: Number.MAX_SAFE_INTEGER + 1 }] } },
      { order: { id: 886, line_items: [{ id: 123, variant_id: 30 }, { id: 123, variant_id: 31 }] } },
    ]) expect(() => withShopifyOrderVariantIdentity(digital(), snapshot)).toThrow()
  })
})

function order(): ShopifyLiveOrder {
  return {
    id:'gid://shopify/Order/886', test:false, email:reservation.email, updatedAt:'2026-11-17T00:00:00Z',
    cancelledAt:null, displayFinancialStatus:'AUTHORIZED',
    customAttributes:[{key:shopifyLiveCheckoutAttribute,value:shopifyLiveReservationReference(reservation,secret)}],
    shippingAddress:{name:'Fixture Buyer',address1:'1 Test St',address2:null,city:'Santa Clara',provinceCode:'CA',zip:'95054',countryCodeV2:'US'},
    totalPriceSet:money('38.00'),currentTotalPriceSet:money('38.00'),totalShippingPriceSet:money('0'),totalDiscountsSet:money('0'),
    lineItems:{pageInfo:{hasNextPage:false},nodes:[1,2].map(n=>({id:String(n),sku:`INITIAL-PACK-${n}`,quantity:1,requiresShipping:true,
      lineItemGroup:{id:'group',quantity:1,variantId:reservation.variantId}}))},
    transactions:[{id:authId,kind:'AUTHORIZATION',status:'SUCCESS',test:false,gateway:'shopify_payments',
      amountSet:money('38'),processedAt:null,parentTransaction:null}],refunds:[],fulfillments:[],
  }
}

describe('production Shopify payment evidence',()=>{
  it('distinguishes authorization from a full capture with the verified parent transaction',()=>{
    const remote=order()
    expect(verifyShopifyLiveOrder(remote,reservation,secret).state).toBe('authorized')
    remote.displayFinancialStatus='PAID'
    const capture={...remote.transactions[0],id:'gid://shopify/OrderTransaction/445',kind:'CAPTURE',processedAt:'2026-11-17T00:00:00Z'}
    remote.transactions.push(capture)
    expect(()=>verifyShopifyLiveOrder(remote,reservation,secret)).toThrow(/captured in full/)
    remote.transactions[1]={...capture,parentTransaction:{id:authId}}
    expect(verifyShopifyLiveOrder(remote,reservation,secret)).toMatchObject({state:'paid',amount:3800})
  })

  it('rejects test orders, wrong buyers, incorrect totals, and unsupported delivery regions',()=>{
    expect(()=>verifyShopifyLiveOrder({...order(),test:true},reservation,secret)).toThrow(/formal/)
    expect(()=>verifyShopifyLiveOrder({...order(),email:'other@example.com'},reservation,secret)).toThrow(/reservation/)
    expect(()=>verifyShopifyLiveOrder({...order(),currentTotalPriceSet:money('37.99')},reservation,secret)).toThrow(/total/)
    const remote=order()
    remote.shippingAddress!.provinceCode='HI'
    expect(()=>verifyShopifyLiveOrder(remote,reservation,secret)).toThrow(/contiguous US/)
  })

  it('verifies the original body and shop before accepting webhook messages',()=>{
    const raw='{"id":886}'
    const signature=createHmac('sha256',secret).update(raw).digest('base64')
    const headers=new Headers({'x-shopify-topic':'orders/paid','x-shopify-shop-domain':reservation.shop,'x-shopify-hmac-sha256':signature})
    expect(verifyShopifyLiveWebhook(raw,headers,{shop:reservation.shop,secret})).toBe('orders/paid')
    expect(verifyShopifyLiveWebhook(raw+' ',headers,{shop:reservation.shop,secret})).toBeNull()
    expect(verifyShopifyLiveWebhook(raw,headers,{shop:'other.myshopify.com',secret})).toBeNull()
  })
})

describe('Voyager Membership and credited Shopify purchases', () => {
  function membership() {
    const source = { ...reservation, kind: 'membership' as const, referenceVersion: 2, amount: 1200,
      pricingVersion: 'voyager-membership-v1', membershipOrderId: null, initialOrderId: null }
    const remote = order()
    remote.shippingAddress = null
    remote.totalPriceSet = money('12')
    remote.currentTotalPriceSet = money('12')
    remote.transactions[0].amountSet = money('12')
    remote.lineItems.nodes = [{ id: 'digital', sku: 'VOYAGER-MEMBERSHIP-S26', quantity: 1, requiresShipping: false,
      variant: { id: source.variantId }, lineItemGroup: null }]
    remote.customAttributes[0].value = shopifyLiveReservationReference(source, secret)
    return { source, remote }
  }
  function capture(remote: ShopifyLiveOrder) {
    const payment = { ...remote.transactions[0], id: 'gid://shopify/OrderTransaction/445', kind: 'CAPTURE',
      parentTransaction: { id: authId }, processedAt: '2026-11-18T00:00:00Z' }
    remote.transactions.push(payment)
    remote.displayFinancialStatus = 'PAID'
    return payment
  }
  function refund(remote: ShopifyLiveOrder, amount: string, lines: string[]) {
    remote.displayFinancialStatus = amount === remote.totalPriceSet.shopMoney.amount ? 'REFUNDED' : 'PARTIALLY_REFUNDED'
    remote.refunds.push({ transactions: { nodes: [{ ...remote.transactions[1], id: 'gid://shopify/OrderTransaction/446',
      kind: 'REFUND', parentTransaction: { id: remote.transactions[1].id }, amountSet: money(amount) }], pageInfo: { hasNextPage: false } },
    refundLineItems: { nodes: lines.map(id => ({ quantity: 1, lineItem: { id } })), pageInfo: { hasNextPage: false } } })
  }
  it('opens digital Membership without requesting shipping or creating physical Pack evidence', () => {
    const { source, remote } = membership()
    expect(verifyShopifyLiveOrder(remote, source, secret)).toMatchObject({ state: 'authorized', shipping: null, amount: 1200 })
    capture(remote)
    expect(verifyShopifyLiveOrder(remote, source, secret)).toMatchObject({ state: 'paid', packs: {}, shipping: null })
  })
  it('binds the credit source and exact amount into the signed reference', () => {
    const { source, remote } = membership()
    expect(() => verifyShopifyLiveOrder(remote, { ...source, amount: 1000 }, secret)).toThrow(/reservation/)
    expect(() => verifyShopifyLiveOrder(remote, { ...source, membershipOrderId: reservation.userId }, secret)).toThrow(/reservation/)
  })
  it('does not accept physical items or another digital variant as Membership', () => {
    const { source, remote } = membership()
    remote.lineItems.nodes[0].requiresShipping = true
    expect(() => verifyShopifyLiveOrder(remote, source, secret)).toThrow(/digital Membership/)
    remote.lineItems.nodes[0].requiresShipping = false
    remote.lineItems.nodes[0].variant!.id = 'gid://shopify/ProductVariant/999'
    expect(() => verifyShopifyLiveOrder(remote, source, secret)).toThrow(/digital Membership/)
  })
  it('returns full original Membership refunds as reversal evidence', () => {
    const { source, remote } = membership()
    capture(remote)
    refund(remote, '12', ['digital'])
    remote.currentTotalPriceSet = money('0')
    expect(verifyShopifyLiveOrder(remote, source, secret)).toMatchObject({ state: 'reversed', refundedAmount: 1200, refundedPacks: [], review: false })
    remote.refunds[0].transactions.nodes[0].parentTransaction!.id = authId
    expect(() => verifyShopifyLiveOrder(remote, source, secret)).toThrow(/reverse the verified/)
  })
  it('distinguishes a pending refund from successful financial reversal', () => {
    const { source, remote } = membership()
    capture(remote)
    refund(remote, '12', ['digital'])
    remote.refunds[0].transactions.nodes[0].status = 'PENDING'
    remote.displayFinancialStatus = 'PAID'
    remote.currentTotalPriceSet = money('0')
    expect(verifyShopifyLiveOrder(remote, source, secret)).toMatchObject({ state: 'paid', refundedAmount: 0, pendingRefund: true })
    remote.refunds[0].transactions.nodes[0].status = 'SUCCESS'
    remote.displayFinancialStatus = 'REFUNDED'
    expect(verifyShopifyLiveOrder(remote, source, secret)).toMatchObject({ state: 'reversed', refundedAmount: 1200, pendingRefund: false })
  })
  it('preserves already confirmed partial refunds while another refund is pending', () => {
    const { source, remote } = membership()
    capture(remote)
    refund(remote, '6', [])
    refund(remote, '6', [])
    remote.refunds[1].transactions.nodes[0].id = 'gid://shopify/OrderTransaction/447'
    remote.refunds[1].transactions.nodes[0].status = 'PENDING'
    expect(verifyShopifyLiveOrder(remote, source, secret)).toMatchObject({ state: 'reversed', refundedAmount: 600, pendingRefund: true })
  })
  it('validates a $26 upgrade and its $13 per-Pack cancellation refund', () => {
    const source = { ...reservation, referenceVersion: 2, amount: 2600, pricingVersion: 'voyager-membership-v1',
      membershipOrderId: reservation.userId, initialOrderId: null }
    const remote = order()
    remote.totalPriceSet = money('26')
    remote.currentTotalPriceSet = money('26')
    remote.transactions[0].amountSet = money('26')
    remote.customAttributes[0].value = shopifyLiveReservationReference(source, secret)
    capture(remote)
    refund(remote, '13', ['1'])
    remote.currentTotalPriceSet = money('13')
    expect(verifyShopifyLiveOrder(remote, source, secret)).toMatchObject({ state: 'reversed', refundedAmount: 1300, refundedPacks: [1], review: false })
  })
  it('flags partial cash refunds with ambiguous Pack allocation for review', () => {
    const remote = order()
    capture(remote)
    refund(remote, '1', [])
    remote.currentTotalPriceSet = money('37')
    expect(verifyShopifyLiveOrder(remote, reservation, secret)).toMatchObject({ state: 'reversed', refundedAmount: 100, review: true })
  })
})


describe('signed legacy Pack upgrades with a different Apple Pay contact', () => {
  function fixture() {
    const source = { ...reservation, kind: 'legacy_upgrade' as const, referenceVersion: 2,
      amount: 46000, pricingVersion: 'voyager-bundles-v1' }
    const remote = order()
    remote.email = 'wallet@example.com'
    remote.customAttributes[0].value = shopifyLiveReservationReference(source, secret)
    remote.totalPriceSet = remote.currentTotalPriceSet = remote.transactions[0].amountSet = money('460')
    remote.lineItems.nodes.forEach((line, i) => { line.sku = 'COMPLETE-PACK-' + (3 + i) })
    remote.shippingAddress!.address2 = 'Apt 2'
    const prior = { user_id: source.userId, email: source.email, recipient_name: 'Fixture Buyer',
      address_line1: '1 Test St. Apt 2', address_line2: null, city: 'Santa Clara', state: 'CA', country: 'US', postal_code: '95054' }
    const wallet = { ...remote, transactions: [{ ...remote.transactions[0],
      paymentDetails: { __typename: 'CardPaymentDetails', wallet: 'APPLE_PAY' } }] }
    return { remote, source, prior, wallet }
  }

  it('retains the signed account through authorization and a separate verified capture', () => {
    const { remote, source, prior, wallet } = fixture()
    expect(() => verifyShopifyLiveOrder(remote, source, secret)).toThrow(/reservation/)
    const approved = { ...source, verifiedAuthorization: legacyWalletAuthorization(remote, source, prior, wallet) }
    expect(verifyShopifyLiveOrder(remote, approved, secret)).toMatchObject({ state: 'authorized', amount: 46000 })
    expect(() => verifyShopifyLiveOrder(remote, approved, 'wrong')).toThrow(/reservation/)
    expect(() => verifyShopifyLiveOrder({ ...remote, currentTotalPriceSet: money('459') }, approved, secret)).toThrow(/total/)
    expect(() => verifyShopifyLiveOrder({ ...remote, id: 'gid://shopify/Order/888' }, approved, secret)).toThrow(/reservation/)
    remote.displayFinancialStatus = 'PAID'
    remote.transactions.push({ ...remote.transactions[0], kind: 'CAPTURE', id: 'gid://shopify/OrderTransaction/889',
      processedAt: '2026-11-17T00:01:00Z', parentTransaction: { id: authId } })
    expect(verifyShopifyLiveOrder(remote, approved, secret)).toMatchObject({ state: 'paid', amount: 46000 })
    remote.transactions[0].id = 'gid://shopify/OrderTransaction/999'
    expect(() => verifyShopifyLiveOrder(remote, approved, secret)).toThrow(/reservation/)
  })

  it('rejects a changed member, recipient, apartment, ZIP, or payment evidence', () => {
    const { remote, source, prior, wallet } = fixture()
    for (const change of [{ user_id: 'other' }, { email: remote.email! }, { recipient_name: 'Other' },
      { address_line1: '1 Test St Apt 3' }, { postal_code: '95050' }, { country: 'CA' }]) {
      expect(legacyWalletAuthorization(remote, source, { ...prior, ...change }, wallet)).toBeUndefined()
    }
    for (const change of [{ test: true }, { id: 'gid://shopify/Order/999' }, { transactions: remote.transactions },
      { transactions: [{ ...wallet.transactions[0], id: 'gid://shopify/OrderTransaction/999' }] }]) {
      expect(legacyWalletAuthorization(remote, source, prior, { ...wallet, ...change })).toBeUndefined()
    }
    for (const change of [{ kind: 'standard' as const }, { amount: 40000 }, { referenceVersion: 1 }, { initialOrderId: 'other' }]) {
      expect(legacyWalletAuthorization(remote, { ...source, ...change }, prior, wallet)).toBeUndefined()
    }
  })
})

describe('different billing contacts on signed Shopify carts', () => {
  const token = 'testCartToken01234567890'
  const saved = 'https://' + reservation.shop + '/cart/c/' + token + '?key=fixture'
  const snapshot = { id: order().id, test: false, cartToken: token }

  it.each([
    ['membership', 1200, []], ['initial', 3800, [1, 2]], ['standard', 48800, [1, 2, 3, 4]],
    ['legacy_upgrade', 46000, [3, 4]], ['initial', 2600, [1, 2]], ['standard', 47600, [1, 2, 3, 4]],
  ] as const)('binds %s at %i to the original cart and account through settlement', (kind, amount, packs) => {
    const credited = amount === 2600 || amount === 47600
    const source = { ...reservation, kind, amount, referenceVersion: 2, membershipOrderId: credited ? reservation.userId : null,
      pricingVersion: credited || kind === 'membership' ? 'voyager-membership-v1' : 'voyager-bundles-v1' }
    const remote = order()
    remote.email = 'different@example.com'
    remote.customAttributes[0].value = shopifyLiveReservationReference(source, secret)
    remote.totalPriceSet = remote.currentTotalPriceSet = remote.transactions[0].amountSet = money(String(amount / 100))
    remote.lineItems.nodes = packs.map(n => ({ ...remote.lineItems.nodes[0], id: String(n),
      sku: (n < 3 ? 'INITIAL-PACK-' : 'COMPLETE-PACK-') + n }))
    if (kind === 'membership') {
      remote.shippingAddress = null
      remote.lineItems.nodes = [{ id: 'digital', sku: 'VOYAGER-MEMBERSHIP-S26', quantity: 1,
        requiresShipping: false, variant: { id: source.variantId }, lineItemGroup: null }]
    }
    expect(() => verifyShopifyLiveOrder(remote, source, secret)).toThrow(/reservation/)
    const approved = { ...source, verifiedAuthorization: cartAuthorization(remote, source, saved, snapshot) }
    expect(verifyShopifyLiveOrder(remote, approved, secret)).toMatchObject({ state: 'authorized', amount })
    expect(() => verifyShopifyLiveOrder(remote, { ...approved, email: remote.email! }, secret)).toThrow(/reservation/)
    expect(() => verifyShopifyLiveOrder({ ...remote, totalPriceSet: money('1') }, approved, secret)).toThrow(/total/)
    remote.displayFinancialStatus = 'PAID'
    remote.transactions.push({ ...remote.transactions[0], kind: 'CAPTURE', id: 'gid://shopify/OrderTransaction/890',
      processedAt: '2026-11-20T00:00:00Z', parentTransaction: { id: authId } })
    expect(verifyShopifyLiveOrder(remote, approved, secret).state).toBe('paid')
    expect(cartAuthorization(remote, source, saved, snapshot)).toBeUndefined()
  })

  it('fails closed on copied references, missing evidence, test mode and unapproved gateways', () => {
    const source = { ...reservation, referenceVersion: 2 }
    const remote = { ...order(), email: 'contact@example.com' }
    for (const url of [null, saved.replace(token, token + 'x'), saved.replace(reservation.shop, 'other.myshopify.com'), saved.split('?')[0]]) {
      expect(cartAuthorization(remote, source, url, snapshot)).toBeUndefined()
    }
    for (const change of [{ test: true }, { id: 'gid://shopify/Order/1' }, { cartToken: null }]) {
      expect(cartAuthorization(remote, source, saved, { ...snapshot, ...change })).toBeUndefined()
    }
    expect(cartAuthorization(remote, reservation, saved, snapshot)).toBeUndefined()
    for (const change of [{ test: true }, { status: 'FAILURE' }, { gateway: 'manual' }]) {
      expect(cartAuthorization({ ...remote, transactions: [{ ...remote.transactions[0], ...change }] }, source, saved, snapshot)).toBeUndefined()
    }
  })
})
