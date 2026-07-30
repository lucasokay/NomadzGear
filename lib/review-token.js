// HMAC-signed review request token
// Format: base64url(payload).signature
// payload = { orderId, email, exp }
// signature = HMAC-SHA256(payload, secret)
import crypto from 'crypto'

const SECRET = process.env.ADMIN_JWT_SECRET || 'nz_review_default_secret_change_me'
const DEFAULT_EXPIRY_DAYS = 60

function b64url(input) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}
function b64urlDecode(input) {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4))
  return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64').toString('utf8')
}
function sign(payload) {
  return crypto.createHmac('sha256', SECRET).update(payload).digest('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

export function signReviewToken({ orderId, email }, { expiresInDays = DEFAULT_EXPIRY_DAYS } = {}) {
  const exp = Date.now() + expiresInDays * 24 * 60 * 60 * 1000
  const payload = b64url(JSON.stringify({ orderId, email, exp }))
  const sig = sign(payload)
  return `${payload}.${sig}`
}

export function verifyReviewToken(token) {
  try {
    if (typeof token !== 'string' || !token.includes('.')) return { ok: false, error: 'Malformed token' }
    const [payload, sig] = token.split('.')
    const expected = sign(payload)
    // Timing-safe compare
    const a = Buffer.from(sig)
    const b = Buffer.from(expected)
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, error: 'Invalid signature' }
    const data = JSON.parse(b64urlDecode(payload))
    if (typeof data.exp === 'number' && Date.now() > data.exp) return { ok: false, error: 'Token expired' }
    return { ok: true, orderId: data.orderId, email: data.email, exp: data.exp }
  } catch (e) {
    return { ok: false, error: 'Invalid token' }
  }
}
