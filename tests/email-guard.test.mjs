// Automated tests for /lib/email-guard.js — recipient classification.
// Run with:  node tests/email-guard.test.mjs
// (No test framework required — plain assertions to keep CI simple.)
import assert from 'node:assert/strict'
import { classifyRecipient, emailDeliveryMode } from '../lib/email-guard.js'

let passed = 0, failed = 0
function it(name, fn) {
  try { fn(); passed++; console.log('  ok   ·', name) }
  catch (e) { failed++; console.log('  FAIL ·', name); console.log('        ', e?.message || e) }
}
function group(title, fn) { console.log('\n' + title); fn() }

group('classifyRecipient · reserved domains still blocked', () => {
  for (const email of [
    'foo@example.com', 'foo@example.org', 'foo@example.net',
    'foo@test.com', 'foo@test.net',
    'foo@yourdomain.com',
  ]) {
    it(`blocks ${email}`, () => {
      const r = classifyRecipient(email)
      assert.equal(r.allowed, false, `${email} should be blocked`)
      assert.ok(['blocked_domain','blocked_tld'].includes(r.reason), `unexpected reason: ${r.reason}`)
    })
  }
  // These are blocked, but through the syntax check (no proper tld) — either
  // outcome is acceptable so long as they don't reach SMTP.
  for (const email of ['root@localhost', 'someone@invalid']) {
    it(`blocks ${email} (any reason)`, () => {
      assert.equal(classifyRecipient(email).allowed, false)
    })
  }
})

group('classifyRecipient · blocked test-pattern local parts on ANY domain', () => {
  const cases = [
    { email: 'test@gmail.com',              pattern: /test/i },
    { email: 'test@yahoo.com',              pattern: /test/i },
    { email: 'test@outlook.com',            pattern: /test/i },
    { email: 'test@icloud.com',             pattern: /test/i },
    { email: 'test@nomadzgear.com',         pattern: /test/i },
    { email: 'test@my-company.co.uk',       pattern: /test/i },
    { email: 'test_123@gmail.com',          pattern: /test/i },
    { email: 'test-42@gmail.com',           pattern: /test/i },
    { email: 'testinbox@gmail.com',         pattern: /testinbox/i },
    { email: 'testinbox+random@yahoo.com',  pattern: /testinbox/i },
    { email: 'e1testinbox@gmail.com',       pattern: /e\\d\+testinbox/i },
    { email: 'e42testinbox@outlook.com',    pattern: /e\\d\+testinbox/i },
    { email: 'shop_test@gmail.com',         pattern: /shop.*test/i },
    { email: 'shop-test@yahoo.com',         pattern: /shop.*test/i },
    { email: 'shoptest@icloud.com',         pattern: /shop.*test/i },
    { email: 'transfer_test@gmail.com',     pattern: /transfer.*test/i },
    { email: 'transfer-test@yahoo.com',     pattern: /transfer.*test/i },
    { email: 'logout_test@gmail.com',       pattern: /logout.*test/i },
    { email: 'logout-test@nomadzgear.com',  pattern: /logout.*test/i },
    { email: 'manual_1785@gmail.com',       pattern: /manual/i },
    { email: 'manual1785@yahoo.com',        pattern: /manual/i },
    { email: 'demo@gmail.com',              pattern: /demo/i },
    { email: 'demo42@gmail.com',            pattern: /demo/i },
    { email: 'placeholder@gmail.com',       pattern: /placeholder/i },
    { email: 'fake@gmail.com',              pattern: /fake/i },
    { email: 'noreply@gmail.com',           pattern: /noreply/i },
    { email: 'donotreply@gmail.com',        pattern: /donotreply/i },
  ]
  for (const { email } of cases) {
    it(`blocks ${email}`, () => {
      const r = classifyRecipient(email)
      assert.equal(r.allowed, false, `${email} should be blocked`)
      assert.equal(r.reason, 'test_pattern_local', `unexpected reason: ${r.reason} for ${email}`)
    })
  }
})

group('classifyRecipient · blocked subaddress tags on ANY domain', () => {
  for (const email of [
    'customer+test@gmail.com',
    'ashley+test@yahoo.com',
    'user.name+test@outlook.com',
    'foo+fwdtest@gmail.com',
    'foo+fwdtest@yahoo.com',
    'foo+forward@gmail.com',
    'foo+forward@icloud.com',
  ]) {
    it(`blocks ${email}`, () => {
      const r = classifyRecipient(email)
      assert.equal(r.allowed, false, `${email} should be blocked`)
      assert.equal(r.reason, 'test_pattern_subaddress', `unexpected reason: ${r.reason} for ${email}`)
    })
  }
})

group('classifyRecipient · malformed / missing', () => {
  it('blocks empty', () => { assert.equal(classifyRecipient('').allowed, false) })
  it('blocks null', () => { assert.equal(classifyRecipient(null).allowed, false) })
  it('blocks no @', () => { assert.equal(classifyRecipient('nobody').allowed, false) })
  it('blocks no domain part', () => { assert.equal(classifyRecipient('bob@').allowed, false) })
  it('blocks no tld', () => { assert.equal(classifyRecipient('bob@localonly').allowed, false) })
})

