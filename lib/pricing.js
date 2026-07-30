// Shared pricing + product catalog
export const PRODUCTS = {
  tshirt: {
    id: 'tshirt',
    name: 'Custom T-Shirt',
    tagline: '100% cotton · Premium ring-spun · Gildan / Bella+Canvas base',
    basePrice: 18,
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
    extraLocationFee: 3,
  },
  tote: {
    id: 'tote',
    name: 'Canvas Tote Bag',
    tagline: '100% cotton canvas · 12oz heavyweight · reinforced handles',
    basePrice: 13,
    colors: [
      { id: 'white',   name: 'White',   hex: '#f4f2ec' },
      { id: 'natural', name: 'Natural', hex: '#e5d5b0' },
    ],
    sizes: ['Standard'],
    printLocations: ['Front', 'Back'],
    // First design included. Every additional design (front, back, or extra placement) adds +$3.
    extraLocationFee: 3,
  },
  wallet: {
    id: 'wallet',
    name: 'Canvas Wallet',
    tagline: '100% cotton canvas · waxed · hand-stitched detail',
    basePrice: 13,
    colors: [
      { id: 'natural', name: 'Natural',     hex: '#c9b590' },
      { id: 'black',   name: 'Black',       hex: '#18181a' },
      { id: 'sand',    name: 'Sand',        hex: '#c9b58a' },
    ],
    sizes: ['Bifold', 'Cardholder'],
    printLocations: ['Front', 'Back'],
    // First design included. Adding a Back design (or any second design) adds +$3 →
    // Front only = $13, Front + Back = $16 — matches Tote Bag pricing.
    extraLocationFee: 3,
  },
}

export const PRINT_SIZES = [
  { id: 'small', label: 'Small (up to 4\" × 4\")', mult: 1.0 },
  { id: 'medium', label: 'Medium (up to 8\" × 8\")', mult: 1.15 },
  { id: 'large', label: 'Large (up to 12\" × 14\")', mult: 1.35 },
]

export const EXTRA_LOCATION_FEE = 3 // +$3 per extra design across all products

export function calcQuote({ productId, quantity = 1, printSizeId = 'small', locations = 1, rush = false, pickup = true }) {
  const p = PRODUCTS[productId]
  if (!p) return { error: 'Invalid product' }
  const qty = Math.max(1, parseInt(quantity) || 1)
  const ps = PRINT_SIZES.find(x => x.id === printSizeId) || PRINT_SIZES[0]
  const locs = Math.max(1, parseInt(locations) || 1)
  const base = p.basePrice
  // Wallets have a strict fixed price — no print size upcharges.
  const printFee = p.fixedPrice ? 0 : base * (ps.mult - 1)
  const perExtraLoc = typeof p.extraLocationFee === 'number' ? p.extraLocationFee : EXTRA_LOCATION_FEE
  const locFee = Math.max(0, locs - 1) * perExtraLoc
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
    printSize: ps.label,
    printFee: +printFee.toFixed(2),
    locations: locs,
    locFee: +locFee.toFixed(2),
    extraLocationFee: perExtraLoc,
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

