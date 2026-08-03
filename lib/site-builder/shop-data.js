// Phase 8 · Shop data reader for the Visual Builder.
//
// This is a THIN read-only helper — it queries the SAME `shop_products` and
// `shop_categories` collections that `/api/shop/products` and
// `/api/shop/categories` use.  Never writes.  Never mutates.  Never touches
// checkout / orders / inventory / Stripe / EasyPost / email logic.
//
// The Builder blocks call these helpers directly from an SSR context so the
// page HTML ships without needing a client-side fetch — this keeps the
// blocks fast and prevents duplicate product data ever being cached in the
// Builder tree itself.

import { MongoClient } from 'mongodb'

let __client = null
async function getDb() {
  if (!__client) __client = await MongoClient.connect(process.env.MONGO_URL)
  return __client.db(process.env.DB_NAME || 'nomadz_gear')
}

// Strip the same internal-only fields that /api/shop/products strips so the
// SSR HTML never leaks cost / print files / production notes to the wire.
function stripInternal(p) {
  const {
    _id, cost, designFile, frontPrintFile, backPrintFile, sleevePrintFile,
    productionNotes, internalNotes, printWidth, printHeight, printLocation,
    ...rest
  } = p || {}
  return rest
}

// Sort map mirrors the existing /shop/products endpoint so the Builder never
// invents new sort semantics — the block is always consistent with the /shop
// page it eventually links to.
const SORT_MAP = {
  featured:     { featured: -1, bestSeller: -1, publishedAt: -1 },
  newest:       { publishedAt: -1, createdAt: -1 },
  best_selling: { salesCount: -1, publishedAt: -1 },
  price_asc:    { basePrice: 1 },
  price_desc:   { basePrice: -1 },
  title_az:     { title: 1 },
}

// Query products for a Builder block.  All inputs are hard-clamped so a rogue
// tree payload can't cause a full-collection scan.
export async function queryShopProducts({ source = 'newest', categorySlug = '', manualIds = [], limit = 8 } = {}) {
  const db = await getDb()
  const clampLimit = Math.max(1, Math.min(48, parseInt(limit, 10) || 8))

  if (source === 'manual') {
    // Preserve the admin's chosen ORDER regardless of Mongo's natural order.
    const ids = Array.isArray(manualIds) ? manualIds.filter(id => typeof id === 'string' && id.length < 100).slice(0, clampLimit) : []
    if (!ids.length) return []
    const rows = await db.collection('shop_products').find({ id: { $in: ids }, status: { $in: ['published', 'sold_out'] } }).toArray()
    const map = new Map(rows.map(r => [r.id, r]))
    return ids.map(id => map.get(id)).filter(Boolean).map(stripInternal)
  }

  // Non-manual sources.
  const filter = { status: { $in: ['published', 'sold_out'] } }
  let sort = SORT_MAP.newest

  if (source === 'category' && categorySlug) {
    const c = await db.collection('shop_categories').findOne({ slug: String(categorySlug).toLowerCase(), active: true })
    filter.categoryId = c?.id || '___none___'
    sort = SORT_MAP.featured
  } else if (source === 'featured') {
    filter.featured = true
    sort = SORT_MAP.featured
  } else if (source === 'best_selling') {
    sort = SORT_MAP.best_selling
  } else if (source === 'newest') {
    sort = SORT_MAP.newest
  } else {
    // Unknown source → newest (safest default).
    sort = SORT_MAP.newest
  }

  const rows = await db.collection('shop_products').find(filter).sort(sort).limit(clampLimit).toArray()
  return rows.map(stripInternal)
}

// Query active categories for the Collection Grid block.
export async function queryShopCategories({ manualIds = [], limit = 12 } = {}) {
  const db = await getDb()
  const clampLimit = Math.max(1, Math.min(48, parseInt(limit, 10) || 12))
  const filter = { active: true }
  if (Array.isArray(manualIds) && manualIds.length) {
    const ids = manualIds.filter(id => typeof id === 'string' && id.length < 100).slice(0, clampLimit)
    if (ids.length) filter.id = { $in: ids }
  }
  const rows = await db.collection('shop_categories').find(filter).sort({ sortOrder: 1, name: 1 }).limit(clampLimit).toArray()
  return rows.map(({ _id, ...rest }) => rest)
}

// Batch pre-fetch: walk a block tree, collect every unique shop query it
// needs, execute them in parallel, and return a `{ productKey → products[]
// | categoryKey → categories[] }` map so the render pass can be synchronous
// again.  Called ONCE per page (root, /site/<slug>, or Home).
export async function prefetchShopData(tree) {
  const productSpecs = new Map() // key → { source, categorySlug, manualIds, limit }
  const categorySpecs = new Map()

  const walk = (node) => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'product-grid' || node.type === 'featured-products') {
      const p = node.props || {}
      const source = node.type === 'featured-products' ? 'featured' : (p.source || 'newest')
      const key = shopKey(source, p.categorySlug, p.manualIds, p.limit)
      if (!productSpecs.has(key)) productSpecs.set(key, { source, categorySlug: p.categorySlug || '', manualIds: p.manualIds || [], limit: p.limit || 8 })
    } else if (node.type === 'collection-grid') {
      const p = node.props || {}
      const key = catKey(p.manualIds, p.limit)
      if (!categorySpecs.has(key)) categorySpecs.set(key, { manualIds: p.manualIds || [], limit: p.limit || 8 })
    }
    for (const c of (node.children || [])) walk(c)
  }
  walk(tree)

  const productEntries = await Promise.all(
    Array.from(productSpecs.entries()).map(async ([key, spec]) => [key, await queryShopProducts(spec)])
  )
  const categoryEntries = await Promise.all(
    Array.from(categorySpecs.entries()).map(async ([key, spec]) => [key, await queryShopCategories(spec)])
  )
  return {
    products:   Object.fromEntries(productEntries),
    categories: Object.fromEntries(categoryEntries),
  }
}

// Stable cache keys so identical block configs share a single query.
export function shopKey(source, categorySlug, manualIds, limit) {
  const ids = Array.isArray(manualIds) ? manualIds.slice(0, 48).join(',') : ''
  return `${source}|${categorySlug || ''}|${ids}|${limit || 8}`
}
export function catKey(manualIds, limit) {
  const ids = Array.isArray(manualIds) ? manualIds.slice(0, 48).join(',') : ''
  return `${ids}|${limit || 8}`
}
