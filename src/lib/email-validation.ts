export const INVALID_EMAIL_MESSAGE = 'Please enter a valid email address, such as name@example.com.'
export const ACTIVATION_SEND_FAILED_MESSAGE = 'We saved your email, but could not send the activation link. Please try again in a moment.'
export const SEND_ACTIVATION_LINK_LABEL = 'SEND ACTIVATION LINK'

export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

/** Public internet mailbox syntax; this does not claim the mailbox exists. */
export function isValidEmail(value: unknown): boolean {
  const email = normalizeEmail(value)
  if (!email || email.length > 254) return false
  const parts = email.split('@')
  if (parts.length !== 2) return false
  const [local, domain] = parts
  if (!local || local.length > 64 || !domain) return false
  if (!/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local)
    || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false
  const labels = domain.split('.')
  return labels.length >= 2
    && labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
    && /^(?:[a-z]{2,}|xn--[a-z0-9-]+)$/.test(labels.at(-1) ?? '')
}

/** Keep recipient rejection distinct from sender/configuration/rate-limit failures. */
export function isInvalidEmailError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const { code, status, message } = error as { code?: unknown; status?: unknown; message?: unknown }
  return code === 'invalid_email' || code === 'email_address_invalid'
    || (status === 422 && typeof message === 'string' && /invalid [`'"]?to[`'"]? field/i.test(message))
}
