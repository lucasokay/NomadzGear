// Phase 9 · Reusable-section data reader for SSR.
//
// Walks the block tree, collects every unique `global-section` reference,
// fetches those sections in ONE query, resolves each to the correct tree
// (published for public, draft for preview), and returns a
// `{ sectionId → { section, tree } }` map so the render pass stays synchronous.
//
// The renderer never fetches sections lazily during render — that would cause
// N+1 queries and unpredictable RSC waterfalls.  This is the ONLY entry point.

import { MongoClient } from 'mongodb'
import { sanitizeTree } from './blocks'

let __client = null
async function getDb() {
  if (!__client) __client = await MongoClient.connect(process.env.MONGO_URL)
  return __client.db(process.env.DB_NAME || 'nomadz_gear')
}

// Walk a tree (or an array of trees) and collect referenced section IDs.
function collectIds(tree, out) {
  if (!tree || typeof tree !== 'object') return
  if (tree.type === 'global-section' && tree.props?.sectionId) out.add(String(tree.props.sectionId))
  const kids = tree.children || []
  for (const k of kids) collectIds(k, out)
}

// Public entry: pass one or more trees; get back the resolved section map.
export async function prefetchSectionData(trees, { preview = false } = {}) {
  const ids = new Set()
  const list = Array.isArray(trees) ? trees : [trees]
  for (const t of list) collectIds(t, ids)
  if (!ids.size) return { sections: {} }
  try {
    const db = await getDb()
    const rows = await db.collection('builder_sections').find({ id: { $in: [...ids] } }).limit(200).toArray()
    const map = {}
    for (const r of rows) {
      const { _id, ...s } = r
      const tree = preview ? (s.draftTree || s.publishedTree) : (s.publishedTree || null)
      const cleanTree = tree ? sanitizeTree(tree) : null
      map[s.id] = { section: s, tree: cleanTree }
    }
    return { sections: map }
  } catch (e) {
    // Never crash the page render if a section fetch fails.
    return { sections: {} }
  }
}
