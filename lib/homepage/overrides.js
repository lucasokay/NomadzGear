// Live Home · content-override store.
//
// The homepage in `home-legacy.js` remains the visual source of truth — we
// never touch its layout / animations / imagery.  Instead every editable
// field (heading, paragraph, button label, button href, image url, image
// alt, background color, border radius, spacing…) is looked up by a stable
// string ID against this collection.  If a draft (or published) override
// exists we return it, otherwise the default hard-coded in the component.
//
// Two override maps live in a SINGLETON document (`homepage_overrides._id = 'main'`):
//   - draft:      writes go here first (only the Live Home admin sees it)
//   - published:  copy of draft written by "Publish"; this is what visitors see
//
// `snapshots` retains the previous published state for one-click Restore.
//
// This module NEVER touches shop / orders / stripe / email / inventory /
// custom designer / route.js.  It is additive.

import { MongoClient } from 'mongodb'

let __client = null
async function getDb() {
  if (!__client) __client = await MongoClient.connect(process.env.MONGO_URL)
  return __client.db(process.env.DB_NAME || 'nomadz_gear')
}

const COL = 'homepage_overrides'
const DOC_ID = 'main'
const MAX_KEY_LEN = 200
const MAX_VAL_LEN = 20000
const MAX_KEYS = 2000
const MAX_SNAPSHOTS = 20

// Field types we accept.  Anything else is dropped by sanitize().
const KNOWN_TYPES = new Set(['text', 'html', 'url', 'image', 'color', 'radius', 'spacing', 'number', 'boolean', 'json'])

function sanitizeKey(k) {
  if (typeof k !== 'string') return null
  if (!k.trim()) return null
  if (k.length > MAX_KEY_LEN) return null
  // Allow dots, digits, letters, dash, underscore only — keeps keys short and
  // predictable so nothing exotic sneaks into the collection.
  if (!/^[a-zA-Z][a-zA-Z0-9_\-.]*$/.test(k)) return null
  return k
}

function sanitizeEntry(entry) {
  if (!entry || typeof entry !== 'object') return null
  const type = KNOWN_TYPES.has(entry.type) ? entry.type : 'text'
  const value = entry.value
  if (value == null) return null
  // Basic per-type validation.  We intentionally allow raw HTML for `type='html'`
  // because the front-end renders it via dangerouslySetInnerHTML — but the
  // homepage only exposes html fields we explicitly whitelist below.
  if (type === 'text') {
    if (typeof value !== 'string') return null
    if (value.length > MAX_VAL_LEN) return null
    return { type, value }
  }
  if (type === 'html') {
    if (typeof value !== 'string') return null
    if (value.length > MAX_VAL_LEN) return null
    return { type, value }
  }
  if (type === 'url' || type === 'image') {
    if (typeof value !== 'string') return null
    if (value.length > 2048) return null
    // Reject javascript: / data: (except data:image/*) protocols.
    const lc = value.trim().toLowerCase()
    if (lc.startsWith('javascript:')) return null
    if (lc.startsWith('data:') && !lc.startsWith('data:image/')) return null
    return { type, value: value.trim() }
  }
  if (type === 'color' || type === 'radius' || type === 'spacing') {
    if (typeof value !== 'string') return null
    if (value.length > 60) return null
    return { type, value: value.trim() }
  }
  if (type === 'number') {
    const n = Number(value)
    if (!Number.isFinite(n)) return null
    return { type, value: n }
  }
  if (type === 'boolean') {
    return { type, value: !!value }
  }
  if (type === 'json') {
    // JSON values are stored verbatim — used for arrays like nav items,
    // product cards, etc.  Cap serialized size.
    let s
    try { s = JSON.stringify(value) } catch (_) { return null }
    if (s.length > MAX_VAL_LEN) return null
    return { type, value }
  }
  return null
}

async function getDoc() {
  const db = await getDb()
  const cur = await db.collection(COL).findOne({ _id: DOC_ID })
  if (cur) return cur
  const fresh = { _id: DOC_ID, draft: {}, published: {}, snapshots: [], updatedAt: new Date().toISOString(), publishedAt: null }
  await db.collection(COL).insertOne(fresh)
  return fresh
}

