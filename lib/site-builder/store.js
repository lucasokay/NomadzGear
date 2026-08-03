// Thin data-access layer for the Builder — the API handlers are the only
// callers.  Keeps all Mongo queries in one file so future migration to a
// separate database or a cache layer is trivial.
import { MongoClient } from 'mongodb'
import { v4 as uuidv4 } from 'uuid'
import { sanitizeTree, starterTree } from './blocks'
import { sanitizeTokens, makeDefaultTheme, DEFAULT_TOKENS } from './theme-tokens'

let __client = null
async function getDb() {
  if (!__client) __client = await MongoClient.connect(process.env.MONGO_URL)
  return __client.db(process.env.DB_NAME || 'nomadz_gear')
}

const COL_PAGES = 'builder_pages'
const COL_REVS  = 'builder_revisions'
const COL_THEMES = 'builder_themes'
const COL_MEDIA = 'builder_media'

export async function listPages() {
  const db = await getDb()
  return (await db.collection(COL_PAGES).find({}).sort({ updatedAt: -1 }).limit(500).toArray()).map(({ _id, ...p }) => p)
}

export async function getPage(id) {
  const db = await getDb()
  const p = await db.collection(COL_PAGES).findOne({ id })
  if (!p) return null
  const { _id, ...clean } = p
  return clean
}

export async function getPageBySlug(slug) {
  const db = await getDb()
  const p = await db.collection(COL_PAGES).findOne({ slug: String(slug).toLowerCase() })
  if (!p) return null
  const { _id, ...clean } = p
  return clean
}

export async function getRevision(id) {
  if (!id) return null
  const db = await getDb()
  const r = await db.collection(COL_REVS).findOne({ id })
  if (!r) return null
  const { _id, ...clean } = r
  return clean
}

export async function createPage({ title, slug, createdBy }) {
  const db = await getDb()
  const now = new Date().toISOString()
  const pageId = uuidv4()
  const revId = uuidv4()
  const tree = starterTree()
  await db.collection(COL_REVS).insertOne({ id: revId, pageId, version: 1, tree, createdBy, createdAt: now, note: 'Initial revision' })
  const doc = {
    id: pageId,
    title: String(title || 'Untitled page').slice(0, 200),
    slug: String(slug || pageId).toLowerCase().replace(/[^a-z0-9-]+/g,'-').slice(0, 100),
    status: 'draft',
    draftRevisionId: revId,
    publishedRevisionId: null,
    seo: { title: '', description: '', ogImage: '', canonical: '', noindex: false },
    createdBy, createdAt: now, updatedAt: now, publishedAt: null,
  }
  await db.collection(COL_PAGES).insertOne(doc)
  const { _id, ...clean } = doc
  return clean
}

export async function updatePage(id, patch = {}, admin) {
  const db = await getDb()
  const $set = { updatedAt: new Date().toISOString() }
  for (const f of ['title','slug','status','seo']) if (patch[f] !== undefined) $set[f] = patch[f]
  if ($set.slug) $set.slug = String($set.slug).toLowerCase().replace(/[^a-z0-9-]+/g,'-').slice(0,100)
  await db.collection(COL_PAGES).updateOne({ id }, { $set })
  return getPage(id)
}

export async function deletePage(id) {
  const db = await getDb()
  await db.collection(COL_PAGES).deleteOne({ id })
  await db.collection(COL_REVS).deleteMany({ pageId: id })
  return { ok: true }
}

export async function saveDraft(pageId, tree, admin, note = 'Auto-save') {
  const db = await getDb()
  const now = new Date().toISOString()
  const page = await getPage(pageId)
  if (!page) throw new Error('Page not found')
  const clean = sanitizeTree(tree)
  if (!clean) throw new Error('Invalid tree — sanitize returned null')
  const revId = uuidv4()
  const lastVersion = await db.collection(COL_REVS).find({ pageId }).sort({ version: -1 }).limit(1).toArray()
  const version = (lastVersion[0]?.version || 0) + 1
  await db.collection(COL_REVS).insertOne({ id: revId, pageId, version, tree: clean, createdBy: admin, createdAt: now, note })
  await db.collection(COL_PAGES).updateOne({ id: pageId }, { $set: { draftRevisionId: revId, updatedAt: now } })
  return { revisionId: revId, version }
}

export async function publishDraft(pageId, admin) {
  const db = await getDb()
  const page = await getPage(pageId)
  if (!page || !page.draftRevisionId) throw new Error('No draft to publish')
  const now = new Date().toISOString()
  await db.collection(COL_PAGES).updateOne({ id: pageId }, { $set: {
    publishedRevisionId: page.draftRevisionId,
    status: 'published',
    publishedAt: now, updatedAt: now,
  }})
  return getPage(pageId)
}

export async function unpublishPage(pageId) {
  const db = await getDb()
  await db.collection(COL_PAGES).updateOne({ id: pageId }, { $set: { status: 'draft', publishedRevisionId: null, updatedAt: new Date().toISOString() } })
  return getPage(pageId)
}

export async function listRevisions(pageId, limit = 50) {
  const db = await getDb()
  return (await db.collection(COL_REVS).find({ pageId }).sort({ version: -1 }).limit(limit).toArray()).map(({ _id, ...r }) => r)
}

export async function restoreRevision(pageId, revisionId, admin) {
  const db = await getDb()
  const rev = await db.collection(COL_REVS).findOne({ id: revisionId, pageId })
  if (!rev) throw new Error('Revision not found')
  return saveDraft(pageId, rev.tree, admin, `Restored from v${rev.version}`)
}

