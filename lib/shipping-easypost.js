// Server-side cart normalization & parcel building for EasyPost.
// This module is NEW (Phase 5A) and lives beside the existing zone-based
// /lib/shipping.js — the older module is still used by the current checkout
// flow until customers migrate to EasyPost-backed shipping.

import crypto from 'node:crypto'

// Fallback shipping profiles. Once the shipping_profiles collection has
// user-managed entries, those take priority; these are used only if the
// admin hasn't populated the collection yet.
export const DEFAULT_PROFILE_SEED = [
  { key: 'tshirt',    name: 'T-Shirt',        weightOz: 8, lengthIn: 12, widthIn: 10, heightIn: 1, packageType: 'Parcel' },
  { key: 'tote',      name: 'Tote Bag',       weightOz: 7, lengthIn: 14, widthIn: 12, heightIn: 1, packageType: 'Parcel' },
  { key: 'wallet',    name: 'Canvas Wallet',  weightOz: 5, lengthIn: 10, widthIn: 8,  heightIn: 1, packageType: 'Parcel' },
  { key: 'transfer',  name: 'DTF Transfer',   weightOz: 4, lengthIn: 13, widthIn: 10, heightIn: 1, packageType: 'Parcel' },
  { key: 'gangsheet', name: 'Gang Sheet',     weightOz: 8, lengthIn: 24, widthIn: 12, heightIn: 1, packageType: 'Parcel' },
]

export async function ensureProfilesSeed(db) {
  const c = await db.collection('shipping_profiles').countDocuments({})
  if (c > 0) return
  const now = new Date().toISOString()
  await db.collection('shipping_profiles').insertMany(DEFAULT_PROFILE_SEED.map((p, i) => ({
    id: p.key, key: p.key, ...p, active: true, shipsSeparately: false, shippingEnabled: true,
    sortOrder: (i + 1) * 10, createdAt: now, updatedAt: now,
  })))
}

function pickProfileKey(item) {
  const t = String(item.type || '').toLowerCase()
  if (t === 'shop')      return 'tshirt'
  if (t === 'transfer')  return 'transfer'
  if (t === 'gangsheet') return 'gangsheet'
  const pid = String(item.productId || '').toLowerCase()
  if (pid.includes('tote'))   return 'tote'
  if (pid.includes('wallet')) return 'wallet'
  return 'tshirt'
}

export async function getProfile(db, key) {
  if (!key) return null
  const p = await db.collection('shipping_profiles').findOne({ key })
  if (p) return p
  return DEFAULT_PROFILE_SEED.find(s => s.key === key) || null
}

// Normalize cart items. Never trust weights/dimensions from the client — always
// re-resolve them from the shop_products document + shipping profile.
export async function normalizeCart(db, cartItems) {
  await ensureProfilesSeed(db)
  const shippable = []
  const digital = []

  for (const it of (cartItems || [])) {
    const qty = Math.max(1, parseInt(it.quantity || it.qty || 1))
    if (it.requiresShipping === false || it.shippingEnabled === false) {
      digital.push({ ...it, quantity: qty }); continue
    }

    let profileKey = it.shippingProfileKey || null
    let weightOz = 0, lengthIn = 0, widthIn = 0, heightIn = 0
    let shipsSeparately = false, freeShippingEligible = false

    if (it.type === 'shop' && it.shopProductId) {
      const p = await db.collection('shop_products').findOne({ id: it.shopProductId })
      if (p) {
        if (p.shippingEnabled === false) { digital.push({ ...it, quantity: qty }); continue }
        weightOz  = Number(p.weightOz) || 0
        lengthIn  = Number(p.lengthIn) || 0
        widthIn   = Number(p.widthIn)  || 0
        heightIn  = Number(p.heightIn) || 0
        profileKey = p.shippingProfileKey || profileKey || 'tshirt'
        shipsSeparately = !!p.shipsSeparately
        freeShippingEligible = p.freeShippingEligible !== false
      }
    }
    if (!profileKey) profileKey = pickProfileKey(it)

    const profile = await getProfile(db, profileKey)
    if (profile) {
      weightOz = weightOz || Number(profile.weightOz) || 8
      lengthIn = lengthIn || Number(profile.lengthIn) || 12
      widthIn  = widthIn  || Number(profile.widthIn)  || 10
      heightIn = heightIn || Number(profile.heightIn) || 1
      if (!shipsSeparately) shipsSeparately = !!profile.shipsSeparately
    }

    shippable.push({
      ...it, quantity: qty,
      _profileKey: profileKey, _weightOz: weightOz, _lengthIn: lengthIn,
      _widthIn: widthIn, _heightIn: heightIn,
      _shipsSeparately: shipsSeparately, _freeShippingEligible: freeShippingEligible,
    })
  }
  return { shippable, digital, requiresShipping: shippable.length > 0 }
}

