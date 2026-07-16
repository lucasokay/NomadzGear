import crypto from 'crypto'

export const CUSTOMER_COOKIE = 'nz_customer_session'
const SECRET = process.env.ADMIN_JWT_SECRET || 'nz_dev_secret_change_me'

export function signCustomerToken(payload, expSec = 60 * 60 * 24 * 30) {
  const data = { ...payload, exp: Math.floor(Date.now() / 1000) + expSec }
  const encoded = Buffer.from(JSON.stringify(data)).toString('base64url')
  const sig = crypto.createHmac('sha256', SECRET).update(encoded).digest('base64url')
  return `${encoded}.${sig}`
}

export function verifyCustomerToken(token) {
  if (!token || typeof token !== 'string') return null
  const [encoded, sig] = token.split('.')
  if (!encoded || !sig) return null
  const expected = crypto.createHmac('sha256', SECRET).update(encoded).digest('base64url')
  if (expected !== sig) return null
  try {
    const data = JSON.parse(Buffer.from(encoded, 'base64url').toString())
    if (data.exp && data.exp < Math.floor(Date.now() / 1000)) return null
    return data
  } catch { return null }
}
