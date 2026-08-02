// Server-only EasyPost wrapper.
// Never import this from a client component. All API keys stay in process.env.
//
// Behavior:
//  - If an API key is present for the active mode (test/production), returns a real client.
//  - If no key: returns null (callers must render "EasyPost is not configured" errors).
//  - EASYPOST_ALLOW_MOCK=1 in test mode allows a mock RATE response (dev/testing). In
//    production mode, mock is ALWAYS disabled regardless of the flag.

import EasyPostAPI from '@easypost/api'

export function easypostMode() {
  const m = String(process.env.EASYPOST_MODE || 'test').toLowerCase()
  return m === 'production' ? 'production' : 'test'
}

export function easypostKey() {
  return easypostMode() === 'production'
    ? (process.env.EASYPOST_PRODUCTION_API_KEY || '')
    : (process.env.EASYPOST_TEST_API_KEY || '')
}

export function easypostConfigured() {
  return !!easypostKey()
}

export function mockAllowed() {
  // Never allow mock in production regardless of env flag.
  if (easypostMode() === 'production') return false
  return String(process.env.EASYPOST_ALLOW_MOCK || '') === '1'
}

let _client = null
export function getEasyPost() {
  if (!easypostConfigured()) return null
  if (_client) return _client
  try {
    _client = new EasyPostAPI(easypostKey())
    return _client
  } catch (e) {
    console.error('EasyPost init failed', e?.message)
    return null
  }
}

export function easypostStatus() {
  return {
    configured: easypostConfigured(),
    mode: easypostMode(),
    mockAllowed: mockAllowed(),
    webhookSecretConfigured: !!(process.env.EASYPOST_WEBHOOK_SECRET),
  }
}
