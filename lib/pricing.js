// Shared pricing + product catalog.
//
// The PRODUCTS object below is the STATIC catalog (colors, sizes, mockup layout, tagline).
// The MUTABLE parts (basePrice, includedDesigns, additionalDesignFee, status) are stored in
// MongoDB `product_pricing` and injected at compute time — this keeps a single source of truth
// so the site, admin, cart, checkout, and email templates stay in sync when the admin edits a
// price. See /app/lib/pricing-config.js for the DB reader / writer.
export const PRODUCTS = {
  tshirt: {
    id: 'tshirt',
    name: 'Custom T-Shirt',
    tagline: '100% cotton · Premium ring-spun · Gildan / Bella+Canvas base',
    basePrice: 18,               // default seed — overridden by DB
    includedDesigns: 1,          // default seed — overridden by DB
    additionalDesignFee: 3,      // default seed — overridden by DB
    colors: [
      { id: 'black',       name: 'Black',          hex: '#0e0e11' },
      { id: 'white',       name: 'White',          hex: '#f6f6f4' },
      { id: 'sport_gray',  name: 'Sport Gray',     hex: '#c9cbcc' },
      { id: 'cherry_red',  name: 'Cherry Red',     hex: '#a4212b' },
      { id: 'maroon',      name: 'Maroon',         hex: '#5b1a1a' },
      { id: 'military',    name: 'Military Green', hex: '#4a5031' },
      { id: 'sage',        name: 'Sage Green',     hex: '#a3b58e' },
      { id: 'natural',     name: 'Natural',        hex: '#e5d9b8' },
      { id: 'navy',        name: 'Navy Blue',      hex: '#161f3d' },
    ],
    sizes: ['S', 'M', 'L', 'XL', '2XL'],
    printLocations: ['Front', 'Back', 'Left Chest', 'Right Chest', 'Sleeve'],
    // Legacy alias — some older callers still reference this.
    extraLocationFee: 3,
  },
  tote: {
    id: 'tote',
    name: 'Canvas Tote Bag',
    tagline: '100% cotton canvas · 12oz heavyweight · reinforced handles',
    basePrice: 13,
    includedDesigns: 1,
    additionalDesignFee: 3,
    colors: [
      { id: 'white',   name: 'White',   hex: '#f4f2ec' },
      { id: 'natural', name: 'Natural', hex: '#e5d5b0' },
    ],
    sizes: ['Standard'],
    printLocations: ['Front', 'Back'],
    extraLocationFee: 3,
  },
  wallet: {
    id: 'wallet',
    name: 'Canvas Wallet',
    tagline: '100% cotton canvas · waxed · hand-stitched detail',
    basePrice: 13,
    includedDesigns: 1,
    additionalDesignFee: 3,
    colors: [
      { id: 'natural', name: 'Natural',     hex: '#c9b590' },
      { id: 'black',   name: 'Black',       hex: '#18181a' },
      { id: 'sand',    name: 'Sand',        hex: '#c9b58a' },
    ],
    sizes: ['Bifold', 'Cardholder'],
    printLocations: ['Front', 'Back'],
    extraLocationFee: 3,
  },
}

export const PRINT_SIZES = [
  { id: 'small', label: 'Small (up to 4" × 4")', mult: 1.0 },
  { id: 'medium', label: 'Medium (up to 8" × 8")', mult: 1.15 },
  { id: 'large', label: 'Large (up to 12" × 14")', mult: 1.35 },
]

// Legacy — default extra design fee (fallback when a product-specific value is missing).
export const EXTRA_LOCATION_FEE = 3

/**
 * Merge the static catalog with the live pricing config (from Mongo) so every consumer
 * has one deterministic shape. Missing overrides fall back to the static defaults.
 *
 * @param {object} liveConfig  Live config map keyed by productId, e.g.
 *                             { tshirt: { basePrice, includedDesigns, additionalDesignFee, status } }
 * @returns {object}           A new PRODUCTS-shaped object with tunables injected.
 */
export function mergePricing(liveConfig) {
  if (!liveConfig || typeof liveConfig !== 'object') return PRODUCTS
  const out = {}
  for (const [pid, p] of Object.entries(PRODUCTS)) {
    const cfg = liveConfig[pid] || {}
    const basePrice          = Number.isFinite(Number(cfg.basePrice))          ? Number(cfg.basePrice)          : p.basePrice
    const includedDesigns    = Number.isFinite(Number(cfg.includedDesigns))    ? Math.max(0, parseInt(cfg.includedDesigns)) : p.includedDesigns ?? 1
    const additionalDesignFee = Number.isFinite(Number(cfg.additionalDesignFee)) ? Number(cfg.additionalDesignFee) : (p.additionalDesignFee ?? p.extraLocationFee ?? EXTRA_LOCATION_FEE)
    out[pid] = {
      ...p,
      basePrice,
      includedDesigns,
      additionalDesignFee,
      extraLocationFee: additionalDesignFee, // keep legacy alias in sync
      status: cfg.status || 'active',
    }
  }
  return out
}

