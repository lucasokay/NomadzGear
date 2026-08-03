// Phase 8 · Server-side Stripe Tax calculation & tax code mapping.
//
// Design principles (must never break):
//  1. Never trust a client-submitted tax code, tax amount, or total.
//  2. Never hardcode a percentage rate — Stripe Tax computes rates using our
//     active tax registrations. If a jurisdiction has no registration, Stripe
//     will return tax_amount_exclusive = 0 (correctly) and we surface that.
//  3. All physical products default to `taxable=true` and use a general tangible
//     goods tax code unless the shop_product document overrides it.
//  4. Shipping is passed as a separate shipping line to Stripe Tax so the
//     jurisdiction-appropriate shipping taxability rule is applied.
//
// Stripe reference codes we use:
//   txcd_99999999 — General - Tangible Goods (used as a safe default for all
//                   our physical products: shirts, tote bags, wallets,
//                   transfers, custom apparel).
//   txcd_92010001 — Shipping - General (used for the shipping line).
//   Merchant can override any product's tax code in Admin > Shop by setting
//   shop_products.stripeTaxCode.
//
// Product taxability can be flipped via shop_products.taxable=false if needed
// (e.g. a truly non-taxable item). Default is taxable.

const DEFAULT_PRODUCT_TAX_CODE = 'txcd_99999999'
const DEFAULT_SHIPPING_TAX_CODE = 'txcd_92010001'

// Central mapping — used by both Stripe Checkout Session line items and by
// Stripe Tax Calculations for the checkout preview. Keep the two in sync.
export function resolveProductTaxCode(item) {
  if (!item) return DEFAULT_PRODUCT_TAX_CODE
  // Merchant override: shop_products.stripeTaxCode wins.
  if (item.stripeTaxCode) return String(item.stripeTaxCode)
  // Type-based fallback (all physical currently).
  const t = String(item.type || item.productId || '').toLowerCase()
  if (['shop', 'tshirt', 'tote', 'wallet', 'transfer', 'transfer-gang', 'gangsheet'].some(k => t.includes(k))) {
    return DEFAULT_PRODUCT_TAX_CODE
  }
  return DEFAULT_PRODUCT_TAX_CODE
}

export function resolveProductTaxable(item, productDoc = null) {
  if (productDoc && productDoc.taxable === false) return false
  if (item && item.taxable === false) return false
  return true
}

export function shippingTaxCode() { return DEFAULT_SHIPPING_TAX_CODE }

// Convert our normalized address into the shape Stripe Tax expects.
export function toStripeAddress(addr) {
  if (!addr) return null
  const line1 = addr.line1 || addr.street1 || ''
  const line2 = addr.line2 || addr.street2 || ''
  const city = addr.city || ''
  const state = addr.state || ''
  const postal_code = addr.zip || addr.postal_code || addr.postalCode || ''
  const country = addr.country || 'US'
  if (!line1 || !city || !state || !postal_code) return null
  return { line1, line2, city, state, postal_code, country }
}

// Whether the address is complete enough to run a Stripe Tax calculation.
export function isAddressReadyForTax(addr) { return !!toStripeAddress(addr) }

// Run a Stripe Tax Calculation.
// `taxLineItems` = [{ amount (cents, POST-DISCOUNT total for that item), reference, tax_code, tax_behavior }]
// `shippingCents` = shipping cost in cents (0 for pickup)
// `address` = normalized shipping/business address
// Returns { calculation, taxAmount, subtotal, shipping, total, breakdown }
export async function calculateStripeTax({ stripe, taxLineItems, shippingCents = 0, address, customerReference = null }) {
  if (!stripe) throw new Error('Stripe is not configured')
  const addr = toStripeAddress(address)
  if (!addr) throw new Error('Address is incomplete for tax calculation.')
  const params = {
    currency: 'usd',
    line_items: taxLineItems.map(l => ({
      amount: Math.round(l.amount),  // cents
      reference: l.reference,
      tax_code: l.tax_code || DEFAULT_PRODUCT_TAX_CODE,
      tax_behavior: l.tax_behavior || 'exclusive',
      quantity: l.quantity || 1,
    })),
    customer_details: {
      address: addr,
      address_source: 'shipping',
    },
    expand: ['line_items.data'],
  }
  if (shippingCents > 0) {
    params.shipping_cost = {
      amount: Math.round(shippingCents),
      tax_code: DEFAULT_SHIPPING_TAX_CODE,
      tax_behavior: 'exclusive',
    }
  }
  const calc = await stripe.tax.calculations.create(params)
  const breakdown = (calc.line_items?.data || []).map(li => ({
    reference: li.reference,
    amount: li.amount,
    tax: li.amount_tax,
    taxCode: li.tax_code,
    taxBehavior: li.tax_behavior,
    taxBreakdown: li.tax_breakdown || [],
  }))
  return {
    calculation: calc,
    calculationId: calc.id,
    currency: calc.currency,
    subtotal: calc.amount_total - (calc.tax_amount_exclusive || 0) - (calc.shipping_cost?.amount || 0),
    shipping: calc.shipping_cost?.amount || 0,
    shippingTax: calc.shipping_cost?.amount_tax || 0,
    tax: calc.tax_amount_exclusive || 0,      // exclusive: tax on top of subtotal
    inclusiveTax: calc.tax_amount_inclusive || 0,
    total: calc.amount_total,
    breakdown,
    location: {
      country: addr.country,
      state: addr.state,
      city: addr.city,
      postal_code: addr.postal_code,
    },
    taxDate: calc.tax_date || null,
  }
}

// List active tax registrations via Stripe (for admin status page).
export async function listTaxRegistrations(stripe) {
  if (!stripe) return { configured: false, active: [], all: [] }
  try {
    const list = await stripe.tax.registrations.list({ limit: 100 })
    const all = (list.data || []).map(r => ({
      id: r.id,
      country: r.country,
      state: r.country_options?.us?.state || null,
      status: r.status,
      activeFrom: r.active_from ? new Date(r.active_from * 1000).toISOString() : null,
      expiresAt: r.expires_at ? new Date(r.expires_at * 1000).toISOString() : null,
      type: Object.keys(r.country_options?.us || {}).find(k => k !== 'state') || null,
    }))
    const active = all.filter(r => r.status === 'active')
    return { configured: true, active, all }
  } catch (e) {
    return { configured: false, error: String(e?.message || '').slice(0, 200), active: [], all: [] }
  }
}

// Serialize the full tax snapshot we save on an order from a Stripe Tax Calculation.
export function serializeTaxSnapshot(res) {
  if (!res) return null
  return {
    calculationId: res.calculationId,
    currency: res.currency,
    subtotalCents: res.subtotal,
    shippingCents: res.shipping,
    shippingTaxCents: res.shippingTax,
    taxCents: res.tax,
    inclusiveTaxCents: res.inclusiveTax,
    totalCents: res.total,
    breakdown: res.breakdown,
    location: res.location,
    taxDate: res.taxDate,
  }
}
