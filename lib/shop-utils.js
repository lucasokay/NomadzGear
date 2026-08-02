// Utilities & constants for the Pre-Designed Shop module.
//
// This intentionally lives OUTSIDE the existing pricing/product_colors systems so we don't
// accidentally break the custom-design pipeline. See /lib/pricing.js for that (unchanged).

// Full size list per PRD (Youth XS → Adult 5XL).
export const SHOP_SIZES = [
  { code: 'YXS',  label: 'Youth XS',  group: 'Youth' },
  { code: 'YS',   label: 'Youth S',   group: 'Youth' },
  { code: 'YM',   label: 'Youth M',   group: 'Youth' },
  { code: 'YL',   label: 'Youth L',   group: 'Youth' },
  { code: 'YXL',  label: 'Youth XL',  group: 'Youth' },
  { code: 'S',    label: 'Adult S',   group: 'Adult' },
  { code: 'M',    label: 'Adult M',   group: 'Adult' },
  { code: 'L',    label: 'Adult L',   group: 'Adult' },
  { code: 'XL',   label: 'Adult XL',  group: 'Adult' },
  { code: '2XL',  label: 'Adult 2XL', group: 'Adult' },
  { code: '3XL',  label: 'Adult 3XL', group: 'Adult' },
  { code: '4XL',  label: 'Adult 4XL', group: 'Adult' },
  { code: '5XL',  label: 'Adult 5XL', group: 'Adult' },
]

export const SHOP_STATUS = [
  { value: 'draft',     label: 'Draft',     desc: 'Saved but not visible to customers.' },
  { value: 'published', label: 'Published', desc: 'Live on /shop and searchable.' },
  { value: 'hidden',    label: 'Hidden',    desc: 'Removed from /shop, direct link still works.' },
  { value: 'sold_out',  label: 'Sold Out',  desc: 'Visible but not purchasable.' },
  { value: 'archived',  label: 'Archived',  desc: 'Hidden from admin lists (soft delete).' },
]

export function slugify(s) {
  return String(s || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
}

// Format: NG-SHOP-000001 (six-digit counter). Uses a Mongo counters doc so we never
// collide across concurrent inserts. Fully server-side — the admin form never lets
// users type a SKU (per user's decision "Her zaman otomatik").
export async function generateShopSku(db) {
  const res = await db.collection('shop_counters').findOneAndUpdate(
    { id: 'sku_seq' },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' }
  )
  const n = (res?.value?.seq) ?? (res?.seq) ?? 1
  return 'NG-SHOP-' + String(n).padStart(6, '0')
}

// Validate a product payload for create/update. Returns { ok, errors, clean }.
// `partial` = allow missing fields (used for PATCH / draft saves).
export function validateShopProduct(input, { partial = false } = {}) {
  const errors = {}
  const b = input || {}

  const title = String(b.title || '').trim()
  if (!partial && !title) errors.title = 'Product title is required.'
  if (title.length > 200) errors.title = 'Title too long.'

  const slug = String(b.slug || '').trim().toLowerCase()
  if (slug && !/^[a-z0-9-]+$/.test(slug)) errors.slug = 'Slug can only contain lowercase letters, numbers and dashes.'

  const status = String(b.status || 'draft')
  if (!SHOP_STATUS.find(s => s.value === status)) errors.status = 'Invalid status.'

  const basePrice = Number(b.basePrice)
  if (!partial && !(basePrice > 0)) errors.basePrice = 'Base price must be greater than 0.'
  if (basePrice != null && (isNaN(basePrice) || basePrice < 0)) errors.basePrice = 'Invalid base price.'

  const compareAt = b.compareAtPrice == null || b.compareAtPrice === '' ? null : Number(b.compareAtPrice)
  if (compareAt != null && (isNaN(compareAt) || compareAt < 0)) errors.compareAtPrice = 'Invalid compare-at price.'

  const sale = b.salePrice == null || b.salePrice === '' ? null : Number(b.salePrice)
  if (sale != null && (isNaN(sale) || sale < 0)) errors.salePrice = 'Invalid sale price.'
  if (sale != null && basePrice != null && sale > basePrice) errors.salePrice = 'Sale price cannot exceed base price.'

  const cost = b.cost == null || b.cost === '' ? null : Number(b.cost)
  if (cost != null && (isNaN(cost) || cost < 0)) errors.cost = 'Invalid cost.'

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    clean: {
      title,
      slug,
      status,
      basePrice: isNaN(basePrice) ? null : basePrice,
      compareAtPrice: compareAt,
      salePrice: sale,
      cost,
    },
  }
}

// Default document shape for a NEW draft. Keeps the schema predictable.
export function defaultShopProduct() {
  return {
    // basic
    title: '',
    slug: '',
    sku: '', // filled server-side
    shortDescription: '',
    fullDescription: '',
    categoryId: null,
    categoryName: '',
    tags: [],
    // status flags
    status: 'draft',
    featured: false,
    bestSeller: false,
    newArrival: true,
    onSale: false,
    // images
    mainImageUrl: '',
    mainImagePublicId: '',
    mockupImages: [],          // [{ url, publicId, colorId?, alt? }]
    // private design file
    designFile: null,          // { publicId, resourceType, format, bytes, originalName }
    // pricing
    basePrice: 0,
    compareAtPrice: null,
    salePrice: null,
    cost: null,
    sizeUpcharges: { '2XL': 0, '3XL': 0, '4XL': 0, '5XL': 0 },
    taxable: true,
    // variants (Phase 1: colors[] + sizes[])
    colors: [],                // [{ id, name, hex, mockupUrl? }]
    sizes: ['S', 'M', 'L', 'XL', '2XL'],
    // product details
    material: '',
    brand: '',
    fit: '',
    neckStyle: '',
    sleeveLength: '',
    printMethod: 'DTF',
    careInstructions: '',
    processingTime: '1–3 business days',
    shippingTime: '2–5 business days',
    localPickupAvailable: true,
    returnPolicy: '',
    // internal production
    printWidth: '',
    printHeight: '',
    printLocation: 'Front',
    frontPrintFile: null,      // { publicId, resourceType, format, bytes, originalName }
    backPrintFile: null,
    sleevePrintFile: null,
    productionNotes: '',
    internalNotes: '',
    // meta
    salesCount: 0,
    viewCount: 0,
    ratingAvg: 0,
    ratingCount: 0,
  }
}

// Strip internal-only fields when exposing to customers (public /shop).
export function toPublicShopProduct(p) {
  if (!p) return null
  const { _id, cost, designFile, frontPrintFile, backPrintFile, sleevePrintFile, productionNotes, internalNotes, ...rest } = p
  return rest
}
