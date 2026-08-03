// Phase 9 · Centralized recipient guard + email delivery mode + delivery log.
// Never let a placeholder recipient (example.com, test.com, manual*@ pattern,
// localhost, empty, malformed) reach Hostinger SMTP. Never let preview
// environments accidentally send to real customers.
//
// This module MUST stay dependency-free at import time. It is imported both
// from /lib/mailer.js and from route handlers.

// Domains and TLDs that are RFC-reserved for documentation/testing and must
// never receive real email from us.
const BLOCKED_DOMAINS = new Set([
  'example.com', 'example.org', 'example.net',
  'test.com', 'test.net', 'test.org',
  'localhost', 'localhost.localdomain',
  'invalid', 'invalid.com',
  'domain.com', 'domain.tld',
  'yourdomain.com', 'yourdomain.tld',
])
const BLOCKED_TLDS = new Set(['test', 'example', 'invalid', 'localhost', 'local'])

// Generated-recipient patterns produced by past test scripts. We block the
// left-hand-side pattern when combined with a blocked domain, so a real
// customer named "Test Family" never gets locked out.
const PLACEHOLDER_LOCAL_PATTERNS = [
  /^manual[_-]?\d+$/i,       // manual1785722217
  /^test\d+$/i,               // test1785722205
  /^test$/i,                  // test
  /^demo\d*$/i,
  /^placeholder\d*$/i,
  /^fake\d*$/i,
  /^noreply\d*$/i,
  /^donotreply$/i,
  /^transfer_test[_\d]*$/i,
  /^shop_test[_\d]*$/i,
]

// Very-strict email syntax (RFC-lite): local + @ + domain + . + tld
// Rejects addresses that would immediately bounce.
const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/

export function normalizeEmailAddress(raw) {
  if (!raw) return null
  const s = String(raw).trim().toLowerCase()
  if (!s) return null
  // Strip any Name <email> formatting.
  const m = s.match(/<([^>]+)>/)
  const cleaned = m ? m[1].trim() : s
  return cleaned
}

export function parseEmailAddress(email) {
  const norm = normalizeEmailAddress(email)
  if (!norm || !EMAIL_RE.test(norm)) return null
  const [local, domain] = norm.split('@')
  const tld = domain.split('.').pop()
  return { email: norm, local, domain, tld }
}

// Explicit block for placeholder / generated recipients that only exist because
// a testing script created them.  Returns { allowed:boolean, reason?:string }.
export function classifyRecipient(rawEmail) {
  const norm = normalizeEmailAddress(rawEmail)
  if (!norm) return { allowed: false, reason: 'missing_recipient', normalized: null }
  const parsed = parseEmailAddress(norm)
  if (!parsed) return { allowed: false, reason: 'malformed_recipient', normalized: norm }
  if (BLOCKED_DOMAINS.has(parsed.domain))    return { allowed: false, reason: 'blocked_domain', normalized: norm, domain: parsed.domain }
  if (BLOCKED_TLDS.has(parsed.tld))          return { allowed: false, reason: 'blocked_tld', normalized: norm, tld: parsed.tld }
  for (const pat of PLACEHOLDER_LOCAL_PATTERNS) {
    // Only block generated LHS *combined* with a suspicious "example-like" domain OR blocked domain.
    // Otherwise a real customer whose email is `test@somecompany.com` would be blocked incorrectly.
    if (pat.test(parsed.local)) {
      if (BLOCKED_DOMAINS.has(parsed.domain) || BLOCKED_TLDS.has(parsed.tld) || parsed.domain.includes('example') || parsed.domain.includes('test.')) {
        return { allowed: false, reason: 'placeholder_pattern', normalized: norm, pattern: pat.source }
      }
    }
  }
  return { allowed: true, normalized: norm, domain: parsed.domain }
}

export function isBlockedTestRecipient(raw) {
  const c = classifyRecipient(raw)
  return !c.allowed
}

export function isValidEmailRecipient(raw) {
  const c = classifyRecipient(raw)
  return c.allowed
}

// EMAIL_DELIVERY_MODE controls whether the mailer really talks to Hostinger.
// - live      → real SMTP send (production)
// - sandbox   → SMTP verify but do NOT deliver; log as "skipped_sandbox"
// - disabled  → never call SMTP, log as "skipped_disabled"
// The value defaults to `live` if unset. In preview deployments we recommend
// setting EMAIL_DELIVERY_MODE=disabled to prevent accidental customer contact.
export function emailDeliveryMode() {
  const m = String(process.env.EMAIL_DELIVERY_MODE || '').toLowerCase().trim()
  if (m === 'disabled' || m === 'sandbox' || m === 'live') return m
  return 'live'
}

// Sanitize an SMTP error string so no credentials or full envelope details
// leak into the admin UI or logs.  Keeps the SMTP status code + first 200 chars.
export function sanitizeSmtpError(errOrMsg) {
  if (!errOrMsg) return null
  const msg = String(errOrMsg?.message || errOrMsg)
  const code = (msg.match(/\b([245]\d{2})\b/) || [])[1] || null
  const stripped = msg
    .replace(/AUTH\s+[A-Z0-9=+/]+/gi, 'AUTH ***')
    .replace(/pass(word)?\s*[:=]\s*\S+/gi, 'password=***')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240)
  return { code, message: stripped }
}
