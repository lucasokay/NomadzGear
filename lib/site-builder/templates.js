// Phase 9 · Templates + Reusable Global Sections store.
//
// Two conceptually different features share this file so a future extraction
// stays trivial:
//
// 1. TEMPLATES  (kind='section' | kind='page') — a one-shot copy source.
//    Inserting a template clones its `tree` with fresh block IDs so nothing
//    is linked back afterwards.  Great for design patterns you want to reuse
//    but customise independently on each page (hero variants, promo layouts).
//
// 2. REUSABLE SECTIONS  — a linked/global section.  A page tree references
//    it via a `global-section` block with `{ sectionId }`.  Editing the
//    section updates every page that renders it.  "Detach" replaces the
//    reference on a single page with a deep copy of the section's current
//    tree (with fresh IDs), turning that instance independent while other
//    pages keep tracking the master.
//
// Neither feature duplicates page data or shop data — trees are stored as
// JSON block trees that pass through the SAME `sanitizeTree()` guard used
// for pages, so the security model is unchanged.
//
// NEVER touched by these helpers: shop, orders, payments, inventory, email.

import { MongoClient } from 'mongodb'
import { v4 as uuidv4 } from 'uuid'
import { sanitizeTree } from './blocks'

let __client = null
async function getDb() {
  if (!__client) __client = await MongoClient.connect(process.env.MONGO_URL)
  return __client.db(process.env.DB_NAME || 'nomadz_gear')
}

const COL_TEMPLATES = 'builder_templates'
const COL_SECTIONS  = 'builder_sections'
const COL_SEC_REVS  = 'builder_section_revisions'
const COL_PAGES     = 'builder_pages'   // read-only reverse-lookup

// ─── ID regen (prevent collisions on template insert / detach) ─────────────
// Recursively assigns a fresh block ID to every node so re-inserting a
// subtree into another tree can never collide with existing IDs.  Also
// rewrites childOrder maps so the responsive layout survives.
function newId() { return 'blk_' + uuidv4().replace(/-/g, '').slice(0, 10) }
export function regenerateIds(node) {
  if (!node || typeof node !== 'object') return null
  const idMap = new Map()
  const walk = (n) => {
    const oldId = n.id
    n.id = newId()
    if (oldId) idMap.set(oldId, n.id)
    if (Array.isArray(n.children)) n.children.forEach(walk)
  }
  walk(node)
  // Rewrite childOrder ids using the mapping.
  const rewrite = (n) => {
    if (n.childOrder && typeof n.childOrder === 'object') {
      const co = {}
      for (const bp of ['tablet','mobile']) {
        const arr = n.childOrder[bp]
        if (Array.isArray(arr)) co[bp] = arr.map(id => idMap.get(id) || id).filter(Boolean)
      }
      n.childOrder = co
    }
    if (Array.isArray(n.children)) n.children.forEach(rewrite)
  }
  rewrite(node)
  return node
}

// ═════════════════════════════════════════════════════════════════════════
// TEMPLATE LIBRARY (one-shot snapshots)
// ═════════════════════════════════════════════════════════════════════════

const TEMPLATE_KINDS = new Set(['section', 'page'])
const CATEGORY_MAX = 60
const NAME_MAX = 120
const DESC_MAX = 400

function sanitizeString(s, max = NAME_MAX) {
  if (s == null) return ''
  return String(s).slice(0, max)
}
function sanitizeCategory(c) {
  const s = sanitizeString(c, CATEGORY_MAX).toLowerCase().replace(/[^a-z0-9\-_ ]+/g, '').trim()
  return s || 'uncategorized'
}
function sanitizeTags(t) {
  if (!Array.isArray(t)) return []
  return t.slice(0, 12).map(x => sanitizeString(x, 40).toLowerCase().replace(/[^a-z0-9\-_ ]+/g, '').trim()).filter(Boolean)
}

export async function listTemplates(filter = {}) {
  const db = await getDb()
  const q = {}
  if (filter.kind && TEMPLATE_KINDS.has(filter.kind)) q.kind = filter.kind
  if (filter.category) q.category = sanitizeCategory(filter.category)
  const rows = await db.collection(COL_TEMPLATES).find(q).sort({ updatedAt: -1 }).limit(500).toArray()
  return rows.map(({ _id, ...t }) => t)
}

export async function getTemplate(id) {
  const db = await getDb()
  const t = await db.collection(COL_TEMPLATES).findOne({ id })
  if (!t) return null
  const { _id, ...clean } = t
  return clean
}

