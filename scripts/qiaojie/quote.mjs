// Qiaojie / EKT OIS §§2, 3.1, 7.4. Only authentication and quote requests.
// Keep both destinations fixed so configuration cannot redirect credentials.
import { createHash } from 'node:crypto'

const base = 'https://ekttech.net/pos-web/'
const route = 'QEUTP'
const version = '1.0'
const base64 = text => Buffer.from(text, 'utf8').toString('base64')

export function quoteInput(args) {
  const [zip, grams] = args
  if (args.length !== 2 || !/^\d{5}$/.test(zip) || !/^[1-9]\d{0,5}$/.test(grams)) {
    throw new Error('请输入五位美国邮编和正整数克重。')
  }
  return { destNo: 'US', reZip: zip, packing: 'WPX', weig: Number(grams) / 1000, hubinCodes: [route] }
}

export function signedQuote(input, token, secret, timestamp) {
  const body1 = JSON.stringify(input)
  const auth = { timestamp, nonce: 'slnkda', token }
  const params = { body1, ...auth, version }
  const canonical = Object.keys(params).sort().map(key => key + '=' + params[key]).join('&')
  // The carrier requires this exact signature over the unescaped form data.
  const sign = createHash('md5').update(base64(canonical) + secret).digest('hex').toUpperCase()
  const encoded = base64(JSON.stringify(auth))
    .replaceAll('a', '-').replaceAll('c', '#').replaceAll('x', '^').replaceAll('M', '$')
  return { body: new URLSearchParams({ body1 }), headers: { version, sign, token: encoded } }
}

async function post(path, form) {
  const response = await fetch(base + path, {
    method: 'POST', ...form, redirect: 'error', signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) throw new Error('HTTP ' + response.status)
  return response.json()
}

export function readQuote(reply) {
  const rows = Array.isArray(reply?.body) ? reply.body.filter(row => row?.code === route) : []
  const [row] = rows
  if (reply?.result_code !== 0 || rows.length !== 1 || row.standardCur !== 'CNY'
    || !/^\d+(\.\d+)?$/.test(String(row.standardFeeSum)) || !Number.isFinite(Number(row.standardFeeSum))) {
    throw new Error('未取得唯一有效的人民币报价。')
  }
  return { channel: route, currency: 'CNY', amount: Number(row.standardFeeSum) }
}

export async function quote(input, appKey, appSecret) {
  const auth = await post('ois/order/getAuth', { body: new URLSearchParams({ appKey, appSecret }) })
  const account = auth?.body
  if (auth?.result_code !== 0 || String(account?.ack) !== 'true' || !account.token
    || ![account.coid, account.clno].includes(appKey)) throw new Error('授权失败。')
  const form = signedQuote(input, account.token, appSecret, Date.now())
  return readQuote(await post('tms/expose/queryQuoteList', form))
}
