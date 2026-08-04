// Nomadz Gear · DTF Transfer Sheet pricing library.
// All prices are USD. Backend validates via `priceTransfer` and `priceGangSheet` — never trust the frontend total.

// Individual transfer sizes with quantity-tier pricing.
// Each entry: { id, label, dims: [w, h] (inches), tiers: { qty: price } }
// The tiers are anchor points; `priceTransfer` linearly interpolates for quantities between them,
// and applies the largest tier's per-unit price for higher quantities.
export const TRANSFER_SIZES = [
  { id: 'pocket-3-5x3-5', label: 'Pocket · 3.5" × 3.5"', dims: [3.5, 3.5], tiers: { 1: 4,  5: 18, 10: 32, 25: 70,  50: 125 } },
  { id: 'small-4x4',      label: 'Small · 4" × 4"',      dims: [4, 4],     tiers: { 1: 4,  5: 18, 10: 32 } },
  { id: 'small-5x5',      label: 'Small · 5" × 5"',      dims: [5, 5],     tiers: { 1: 5,  5: 23, 10: 42 } },
  { id: 'medium-6x6',     label: 'Medium · 6" × 6"',     dims: [6, 6],     tiers: { 1: 6,  5: 28, 10: 50 } },
  { id: 'medium-8x8',     label: 'Medium · 8" × 8"',     dims: [8, 8],     tiers: { 1: 8,  5: 38, 10: 70 } },
  { id: 'medium-8x10',    label: 'Medium · 8" × 10"',    dims: [8, 10],    tiers: { 1: 9,  5: 42, 10: 80 } },
  { id: 'large-10x10',    label: 'Large · 10" × 10"',    dims: [10, 10],   tiers: { 1: 10, 5: 48, 10: 90 } },
  { id: 'large-11x14',    label: 'Large · 11" × 14"',    dims: [11, 14],   tiers: { 1: 13, 5: 60, 10: 115 } },
  { id: 'large-12x16',    label: 'Large · 12" × 16"',    dims: [12, 16],   tiers: { 1: 16, 5: 75, 10: 140 } },
  { id: 'xl-13x18',       label: 'Max · 13" × 18" (printer max)', dims: [13, 18], tiers: { 1: 20, 5: 95, 10: 180 } },
]

// Gang sheet: 13"-wide fixed, variable length. Flat prices only.
export const GANG_SHEETS = [
  { id: '13x12',  label: '13" × 12"  · 1 Foot',  dims: [13, 12],  price: 18 },
  { id: '13x24',  label: '13" × 24"  · 2 Feet',  dims: [13, 24],  price: 32 },
  { id: '13x36',  label: '13" × 36"  · 3 Feet',  dims: [13, 36],  price: 45 },
  { id: '13x48',  label: '13" × 48"  · 4 Feet',  dims: [13, 48],  price: 58 },
  { id: '13x60',  label: '13" × 60"  · 5 Feet',  dims: [13, 60],  price: 70 },
]

// Look up an individual-transfer size by id.
export function findTransferSize(id) {
  return TRANSFER_SIZES.find(s => s.id === id) || null
}
// Look up a gang-sheet size by id.
export function findGangSheet(id) {
  return GANG_SHEETS.find(s => s.id === id) || null
}