// Create a template from a subtree (kind='section') or a full page tree (kind='page').
export async function createTemplate({ kind, name, category, description, tags, tree, thumbnail, createdBy }) {
  if (!TEMPLATE_KINDS.has(kind)) throw new Error(`kind must be one of ${[...TEMPLATE_KINDS].join(', ')}`)
  const cleanTree = sanitizeTree(tree)
  if (!cleanTree) throw new Error('Invalid tree — sanitize returned null')
  // For kind='section' we require the top-level node to be a section OR
  // container so it can be inserted as a self-contained sibling anywhere.
  if (kind === 'section' && !['section', 'container'].includes(cleanTree.type)) {
    throw new Error('A section template must start with a section or container block. Select a section on the canvas before saving.')
  }
  const db = await getDb()
  const now = new Date().toISOString()
  const doc = {
    id: uuidv4(),
    kind,
    name: sanitizeString(name || (kind === 'page' ? 'Untitled page template' : 'Untitled section template'), NAME_MAX),
    category: sanitizeCategory(category || 'general'),
    description: sanitizeString(description || '', DESC_MAX),
    tags: sanitizeTags(tags),
    tree: cleanTree,
    thumbnail: sanitizeString(thumbnail || '', 500),
    createdBy, createdAt: now, updatedAt: now,
    usageCount: 0,
  }
  await db.collection(COL_TEMPLATES).insertOne(doc)
  const { _id, ...clean } = doc
  return clean
}

export async function updateTemplate(id, patch = {}, admin) {
  const db = await getDb()
  const $set = { updatedAt: new Date().toISOString() }
  if (patch.name !== undefined)        $set.name = sanitizeString(patch.name, NAME_MAX)
  if (patch.category !== undefined)    $set.category = sanitizeCategory(patch.category)
  if (patch.description !== undefined) $set.description = sanitizeString(patch.description, DESC_MAX)
  if (patch.tags !== undefined)        $set.tags = sanitizeTags(patch.tags)
  if (patch.thumbnail !== undefined)   $set.thumbnail = sanitizeString(patch.thumbnail, 500)
  await db.collection(COL_TEMPLATES).updateOne({ id }, { $set })
  return getTemplate(id)
}

export async function deleteTemplate(id) {
  const db = await getDb()
  await db.collection(COL_TEMPLATES).deleteOne({ id })
  return { ok: true }
}

export async function duplicateTemplate(id, admin) {
  const src = await getTemplate(id)
  if (!src) throw new Error('Template not found')
  return createTemplate({
    kind: src.kind,
    name: `${src.name} (Copy)`.slice(0, NAME_MAX),
    category: src.category,
    description: src.description,
    tags: src.tags,
    tree: src.tree,
    thumbnail: src.thumbnail,
    createdBy: admin,
  })
}

// Bump the usage counter — analytics only, best-effort (never throws).
export async function bumpTemplateUsage(id) {
  try {
    const db = await getDb()
    await db.collection(COL_TEMPLATES).updateOne({ id }, { $inc: { usageCount: 1 } })
  } catch (_) { /* noop */ }
}

// Return a copy of the template's tree with FRESH ids so callers can inject
// it into a page without collision risk.  Always runs sanitize again.
export async function materializeTemplate(id) {
  const t = await getTemplate(id)
  if (!t) throw new Error('Template not found')
  const cloned = JSON.parse(JSON.stringify(t.tree || null))
  const clean = sanitizeTree(cloned)
  if (!clean) throw new Error('Template tree is invalid')
  return regenerateIds(clean)
}

// ═════════════════════════════════════════════════════════════════════════
// REUSABLE GLOBAL SECTIONS (linked, edit-once-update-everywhere)
// ═════════════════════════════════════════════════════════════════════════

export async function listSections() {
  const db = await getDb()
  const rows = await db.collection(COL_SECTIONS).find({}).sort({ updatedAt: -1 }).limit(300).toArray()
  return rows.map(({ _id, ...s }) => s)
}

export async function getSection(id) {
  const db = await getDb()
  const s = await db.collection(COL_SECTIONS).findOne({ id })
  if (!s) return null
  const { _id, ...clean } = s
  return clean
}

// Return the tree that should render for a given section reference:
// prefer the published tree; if unpublished, return the draft tree so admins
// see their work-in-progress while editing.
export function resolveSectionTree(section, { preview = false } = {}) {
  if (!section) return null
  if (preview && section.draftTree) return section.draftTree
  return section.publishedTree || section.draftTree || null
}

export async function createSection({ name, category, tree, createdBy }) {
  const cleanTree = sanitizeTree(tree)
  if (!cleanTree) throw new Error('Invalid tree — sanitize returned null')
  if (!['section', 'container'].includes(cleanTree.type)) {
    throw new Error('A reusable section must start with a section or container block.')
  }
  const db = await getDb()
  const now = new Date().toISOString()
  const doc = {
    id: uuidv4(),
    name: sanitizeString(name || 'Untitled reusable section', NAME_MAX),
    category: sanitizeCategory(category || 'general'),
    draftTree: cleanTree,
    publishedTree: null,
    status: 'draft',
    createdBy, createdAt: now, updatedAt: now, publishedAt: null,
  }
  await db.collection(COL_SECTIONS).insertOne(doc)
  await pushSectionRevision(doc.id, cleanTree, createdBy, 'Initial revision')
  const { _id, ...clean } = doc
  return clean
}

