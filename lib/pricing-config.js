// Server-side helper: read the mutable product-pricing config from Mongo.
// Seeds the `product_pricing` collection once (idempotent) so a freshly-provisioned
// database has sane defaults matching /lib/pricing.js.
//
// NOTE: We intentionally do NOT cache the pricing map in-process. The admin panel is
// low-volume and every downstream page (storefront, cart, checkout, studio) needs to
// reflect a saved price change instantly — no 30-second wait. Mongo reads for a tiny
// 3-row collection take < 5ms so the extra fetch is invisible on the hot paths.
import { PRODUCTS } from '@/lib/pricing'

// Kept as a no-op so existing callers that import invalidatePricingCache still compile.
export function invalidatePricingCache() { /* no-op: caching is disabled for instant updates */ }

// Seed guard so we only issue the bulkWrite once per process (or when the collection is
// legitimately empty). This is a lightweight in-memory boolean, NOT a data cache — so it
// doesn't affect price freshness.
let _seedChecked = false

export async function ensurePricingSeed(db) {
  if (_seedChecked) return
  const existing = await db.collection('product_pricing').countDocuments({})
  if (existing >= Object.keys(PRODUCTS).length) { _seedChecked = true; return }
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
  _seedChecked = true
}

/**
 * Returns the live pricing config keyed by productId. Always reads fresh from Mongo so
 * admin edits show up immediately across every page.
 * @returns {Promise<object>}  e.g. { tshirt: { basePrice, includedDesigns, additionalDesignFee, status } }
 */
export async function getPricingConfig(db) {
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
      // Include sizes field from database if present
      sizes: Array.isArray(r.sizes) ? r.sizes : undefined,
    }
  }
  return map
}