/**
 * Compute the unit price for a single item using the new design-count model.
 * Returns a rich breakdown that callers can snapshot into orders / quotes so
 * historic prices are preserved even after the admin edits the pricing table.
 *
 * @param {object} args
 * @param {string} args.productId
 * @param {number} args.designCount         Total distinct design layers (front + back).
 * @param {object} [args.config]            Live pricing config (from mergePricing).
 * @returns {object}                        { basePrice, includedDesigns, additionalDesignFee, extraDesigns, unitPrice }
 */
export function computeProductPrice({ productId, designCount = 0, config = null }) {
  const catalog = config ? mergePricing(config) : PRODUCTS
  const p = catalog[productId]
  if (!p) return { error: 'Invalid product', basePrice: 0, includedDesigns: 0, additionalDesignFee: 0, extraDesigns: 0, unitPrice: 0 }
  const dc = Math.max(0, parseInt(designCount) || 0)
  const included = Math.max(0, parseInt(p.includedDesigns ?? 1) || 0)
  const extraFee = Number(p.additionalDesignFee ?? p.extraLocationFee ?? EXTRA_LOCATION_FEE) || 0
  const extraDesigns = Math.max(0, dc - included)
  const unitPrice = +(Number(p.basePrice) + extraDesigns * extraFee).toFixed(2)
  return {
    productId,
    productName: p.name,
    basePrice: +Number(p.basePrice).toFixed(2),
    includedDesigns: included,
    additionalDesignFee: +extraFee.toFixed(2),
    designCount: dc,
    extraDesigns,
    unitPrice,
    status: p.status || 'active',
  }
}

/**
 * Legacy full-quote calculator — kept for backwards compatibility with existing callers
 * (Studio, /api/quote). Extended to accept `designCount` OR the legacy `locations` param.
 * When `designCount` is provided we use the new formula; otherwise we fall back to the
 * historical `locations` interpretation (1 design included, each extra loc adds fee).
 */
export function calcQuote({ productId, quantity = 1, printSizeId = 'small', locations, designCount, rush = false, pickup = true, config = null }) {
  const catalog = config ? mergePricing(config) : PRODUCTS
  const p = catalog[productId]
  if (!p) return { error: 'Invalid product' }
  const qty = Math.max(1, parseInt(quantity) || 1)
  const ps = PRINT_SIZES.find(x => x.id === printSizeId) || PRINT_SIZES[0]
  const base = Number(p.basePrice)
  const included = Math.max(0, parseInt(p.includedDesigns ?? 1) || 0)
  const perExtra = Number(p.additionalDesignFee ?? p.extraLocationFee ?? EXTRA_LOCATION_FEE)
  // designCount takes precedence; if only locations is provided, treat each location as one design.
  const dc = designCount != null ? Math.max(0, parseInt(designCount) || 0) : Math.max(1, parseInt(locations) || 1)
  const extraDesigns = Math.max(0, dc - included)
  // Wallets have historically had a fixed price — no print size upcharges.
  const printFee = p.fixedPrice ? 0 : base * (ps.mult - 1)
  const locFee = extraDesigns * perExtra
  let unit = base + printFee + locFee
  let discountPct = 0
  if (qty >= 50) discountPct = 0.20
  else if (qty >= 25) discountPct = 0.15
  else if (qty >= 10) discountPct = 0.10
  else if (qty >= 5) discountPct = 0.05
  const discountedUnit = unit * (1 - discountPct)
  const rushMult = rush ? 1.30 : 1.0
  const finalUnit = discountedUnit * rushMult
  const subtotal = finalUnit * qty
  const shipping = pickup ? 0 : (qty <= 3 ? 6.5 : qty <= 10 ? 9.5 : 14.5)
  const total = subtotal + shipping
  return {
    productId, productName: p.name, quantity: qty,
    basePrice: +base.toFixed(2),
    includedDesigns: included,
    additionalDesignFee: +perExtra.toFixed(2),
    designCount: dc,
    extraDesigns,
    // legacy alias for older admin views
    locations: dc,
    locFee: +locFee.toFixed(2),
    printSize: ps.label,
    printFee: +printFee.toFixed(2),
    extraLocationFee: perExtra,
    rush, pickup,
    unitPrice: +finalUnit.toFixed(2),
    discountPct,
    subtotal: +subtotal.toFixed(2),
    shipping: +shipping.toFixed(2),
    total: +total.toFixed(2),
    turnaround: rush ? '2–3 business days' : '5–7 business days',
  }
}

// Apply a coupon (percent-off) to a subtotal.
export function applyCouponDiscount(subtotal, coupon) {
  if (!coupon || !coupon.discountPct) return { discount: 0, discounted: subtotal }
  const discount = Math.max(0, +(subtotal * coupon.discountPct).toFixed(2))
  return { discount, discounted: +(subtotal - discount).toFixed(2) }
}