export async function updateSection(id, patch = {}, admin) {
  const db = await getDb()
  const cur = await getSection(id)
  if (!cur) throw new Error('Section not found')
  const $set = { updatedAt: new Date().toISOString() }
  if (patch.name     !== undefined) $set.name = sanitizeString(patch.name, NAME_MAX)
  if (patch.category !== undefined) $set.category = sanitizeCategory(patch.category)
  if (patch.tree     !== undefined) {
    const cleanTree = sanitizeTree(patch.tree)
    if (!cleanTree) throw new Error('Invalid tree — sanitize returned null')
    $set.draftTree = cleanTree
    // Draft edits DON'T touch publishedTree — that's what makes edit-once-update-everywhere safe.
    $set.status = 'draft'
    await pushSectionRevision(id, cleanTree, admin, patch.note || 'Draft update')
  }
  await db.collection(COL_SECTIONS).updateOne({ id }, { $set })
  return getSection(id)
}

export async function publishSection(id, admin) {
  const db = await getDb()
  const cur = await getSection(id)
  if (!cur) throw new Error('Section not found')
  const tree = cur.draftTree
  if (!tree) throw new Error('No draft to publish')
  const now = new Date().toISOString()
  await db.collection(COL_SECTIONS).updateOne({ id }, { $set: { publishedTree: tree, status: 'published', publishedAt: now, updatedAt: now } })
  await pushSectionRevision(id, tree, admin, 'Published')
  return getSection(id)
}

export async function unpublishSection(id) {
  const db = await getDb()
  await db.collection(COL_SECTIONS).updateOne({ id }, { $set: { publishedTree: null, status: 'draft', updatedAt: new Date().toISOString() } })
  return getSection(id)
}

// Refuse to delete a section that is still referenced by any page (draft or
// published tree) — matches the "prevent accidental deletion when in use"
// requirement.  Returns { ok:false, usages:[{pageId,pageTitle,pageSlug}] }
// so the caller can surface the conflict to the user.
export async function deleteSection(id, { force = false } = {}) {
  const db = await getDb()
  const usages = await findSectionUsages(id)
  if (usages.length && !force) {
    return { ok: false, error: 'Section is still in use', usages }
  }
  await db.collection(COL_SECTIONS).deleteOne({ id })
  await db.collection(COL_SEC_REVS).deleteMany({ sectionId: id })
  return { ok: true }
}

export async function findSectionUsages(sectionId) {
  const db = await getDb()
  const pages = await db.collection(COL_PAGES).find({}).limit(500).toArray()
  const revIds = new Set()
  for (const p of pages) {
    if (p.draftRevisionId)     revIds.add(p.draftRevisionId)
    if (p.publishedRevisionId) revIds.add(p.publishedRevisionId)
  }
  if (!revIds.size) return []
  const revs = await db.collection('builder_revisions').find({ id: { $in: [...revIds] } }).toArray()
  const revById = new Map(revs.map(r => [r.id, r]))
  const usages = []
  const containsSection = (node) => {
    if (!node || typeof node !== 'object') return false
    if (node.type === 'global-section' && node.props?.sectionId === sectionId) return true
    return (node.children || []).some(containsSection)
  }
  for (const p of pages) {
    const inDraft = p.draftRevisionId && containsSection(revById.get(p.draftRevisionId)?.tree)
    const inPub   = p.publishedRevisionId && containsSection(revById.get(p.publishedRevisionId)?.tree)
    if (inDraft || inPub) usages.push({ pageId: p.id, pageTitle: p.title, pageSlug: p.slug, inDraft: !!inDraft, inPublished: !!inPub })
  }
  return usages
}

async function pushSectionRevision(sectionId, tree, admin, note = 'update') {
  const db = await getDb()
  const now = new Date().toISOString()
  const last = await db.collection(COL_SEC_REVS).find({ sectionId }).sort({ version: -1 }).limit(1).toArray()
  const version = (last[0]?.version || 0) + 1
  await db.collection(COL_SEC_REVS).insertOne({ id: uuidv4(), sectionId, version, tree, createdBy: admin, createdAt: now, note })
}

export async function listSectionRevisions(sectionId, limit = 50) {
  const db = await getDb()
  const rows = await db.collection(COL_SEC_REVS).find({ sectionId }).sort({ version: -1 }).limit(limit).toArray()
  return rows.map(({ _id, ...r }) => r)
}

// Restore a specific revision as the new draft (does NOT publish).
export async function restoreSectionRevision(sectionId, revisionId, admin) {
  const db = await getDb()
  const r = await db.collection(COL_SEC_REVS).findOne({ id: revisionId, sectionId })
  if (!r) throw new Error('Revision not found')
  await db.collection(COL_SECTIONS).updateOne({ id: sectionId }, { $set: { draftTree: r.tree, status: 'draft', updatedAt: new Date().toISOString() } })
  await pushSectionRevision(sectionId, r.tree, admin, `Restored from v${r.version}`)
  return getSection(sectionId)
}
