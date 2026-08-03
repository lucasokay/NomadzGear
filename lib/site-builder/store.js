// Thin data-access layer for the Builder — the API handlers are the only
// callers.  Keeps all Mongo queries in one file so future migration to a
// separate database or a cache layer is trivial.
import { MongoClient } from 'mongodb'
import { v4 as uuidv4 } from 'uuid'
import { sanitizeTree, starterTree } from './blocks'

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
  return await db.collection(COL_THEMES).findOne({ isActive: true })
}