// Combine non-separate items into one parcel; separate items each get their own.
export function buildParcels(shippableItems, defaults = {}) {
  const parcels = []
  const combined = []
  for (const it of shippableItems) {
    if (it._shipsSeparately) {
      for (let n = 0; n < it.quantity; n++) {
        parcels.push({
          length: Math.max(1, it._lengthIn || defaults.lengthIn || 12),
          width:  Math.max(1, it._widthIn  || defaults.widthIn  || 10),
          height: Math.max(1, it._heightIn || defaults.heightIn || 1),
          weight: Math.max(1, it._weightOz || defaults.weightOz || 8),
        })
      }
    } else combined.push(it)
  }
  if (combined.length) {
    let weight = 0, maxL = 0, maxW = 0, sumH = 0
    for (const it of combined) {
      weight += (Number(it._weightOz) || 0) * it.quantity
      maxL = Math.max(maxL, Number(it._lengthIn) || 0)
      maxW = Math.max(maxW, Number(it._widthIn)  || 0)
      sumH += (Number(it._heightIn) || 1) * it.quantity
    }
    parcels.push({
      length: Math.max(1, maxL || Number(defaults.lengthIn) || 12),
      width:  Math.max(1, maxW || Number(defaults.widthIn)  || 10),
      height: Math.max(1, Math.min(sumH, 24) || Number(defaults.heightIn) || 1),
      weight: Math.max(1, weight || Number(defaults.weightOz) || 8),
    })
  }
  return parcels
}

export function orderFingerprint(cartItems, destination) {
  const cart = (cartItems || []).map(it => ({
    type: it.type || null,
    productId: it.productId || null,
    shopProductId: it.shopProductId || null,
    variantId: it.variantId || null,
    color: it.colorId || it.colorName || null,
    size: it.size || null,
    qty: it.quantity || it.qty || 1,
  }))
  const dest = destination ? {
    s1: destination.street1, s2: destination.street2 || '',
    c: destination.city, st: destination.state, z: destination.zip,
    co: destination.country || 'US',
  } : null
  return crypto.createHash('sha256').update(JSON.stringify({ cart, dest })).digest('hex')
}

export function applyShippingRules(rateAmount, settings, subtotal) {
  const actualCost = Number(rateAmount) || 0
  let customerAmount = actualCost
  const markupType = settings?.markupType || 'none'
  const markupValue = Number(settings?.markupValue) || 0
  if (markupType === 'flat')       customerAmount += markupValue
  if (markupType === 'percentage') customerAmount = actualCost * (1 + markupValue / 100)
  const threshold = Number(settings?.freeShippingThreshold) || 0
  if (threshold > 0 && subtotal >= threshold) customerAmount = 0
  const subsidy = Math.max(0, actualCost - customerAmount)
  return {
    customerAmount: +Number(customerAmount).toFixed(2),
    actualCost:     +actualCost.toFixed(2),
    subsidy:        +subsidy.toFixed(2),
  }
}

// Read-only settings snapshot with safe defaults.
export async function getShippingSettings(db) {
  const s = await db.collection('shipping_settings').findOne({ id: 'main' })
  return s || {
    id: 'main',
    mode: 'test',
    sender: null,
    defaults: { lengthIn: 12, widthIn: 10, heightIn: 1, weightOz: 8, weightUnit: 'oz', dimensionUnit: 'in' },
    enabledCarriers: ['USPS', 'UPS'],
    enabledServices: [],
    localPickupEnabled: true,
    localPickupInstructions: 'Pick up available in St. Louis, MO. We\'ll email you when your order is ready.',
    labelFormat: 'PDF',
    labelSize: '4x6',
    autoEmailTracking: true,
    autoUpdateOrderStatus: true,
    insuranceEnabled: false,
    signatureRequired: false,
    markupType: 'none',
    markupValue: 0,
    freeShippingThreshold: 0,
  }
}
