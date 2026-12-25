import { quote, quoteInput } from './quote.mjs'

const args = process.argv.slice(2)
const usage = '仅查询美国普货参考运费。用法：node --env-file=.env.qiaojie.local scripts/qiaojie/check.mjs <五位邮编> <整包克重>'
if (args.length === 1 && args[0] === '--help') {
  console.log(usage)
} else {
  const key = process.env.QIAOJIE_APP_KEY?.trim()
  const secret = process.env.QIAOJIE_APP_SECRET?.trim()
  let input
  try {
    input = quoteInput(args)
  } catch {
    console.error(usage)
    process.exitCode = 1
  }
  if (input && (!key || !secret)) {
    console.error('缺少巧捷凭据。请查看 docs/operations/qiaojie/README.md。')
    process.exitCode = 1
  } else if (input) {
    try {
      const result = await quote(input, key, secret)
      console.log(result.channel, args[1] + ' g', result.amount.toFixed(2), result.currency, '参考运费，未下单。')
    } catch {
      // Never echo credentials, headers, upstream response bodies or label URLs.
      console.error('询价失败。请核对网络、系统时间、账号授权和渠道报价。未下单。')
      process.exitCode = 1
    }
  }
}
