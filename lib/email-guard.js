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

// Generated-recipient patterns produced by past test scripts.  These are
// blocked on ANY domain (even real ones) — they're only ever produced by
// automated tests and should never reach a live recipient.
const BLOCKED_LOCAL_PATTERNS_ANY_DOMAIN = [
  /^test$/i,                       // test@anything.com
  /^test[_-]?\d+$/i,               // test1785…
  /^testinbox\b/i,                 // testinbox / testinbox+foo
  /^e\d+testinbox\b/i,             // e1testinbox, e2testinbox, …
  /^shop[_-]?test\b/i,             // shop_test, shop-test, shoptest…
  /^transfer[_-]?test\b/i,         // transfer_test, transfer-test…
  /^logout[_-]?test\b/i,           // logout_test, logout-test…
  /^manual[_-]?\d+$/i,             // manual1785…
  /^demo\d*$/i,
  /^placeholder\d*$/i,
  /^fake\d*$/i,
  /^noreply\d*$/i,
  /^donotreply$/i,
]

// Subaddress ("+tag") patterns that indicate a test flow, even on real domains.
const BLOCKED_SUBADDRESS_TAGS = [
  /^test$/i,           // foo+test@gmail.com
  /^fwdtest$/i,        // foo+fwdtest@gmail.com
  /^forward$/i,        // foo+forward@gmail.com
]

// Legacy patterns kept for the strict "placeholder-on-reserved-domain" combo
// check further down — matches the original behavior for BLOCKED_DOMAINS.
const PLACEHOLDER_LOCAL_PATTERNS = [
  /^manual[_-]?\d+$/i,
  /^test\d+$/i,
  /^test$/i,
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

  // Split the local part into the "base" and the "+tag" so we can check them
  // independently — e.g. "customer+test@gmail.com" has base=customer, tag=test.
  const [localBase, ...tagParts] = parsed.local.split('+')
  const localTag = tagParts.join('+') || null

  // 1) Any-domain test-pattern local part (test, testinbox, e1testinbox, …)
  for (const pat of BLOCKED_LOCAL_PATTERNS_ANY_DOMAIN) {
    if (pat.test(localBase)) {
      return { allowed: false, reason: 'test_pattern_local', normalized: norm, pattern: pat.source, domain: parsed.domain }
    }
  }
  // 2) Blocked subaddress tags (+test, +fwdtest, +forward) even when the base
  //    is a real customer — these only ever come from our own test flows.
  if (localTag) {
    for (const pat of BLOCKED_SUBADDRESS_TAGS) {
      if (pat.test(localTag)) {
        return { allowed: false, reason: 'test_pattern_subaddress', normalized: norm, tag: localTag, domain: parsed.domain }
      }
    }
  }
  // 3) Legacy strict combo: placeholder LHS + suspicious/reserved-ish domain.
  for (const pat of PLACEHOLDER_LOCAL_PATTERNS) {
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
//
// Safety net:  if the deployment is clearly running on the PRODUCTION host
// (nomadzgear.com), we force `live` regardless of the env value.  This
// protects the site from an accidentally copied `.env` that says sandbox.
// A preview deployment (any other host) honours the env value and defaults
// to `sandbox` when unset — belt-and-braces so test scripts can never hit
// the live relay by mistake.
export function emailDeliveryMode() {
  const base = String(process.env.NEXT_PUBLIC_BASE_URL || '').toLowerCase()
  const isProdHost = base.includes('nomadzgear.com') && !base.includes('preview') && !base.includes('localhost')

  const raw = String(process.env.EMAIL_DELIVERY_MODE || '').toLowerCase().trim()
  const explicit = (raw === 'disabled' || raw === 'sandbox' || raw === 'live') ? raw : null

  if (isProdHost) {
    // Production host: default to live, and NEVER let sandbox/disabled disable
    // customer-facing delivery.  Only honour `disabled` if explicitly desired.
    if (explicit === 'disabled') return 'disabled'
    return 'live'
  }
  // Non-production host (preview / localhost / staging):
  // honour env when set; default to `sandbox` so test scripts never leak.
  if (explicit) return explicit
  return 'sandbox'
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