// Price a batch of individual transfers of a given size + quantity.
// Uses the tier's ceiling: for qty between tiers we interpolate on per-unit price.
// For qty > max tier, we use the max tier's per-unit price × qty.
export function priceTransfer(sizeId, qty) {
  const size = findTransferSize(sizeId)
  if (!size) return { error: 'Unknown transfer size' }
  const q = Math.max(1, Math.floor(Number(qty) || 0))
  const tiers = Object.entries(size.tiers)
    .map(([k, v]) => [Number(k), Number(v)])
    .sort((a, b) => a[0] - b[0])
  // Exact tier match?
  const exact = tiers.find(([k]) => k === q)
  if (exact) return { total: +exact[1].toFixed(2), unit: +(exact[1] / q).toFixed(3), tier: exact[0] }
  // Below smallest tier — use tier[0] per-unit price
  if (q < tiers[0][0]) {
    const unit = tiers[0][1] / tiers[0][0]
    return { total: +(unit * q).toFixed(2), unit: +unit.toFixed(3), tier: tiers[0][0] }
  }
  // Above largest tier — use largest per-unit price
  const last = tiers[tiers.length - 1]
  if (q > last[0]) {
    const unit = last[1] / last[0]
    return { total: +(unit * q).toFixed(2), unit: +unit.toFixed(3), tier: last[0] }
  }
  // Interpolate between two tiers based on per-unit slope
  for (let i = 0; i < tiers.length - 1; i++) {
    const [k1, v1] = tiers[i], [k2, v2] = tiers[i + 1]
    if (q > k1 && q < k2) {
      const t = (q - k1) / (k2 - k1)
      const total = v1 + (v2 - v1) * t
      return { total: +total.toFixed(2), unit: +(total / q).toFixed(3), tier: k2 }
    }
  }
  return { total: 0, unit: 0, tier: null }
}

// Price a gang sheet — flat price by sheet id.
export function priceGangSheet(sheetId) {
  const sheet = findGangSheet(sheetId)
  if (!sheet) return { error: 'Unknown gang sheet size' }
  return { total: +sheet.price.toFixed(2), unit: sheet.price, sheetId, dims: sheet.dims }
}

// Config-aware variants — Item 12. Admin can override tiers/prices via the
// `transfer_pricing` collection (single doc, id='main'). If config is missing
// or malformed the callers fall back to the hardcoded TRANSFER_SIZES/GANG_SHEETS.
export function findTransferSizeInConfig(config, id) {
  const list = Array.isArray(config?.transfers) && config.transfers.length ? config.transfers : TRANSFER_SIZES
  return list.find(s => s.id === id) || null
}
export function findGangSheetInConfig(config, id) {
  const list = Array.isArray(config?.gangSheets) && config.gangSheets.length ? config.gangSheets : GANG_SHEETS
  return list.find(s => s.id === id) || null
}
export function priceTransferWithConfig(config, sizeId, qty) {
  const size = findTransferSizeInConfig(config, sizeId)
  if (!size) return { error: 'Unknown transfer size' }
  const q = Math.max(1, Math.floor(Number(qty) || 0))
  const tiers = Object.entries(size.tiers || {})
    .map(([k, v]) => [Number(k), Number(v)])
    .filter(([k, v]) => Number.isFinite(k) && Number.isFinite(v) && k > 0)
    .sort((a, b) => a[0] - b[0])
  if (tiers.length === 0) return { error: 'No tiers configured for this size' }
  const exact = tiers.find(([k]) => k === q)
  if (exact) return { total: +exact[1].toFixed(2), unit: +(exact[1] / q).toFixed(3), tier: exact[0] }
  if (q < tiers[0][0]) {
    const unit = tiers[0][1] / tiers[0][0]
    return { total: +(unit * q).toFixed(2), unit: +unit.toFixed(3), tier: tiers[0][0] }
  }
  const last = tiers[tiers.length - 1]
  if (q > last[0]) {
    const unit = last[1] / last[0]
    return { total: +(unit * q).toFixed(2), unit: +unit.toFixed(3), tier: last[0] }
  }
  for (let i = 0; i < tiers.length - 1; i++) {
    const [k1, v1] = tiers[i], [k2, v2] = tiers[i + 1]
    if (q > k1 && q < k2) {
      const t = (q - k1) / (k2 - k1)
      const total = v1 + (v2 - v1) * t
      return { total: +total.toFixed(2), unit: +(total / q).toFixed(3), tier: k2 }
    }
  }
  return { total: 0, unit: 0, tier: null }
}
export function priceGangSheetWithConfig(config, sheetId) {
  const sheet = findGangSheetInConfig(config, sheetId)
  if (!sheet) return { error: 'Unknown gang sheet size' }
  return { total: +Number(sheet.price).toFixed(2), unit: Number(sheet.price), sheetId, dims: sheet.dims }
}
