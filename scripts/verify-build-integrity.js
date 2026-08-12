#!/usr/bin/env node
/**
 * Pre-build source integrity guard (runs automatically via the "prebuild" script).
 *
 * Background: deploy builds used to apply a sed patch to app/studio/page.js that
 * deleted the design-count declaration and then failed to re-insert it because the
 * insert pattern no longer matched. Both sed calls ended in `|| true`, so the build
 * continued with broken source and only died later during static generation of
 * /studio with "ReferenceError: totalDesignCount is not defined".
 *
 * This guard asserts the invariants that patch used to break, and exits non-zero
 * BEFORE the Next.js build starts, so any future build-time source rewriting fails
 * fast with an actionable message instead of shipping a broken bundle.
 */
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..')

const checks = [
  {
    file: 'lib/design-count.js',
    pattern: /export\s+function\s+getTotalDesignCount\s*\(/,
    reason: 'must export getTotalDesignCount() - the studio page imports it',
  },
  {
    file: 'app/studio/page.js',
    pattern: /import\s*\{[^}]*getTotalDesignCount[^}]*\}\s*from\s*['"]@\/lib\/design-count['"]/,
    reason: 'must import getTotalDesignCount from @/lib/design-count',
  },
  {
    file: 'app/studio/page.js',
    pattern: /const\s+totalDesignCount\s*=/,
    reason: 'must declare totalDesignCount (it is read by useEffect/calcQuote below)',
  },
]

const failures = []

for (const check of checks) {
  const abs = path.join(root, check.file)
  let src
  try {
    src = fs.readFileSync(abs, 'utf8')
  } catch (err) {
    failures.push(check.file + ': cannot be read (' + err.code + ')')
    continue
  }
  if (!check.pattern.test(src)) {
    failures.push(check.file + ': ' + check.reason)
  }
}

if (failures.length > 0) {
  console.error('')
  console.error('[verify-build-integrity] BUILD BLOCKED - source invariants failed:')
  for (const failure of failures) console.error('  * ' + failure)
  console.error('')
  console.error('Most likely cause: a build-time source patch (sed/patch step in the')
  console.error('deployment image) rewrote these files. Remove that patch and fix the')
  console.error('source directly instead of editing it during the build.')
  console.error('')
  process.exit(1)
}

console.log('[verify-build-integrity] OK - studio design-count invariants intact')
