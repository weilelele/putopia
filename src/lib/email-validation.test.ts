import { describe, expect, it } from 'vitest'
import { isInvalidEmailError, isValidEmail, normalizeEmail } from './email-validation'

describe('public signup email validation', () => {
  it.each([
    'name@example.com',
    '  Voyager+launch@Sub.Example.CO.UK  ',
    "o'hara@example.com",
    'first.last@my-domain.travel',
    'voyager@xn--e1afmkfd.xn--p1ai',
  ])('accepts a complete mailbox: %s', email => {
    expect(isValidEmail(email)).toBe(true)
  })

  it.each([
    '', '   ', 'sss@11', 'sss@localhost', 'name', '@example.com', 'name@',
    'a@@example.com', 'name @example.com', 'name@exam ple.com',
    '.name@example.com', 'name.@example.com', 'first..last@example.com',
    'name@example..com', 'name@-example.com', 'name@example-.com',
    'name@example.com.', 'name@example.123', 'Name <name@example.com>',
    'name@example.com\r\nBcc:other@example.com',
    `${'a'.repeat(65)}@example.com`, `name@${'a'.repeat(64)}.com`,
    `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}.com`,
    null, undefined, 123, {},
  ])('rejects invalid input before a signup can be submitted: %s', email => {
    expect(isValidEmail(email)).toBe(false)
  })

  it('normalizes casing and surrounding whitespace without repairing an address', () => {
    expect(normalizeEmail('  Voyager+Launch@Example.COM ')).toBe('voyager+launch@example.com')
    expect(normalizeEmail('sss@11')).toBe('sss@11')
    expect(normalizeEmail(null)).toBe('')
  })
})

describe('recipient rejection classification', () => {
  it.each([
    { code: 'invalid_email' },
    { code: 'email_address_invalid' },
    { status: 422, message: 'Invalid `to` field. The email address needs to follow the email@example.com format.' },
  ])('identifies an address rejection: %j', error => {
    expect(isInvalidEmailError(error)).toBe(true)
  })

  it.each([
    { status: 422, message: 'Invalid `from` field.' },
    { status: 422, message: 'Invalid idempotency key.' },
    { status: 429, message: 'Too many requests.' },
    { status: 403, message: 'Domain is not verified.' },
    { code: 'email_address_not_authorized' },
    new Error('fetch failed'), null,
  ])('keeps delivery/configuration failures distinct: %j', error => {
    expect(isInvalidEmailError(error)).toBe(false)
  })
})