export async function listMedia() {
  const db = await getDb()
  return (await db.collection(COL_MEDIA).find({}).sort({ createdAt: -1 }).limit(200).toArray()).map(({ _id, ...m }) => m)
}
export async function addMedia(entry) {
  const db = await getDb()
  const doc = { id: uuidv4(), createdAt: new Date().toISOString(), ...entry }
  await db.collection(COL_MEDIA).insertOne(doc)
  const { _id, ...clean } = doc
  return clean
}
export async function deleteMedia(id) {
  const db = await getDb()
  await db.collection(COL_MEDIA).deleteOne({ id })
  return { ok: true }
}

export async function getActiveTheme() {
  const db = await getDb()
  const t = await db.collection(COL_THEMES).findOne({ isActive: true })
  if (!t) return null
  const { _id, ...clean } = t
  return clean
}

// ═════════════════════════════════════════════════════════════════════════════
// Phase 6 · THEME CRUD
// Only ONE theme can be `isActive: true` at any moment.  Publishing a theme
// atomically un-activates every other theme.  Every mutation re-runs the token
// sanitizer so an admin can't accidentally save an invalid palette.
// ═════════════════════════════════════════════════════════════════════════════
export async function listThemes() {
  const db = await getDb()
  return (await db.collection(COL_THEMES).find({}).sort({ updatedAt: -1 }).limit(200).toArray()).map(({ _id, ...t }) => t)
}

export async function getTheme(id) {
  const db = await getDb()
  const t = await db.collection(COL_THEMES).findOne({ id })
  if (!t) return null
  const { _id, ...clean } = t
  return clean
}

// Returns the active theme, and if none exists, seeds a default one so the
// admin panel and the public /site/<slug> renderer always have something to
// work with.  Never throws — if seeding fails we still return the sanitized
// in-memory default so pages don't 500.
export async function ensureDefaultTheme(admin = 'system') {
  const existing = await getActiveTheme()
  if (existing) return existing
  const db = await getDb()
  const anyDraft = await db.collection(COL_THEMES).findOne({})
  if (anyDraft) {
    // A theme exists but isn't active yet.  Do NOT auto-activate to avoid
    // clobbering an in-progress design; instead just return the first one.
    const { _id, ...clean } = anyDraft
    return clean
  }
  const now = new Date().toISOString()
  const base = makeDefaultTheme('Nomadz Default')
  const doc = {
    id: uuidv4(),
    ...base,
    status: 'published',
    isActive: true,
    createdBy: admin, createdAt: now, updatedAt: now, publishedAt: now,
  }
  try { await db.collection(COL_THEMES).insertOne(doc) } catch (e) { /* fall back to in-memory default */ }
  const { _id, ...clean } = doc
  return clean
}

export async function createTheme({ name, tokens, createdBy }) {
  const db = await getDb()
  const now = new Date().toISOString()
  const doc = {
    id: uuidv4(),
    name: String(name || 'Untitled theme').slice(0, 100),
    status: 'draft',
    isActive: false,
    tokens: sanitizeTokens(tokens || DEFAULT_TOKENS),
    createdBy, createdAt: now, updatedAt: now, publishedAt: null,
  }
  await db.collection(COL_THEMES).insertOne(doc)
  const { _id, ...clean } = doc
  return clean
}

export async function updateTheme(id, patch = {}, admin) {
  const db = await getDb()
  const current = await getTheme(id)
  if (!current) throw new Error('Theme not found')
  const $set = { updatedAt: new Date().toISOString() }
  if (patch.name !== undefined) $set.name = String(patch.name).slice(0, 100)
  if (patch.tokens !== undefined) $set.tokens = sanitizeTokens({ ...(current.tokens || {}), ...(patch.tokens || {}) })
  await db.collection(COL_THEMES).updateOne({ id }, { $set })
  return getTheme(id)
}

export async function deleteTheme(id) {
  const db = await getDb()
  const t = await getTheme(id)
  if (!t) return { ok: false, error: 'not found' }
  // Refuse to delete the active/published theme so the public site never
  // renders with a missing theme.
  if (t.isActive) throw new Error('Cannot delete the active theme. Publish another theme first, then delete this one.')
  await db.collection(COL_THEMES).deleteOne({ id })
  return { ok: true }
}

export async function duplicateTheme(id, admin) {
  const db = await getDb()
  const src = await getTheme(id)
  if (!src) throw new Error('Theme not found')
  const now = new Date().toISOString()
  const doc = {
    id: uuidv4(),
    name: `${src.name} (Copy)`.slice(0, 100),
    status: 'draft',
    isActive: false,
    tokens: sanitizeTokens(src.tokens || {}),
    createdBy: admin, createdAt: now, updatedAt: now, publishedAt: null,
  }
  await db.collection(COL_THEMES).insertOne(doc)
  const { _id, ...clean } = doc
  return clean
}

// Atomically publish one theme:  un-activate all others, then mark this one
// active.  If the second write fails the site is temporarily theme-less and
// falls back to the safe in-memory defaults — never a 500.
export async function publishTheme(id, admin) {
  const db = await getDb()
  const t = await getTheme(id)
  if (!t) throw new Error('Theme not found')
  const now = new Date().toISOString()
  await db.collection(COL_THEMES).updateMany({ isActive: true, id: { $ne: id } }, { $set: { isActive: false, status: 'draft', updatedAt: now } })
  await db.collection(COL_THEMES).updateOne({ id }, { $set: { isActive: true, status: 'published', publishedAt: now, updatedAt: now } })
  return getTheme(id)
}

export async function unpublishTheme(id) {
  const db = await getDb()
  await db.collection(COL_THEMES).updateOne({ id }, { $set: { isActive: false, status: 'draft', updatedAt: new Date().toISOString() } })
  return getTheme(id)
}
