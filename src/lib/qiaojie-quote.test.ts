import { describe, expect, it } from 'vitest'
import { quoteInput, readQuote, signedQuote } from '../../scripts/qiaojie/quote.mjs'

describe('Qiaojie reference quotes', () => {
  it('keeps leading zeroes, converts grams to kg and signs the same JSON that is posted', () => {
    const input = quoteInput(['02108', '150'])
    expect(input).toEqual({ destNo: 'US', reZip: '02108', packing: 'WPX', weig: 0.15, hubinCodes: ['QEUTP'] })
    const { body, headers } = signedQuote(input, 'example-token', 'example-secret', 1700000000000)
    expect([...body]).toEqual([['body1', JSON.stringify(input)]])
    expect(headers).toEqual({
      version: '1.0',
      sign: '201A1E0FBDE755681FBC99BC55976EE6',
      token: 'eyJ0-W1l#3RhbXAiOjE3$DAw$DAw$DAw$DAsIm5vbmNlIjoi#2^u-2RhIiwidG9rZW4iOiJleGFt#G^lLXRv-2VuIn0=',
    })
  })

  it('rejects malformed inputs and unexpected arguments', () => {
    for (const args of [[], ['1000', '10'], ['00999', '0'], ['12345', '0.1'], ['12345', '100', '--apply']]) {
      expect(() => quoteInput(args)).toThrow()
    }
  })

  it('returns only the requested route and amount, rejecting failed or ambiguous quotes', () => {
    const row = { code: 'QEUTP', standardCur: 'CNY', standardFeeSum: '34.40', remark: 'private' }
    expect(readQuote({ result_code: 0, body: [row] })).toEqual({ channel: 'QEUTP', amount: 34.4, currency: 'CNY' })
    expect(() => readQuote({ result_code: 1, body: [row] })).toThrow()
    for (const body of [[], [row, row], [{ ...row, code: 'other' }], [{ ...row, standardCur: 'USD' }],
      [{ ...row, standardFeeSum: null }]]) {
      expect(() => readQuote({ result_code: 0, body })).toThrow()
    }
  })
})
