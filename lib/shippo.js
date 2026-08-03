// Server-only Shippo REST client (replaces EasyPost).
// Never import this from a client component. Tokens live only in process.env.
//
// Behavior:
//  - Automatically picks LIVE token in production (NODE_ENV=production or explicit override),
//    TEST token otherwise. If the appropriate token is missing, requests fail with a
//    clear "Shippo is not configured" error — we do NOT silently fall back to mock rates.
//
// Env vars:
//   SHIPPO_LIVE_TOKEN    — used when mode === 'live'
//   SHIPPO_TEST_TOKEN    — used when mode === 'test'  (dev / preview)
//   SHIPPO_WEBHOOK_SECRET — optional HMAC secret for /webhooks/shippo verification

import crypto from 'node:crypto'

const BASE = 'https://api.goshippo.com'

// The mode is inferred from NODE_ENV (production ⇒ live) unless an env override
// is provided via SHIPPO_MODE.  In practice, the platform runs preview under
// development and production deploys with NODE_ENV=production.
export function shippoMode() {
  const override = String(process.env.SHIPPO_MODE || '').toLowerCase()
  if (override === 'live' || override === 'production') return 'live'
  if (override === 'test' || override === 'development') return 'test'
  return (String(process.env.NODE_ENV || '').toLowerCase() === 'production') ? 'live' : 'test'
}

export function shippoToken() {
  return shippoMode() === 'live'
    ? (process.env.SHIPPO_LIVE_TOKEN || '')
    : (process.env.SHIPPO_TEST_TOKEN || '')
}

export function shippoConfigured() {
  return !!shippoToken()
}

export function shippoStatus() {
  return {
    provider: 'shippo',
    configured: shippoConfigured(),
    mode: shippoMode(),
    // Kept for backward-compat with the existing admin UI; mocks are always disabled.
    mockAllowed: false,
    webhookSecretConfigured: !!(process.env.SHIPPO_WEBHOOK_SECRET),
  }
}

// Low-level authenticated fetch. Throws on non-2xx with a descriptive Error.
async function shippoFetch(path, { method = 'GET', body } = {}) {
  const token = shippoToken()
  if (!token) {
    const err = new Error('Shippo is not configured. Add SHIPPO_LIVE_TOKEN (production) or SHIPPO_TEST_TOKEN (dev) to environment variables.')
    err.code = 'SHIPPO_NOT_CONFIGURED'
    err.status = 503
    throw err
  }
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Authorization': `ShippoToken ${token}`,
      'Content-Type': 'application/json',
      'Shippo-API-Version': '2018-02-08',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { /* text response */ }
  if (!res.ok) {
    const detail = json && (json.detail || json.message || (Array.isArray(json) ? json.join('; ') : JSON.stringify(json))) || text || `HTTP ${res.status}`
    const err = new Error('Shippo API error: ' + String(detail).slice(0, 400))
    err.status = res.status
    err.detail = json || text
    throw err
  }
  return json
}

// Validate an address (returns Shippo's address object incl. validation_results).
export async function shippoValidateAddress(addr) {
  const body = {
    name: addr.name || '',
    company: addr.company || '',
    street1: addr.street1,
    street2: addr.street2 || '',
    city: addr.city,
    state: addr.state,
    zip: addr.zip,
    country: addr.country || 'US',
    phone: addr.phone || '',
    email: addr.email || '',
    validate: true,
  }
  return shippoFetch('/addresses/', { method: 'POST', body })
}

// Create a shipment (returns rates array).
// `parcels` = array of { length, width, height, distance_unit, weight, mass_unit }
export async function shippoCreateShipment({ addressFrom, addressTo, parcels, extra = null, async = false }) {
  const body = {
    address_from: addressFrom,
    address_to: addressTo,
    parcels: parcels.map(p => ({
      length: String(p.length),
      width:  String(p.width),
      height: String(p.height),
      distance_unit: p.distance_unit || 'in',
      weight: String(p.weight),
      mass_unit: p.mass_unit || 'oz',
    })),
    async,
  }
  if (extra) body.extra = extra
  return shippoFetch('/shipments/', { method: 'POST', body })
}

// Purchase a label ("transaction") for a given rate.
export async function shippoBuyLabel(rateObjectId, { labelFileType = 'PDF' } = {}) {
  const body = {
    rate: rateObjectId,
    label_file_type: labelFileType,
    async: false,
  }
  return shippoFetch('/transactions/', { method: 'POST', body })
}

// Refund/void a label (transaction).
export async function shippoVoidLabel(transactionObjectId) {
  return shippoFetch('/refunds/', { method: 'POST', body: { transaction: transactionObjectId } })
}

// Get tracking status for a carrier + tracking number.
export async function shippoTrack(carrier, trackingNumber) {
  return shippoFetch(`/tracks/${encodeURIComponent(carrier)}/${encodeURIComponent(trackingNumber)}`, { method: 'GET' })
}

// Register a tracking-update webhook subscription (idempotent per URL).
// Shippo webhook verification uses an HMAC-SHA256 signature in `X-Shippo-Signature`
// header, computed with the shared secret over the raw body.
export function verifyShippoWebhook(rawBody, signatureHeader, secret) {
  if (!secret) return true // If not configured, accept (best-effort in dev).
  if (!signatureHeader) return false
  const h = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
  try {
    return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(String(signatureHeader), 'hex'))
  } catch { return false }
}

// Normalize a Shippo carrier code to display form.
export function normalizeCarrier(rate) {
  const c = String(rate?.provider || rate?.carrier || '').toUpperCase()
  if (c.includes('USPS')) return 'USPS'
  if (c.includes('UPS'))  return 'UPS'
  if (c.includes('FEDEX')) return 'FedEx'
  if (c.includes('DHL'))  return 'DHL'
  return c || 'Carrier'
}