group('classifyRecipient · real customers still ALLOWED', () => {
  const okEmails = [
    'ashley@nomadzgear.com',
    'lucas.p@gmail.com',
    'contact@my-company.co.uk',
    'joe.smith@yahoo.com',
    'sarah@outlook.com',
    'billing@icloud.com',
    // subaddress tags that are NOT reserved for testing
    'customer+news@gmail.com',
    'customer+order-1234@gmail.com',
    'customer+billing@gmail.com',
    'customer+updates@yahoo.com',
    // "testify", "attest" etc. must NOT match /^test/ boundaries
    'testify@gmail.com',      // starts with test but not test-boundary-word
    'attest@gmail.com',
    'protester@yahoo.com',
    'testcase@gmail.com',     // this DOES contain 'test' but doesn't match our anchored patterns
    // Real name that starts with "Tes" but full local doesn't match
    'tessa@gmail.com',
    'teresa@yahoo.com',
    'testino@gmail.com',      // an Italian surname
  ]
  for (const email of okEmails) {
    it(`allows ${email}`, () => {
      const r = classifyRecipient(email)
      assert.equal(r.allowed, true, `${email} should be allowed; got reason: ${r.reason}`)
    })
  }
})

group('classifyRecipient · Name <email> wrapper', () => {
  it('extracts email from Name <foo@bar.com>', () => {
    const r = classifyRecipient('Lucas P <lucas@nomadzgear.com>')
    assert.equal(r.allowed, true)
    assert.equal(r.normalized, 'lucas@nomadzgear.com')
  })
  it('still blocks Name <test@gmail.com>', () => {
    const r = classifyRecipient('Test User <test@gmail.com>')
    assert.equal(r.allowed, false)
    assert.equal(r.reason, 'test_pattern_local')
  })
})

group('emailDeliveryMode · env pass-through & prod safety-net', () => {
  const origBase = process.env.NEXT_PUBLIC_BASE_URL
  const origMode = process.env.EMAIL_DELIVERY_MODE

  it('preview + no env → defaults to sandbox (safer)', () => {
    delete process.env.EMAIL_DELIVERY_MODE
    process.env.NEXT_PUBLIC_BASE_URL = 'https://preview.emergent.dev'
    assert.equal(emailDeliveryMode(), 'sandbox')
  })
  it('preview + env=sandbox → sandbox', () => {
    process.env.EMAIL_DELIVERY_MODE = 'sandbox'
    process.env.NEXT_PUBLIC_BASE_URL = 'https://preview.emergent.dev'
    assert.equal(emailDeliveryMode(), 'sandbox')
  })
  it('preview + env=disabled → disabled', () => {
    process.env.EMAIL_DELIVERY_MODE = 'disabled'
    process.env.NEXT_PUBLIC_BASE_URL = 'https://preview.emergent.dev'
    assert.equal(emailDeliveryMode(), 'disabled')
  })
  it('preview + env=live → live', () => {
    process.env.EMAIL_DELIVERY_MODE = 'live'
    process.env.NEXT_PUBLIC_BASE_URL = 'https://preview.emergent.dev'
    assert.equal(emailDeliveryMode(), 'live')
  })
  it('preview + garbage env → sandbox default', () => {
    process.env.EMAIL_DELIVERY_MODE = 'flurbo'
    process.env.NEXT_PUBLIC_BASE_URL = 'https://preview.emergent.dev'
    assert.equal(emailDeliveryMode(), 'sandbox')
  })

  it('production host + no env → forced live (safety net)', () => {
    delete process.env.EMAIL_DELIVERY_MODE
    process.env.NEXT_PUBLIC_BASE_URL = 'https://nomadzgear.com'
    assert.equal(emailDeliveryMode(), 'live')
  })
  it('production host + env=sandbox → OVERRIDDEN to live', () => {
    process.env.EMAIL_DELIVERY_MODE = 'sandbox'
    process.env.NEXT_PUBLIC_BASE_URL = 'https://nomadzgear.com'
    assert.equal(emailDeliveryMode(), 'live')
  })
  it('production host + env=disabled → respects disabled', () => {
    process.env.EMAIL_DELIVERY_MODE = 'disabled'
    process.env.NEXT_PUBLIC_BASE_URL = 'https://nomadzgear.com'
    assert.equal(emailDeliveryMode(), 'disabled')
  })
  it('www.nomadzgear.com counts as production host', () => {
    process.env.EMAIL_DELIVERY_MODE = 'sandbox'
    process.env.NEXT_PUBLIC_BASE_URL = 'https://www.nomadzgear.com'
    assert.equal(emailDeliveryMode(), 'live')
  })
  it('preview.nomadzgear.com is NOT treated as production', () => {
    process.env.EMAIL_DELIVERY_MODE = 'sandbox'
    process.env.NEXT_PUBLIC_BASE_URL = 'https://preview.nomadzgear.com'
    assert.equal(emailDeliveryMode(), 'sandbox')
  })
  it('localhost:3000 is NOT treated as production', () => {
    process.env.EMAIL_DELIVERY_MODE = 'sandbox'
    process.env.NEXT_PUBLIC_BASE_URL = 'http://localhost:3000'
    assert.equal(emailDeliveryMode(), 'sandbox')
  })

  // Restore
  process.env.NEXT_PUBLIC_BASE_URL = origBase || ''
  process.env.EMAIL_DELIVERY_MODE = origMode || ''
})

console.log(`\n== ${passed} passed · ${failed} failed ==`)
process.exit(failed === 0 ? 0 : 1)