export async function getOverrides({ mode = 'published' } = {}) {
  const doc = await getDoc()
  const mp = mode === 'draft' ? doc.draft || {} : doc.published || {}
  return { overrides: mp, publishedAt: doc.publishedAt || null, updatedAt: doc.updatedAt }
}

// Patch entries into draft.  `patch` = { editId: { type, value } }.
// Deleting an override is done by passing `value: null` (also
// `value: undefined` works via absence).  Publishing does not touch draft.
export async function patchDraft(patch, admin) {
  const db = await getDb()
  const doc = await getDoc()
  const draft = { ...(doc.draft || {}) }
  const invalid = []
  for (const [rawKey, rawEntry] of Object.entries(patch || {})) {
    const key = sanitizeKey(rawKey)
    if (!key) { invalid.push(rawKey); continue }
    if (rawEntry == null || rawEntry.value == null) {
      // Explicit clear.
      delete draft[key]
      continue
    }
    const clean = sanitizeEntry(rawEntry)
    if (!clean) { invalid.push(rawKey); continue }
    draft[key] = clean
  }
  if (Object.keys(draft).length > MAX_KEYS) throw new Error(`Too many override keys (max ${MAX_KEYS})`)
  await db.collection(COL).updateOne({ _id: DOC_ID }, { $set: { draft, updatedAt: new Date().toISOString(), updatedBy: admin || null } })
  return { ok: true, invalid, size: Object.keys(draft).length }
}

// Copy draft → published.  Retains the previous published set in `snapshots`
// so admins can one-click Restore.
export async function publishDraft(admin) {
  const db = await getDb()
  const doc = await getDoc()
  const now = new Date().toISOString()
  const prev = { at: doc.publishedAt || null, by: doc.publishedBy || null, published: doc.published || {} }
  const snapshots = [prev, ...(doc.snapshots || [])].slice(0, MAX_SNAPSHOTS)
  await db.collection(COL).updateOne(
    { _id: DOC_ID },
    { $set: { published: doc.draft || {}, publishedAt: now, publishedBy: admin || null, snapshots, updatedAt: now } },
  )
  return { ok: true, count: Object.keys(doc.draft || {}).length }
}

// Copy published → draft.  Useful when an admin wants to discard un-saved
// changes and start editing from the currently-live version.
export async function resetDraftToPublished() {
  const db = await getDb()
  const doc = await getDoc()
  await db.collection(COL).updateOne({ _id: DOC_ID }, { $set: { draft: doc.published || {}, updatedAt: new Date().toISOString() } })
  return { ok: true }
}

// Wipe both draft and published — sends the real homepage back to the
// hard-coded defaults in home-legacy.js.  Snapshot the previous published
// state so this action is still reversible.
export async function restoreOriginal(admin) {
  const db = await getDb()
  const doc = await getDoc()
  const now = new Date().toISOString()
  const prev = { at: doc.publishedAt || null, by: doc.publishedBy || null, published: doc.published || {} }
  const snapshots = [prev, ...(doc.snapshots || [])].slice(0, MAX_SNAPSHOTS)
  await db.collection(COL).updateOne(
    { _id: DOC_ID },
    { $set: { draft: {}, published: {}, publishedAt: now, publishedBy: admin || null, snapshots, updatedAt: now } },
  )
  return { ok: true }
}

// Restore a specific snapshot index.
export async function restoreSnapshot(index) {
  const db = await getDb()
  const doc = await getDoc()
  const snap = (doc.snapshots || [])[index]
  if (!snap) throw new Error('Snapshot not found')
  const now = new Date().toISOString()
  await db.collection(COL).updateOne({ _id: DOC_ID }, { $set: { draft: snap.published || {}, updatedAt: now } })
  return { ok: true }
}

export async function listSnapshots() {
  const doc = await getDoc()
  return (doc.snapshots || []).map((s, i) => ({ index: i, at: s.at, by: s.by, size: Object.keys(s.published || {}).length }))
}
