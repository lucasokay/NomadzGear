// Server-side helper: read the mutable product-pricing config from Mongo.
// Seeds the `product_pricing` collection once (idempotent) so a freshly-provisioned
// database has sane defaults matching /lib/pricing.js. In-memory cache with a short TTL
// keeps hot paths fast; the admin PUT endpoint invalidates the cache on save.
import { PRODUCTS } from '@/lib/pricing'

const CACHE_TTL_MS = 30 * 1000
let _cache = null
let _cacheAt = 0

export function invalidatePricingCache() {
  _cache = null
  _cacheAt = 0
}

export async function ensurePricingSeed(db) {
  const existing = await db.collection('product_pricing').countDocuments({})
  if (existing >= Object.keys(PRODUCTS).length) return
  const now = new Date().toISOString()
  const ops = Object.values(PRODUCTS).map(p => ({
    updateOne: {
      filter: { productId: p.id },
      update: {
        $setOnInsert: {
          productId: p.id,
          name: p.name,
          basePrice: Number(p.basePrice),
          includedDesigns: Number(p.includedDesigns ?? 1),
          additionalDesignFee: Number(p.additionalDesignFee ?? p.extraLocationFee ?? 3),
          status: 'active',
          createdAt: now,
          updatedAt: now,
          updatedBy: 'seed',
        },
      },
      upsert: true,
    },
  }))
  if (ops.length) await db.collection('product_pricing').bulkWrite(ops)
}

/**
 * Returns the live pricing config keyed by productId. Cached for CACHE_TTL_MS.
 * @returns {Promise<object>}  e.g. { tshirt: { basePrice, includedDesigns, additionalDesignFee, status } }
 */
export async function getPricingConfig(db) {
  const now = Date.now()
  if (_cache && (now - _cacheAt) < CACHE_TTL_MS) return _cache
  await ensurePricingSeed(db)
  const rows = await db.collection('product_pricing').find({}).toArray()
  const map = {}
  for (const r of rows) {
    map[r.productId] = {
      basePrice: Number(r.basePrice),
      includedDesigns: Math.max(0, parseInt(r.includedDesigns ?? 1)),
      additionalDesignFee: Number(r.additionalDesignFee ?? 3),
      status: r.status || 'active',
      name: r.name || PRODUCTS[r.productId]?.name,
      updatedAt: r.updatedAt || null,
    }
  }
  _cache = map
  _cacheAt = now
  return map
}
