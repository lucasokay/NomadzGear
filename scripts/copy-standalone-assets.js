// Post-build helper for Next.js standalone mode.
// Next.js `output: 'standalone'` produces a self-contained `.next/standalone/` folder
// that is NOT bundled with the `public/` directory or `.next/static/` (client chunks).
// Without these, deployed sites serve broken images, broken JS, and 404s for /favicon, /brand/*.png, etc.
//
// This script runs automatically after `next build` (see package.json "postbuild")
// and copies:
//   /public          -> .next/standalone/public
//   .next/static     -> .next/standalone/.next/static
//
// Docs: https://nextjs.org/docs/pages/api-reference/next-config-js/output#automatically-copying-traced-files

const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const STANDALONE = path.join(ROOT, '.next', 'standalone')

if (!fs.existsSync(STANDALONE)) {
  console.log('[copy-standalone-assets] Skipped: .next/standalone/ does not exist. Are you using output:"standalone"?')
  process.exit(0)
}

function copyRecursive(src, dst) {
  if (!fs.existsSync(src)) {
    console.warn(`[copy-standalone-assets] Missing source: ${src}`)
    return
  }
  const stat = fs.statSync(src)
  if (stat.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true })
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dst, entry))
    }
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true })
    fs.copyFileSync(src, dst)
  }
}

const targets = [
  { src: path.join(ROOT, 'public'),                        dst: path.join(STANDALONE, 'public') },
  { src: path.join(ROOT, '.next', 'static'),               dst: path.join(STANDALONE, '.next', 'static') },
  // Phase 9 · Hostinger IMAP poller is a plain CommonJS daemon that Next.js's
  // standalone output DOES NOT trace (dynamic require in instrumentation).
  // Ship it explicitly so production start-up finds /app/lib/inbox-poller-daemon.cjs.
  { src: path.join(ROOT, 'lib', 'inbox-poller-daemon.cjs'), dst: path.join(STANDALONE, 'lib', 'inbox-poller-daemon.cjs') },
]

for (const { src, dst } of targets) {
  console.log(`[copy-standalone-assets] ${path.relative(ROOT, src)} -> ${path.relative(ROOT, dst)}`)
  copyRecursive(src, dst)
}

console.log('[copy-standalone-assets] Done ✔  public/, .next/static/ and lib/inbox-poller-daemon.cjs are now bundled with the standalone server.')
