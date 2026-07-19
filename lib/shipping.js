// Nomadz Gear · simple ZIP-zone shipping rate calculator.
// Origin: 4017 Fawn Cir, St. Louis, Missouri 63125.
// No external API — uses the customer's chosen state to pick a zone tier.
// Rates are per-order (not per-item) with a small per-item bump for bulk shipments.

export const SHIPPING_ORIGIN = {
  street: '4017 Fawn Cir',
  city: 'St. Louis',
  state: 'MO',
  zip: '63125',
}

// US states + territories (used as the state <select> option list).
export const US_STATES = [
  ['AL','Alabama'],['AK','Alaska'],['AZ','Arizona'],['AR','Arkansas'],['CA','California'],
  ['CO','Colorado'],['CT','Connecticut'],['DE','Delaware'],['DC','District of Columbia'],
  ['FL','Florida'],['GA','Georgia'],['HI','Hawaii'],['ID','Idaho'],['IL','Illinois'],
  ['IN','Indiana'],['IA','Iowa'],['KS','Kansas'],['KY','Kentucky'],['LA','Louisiana'],
  ['ME','Maine'],['MD','Maryland'],['MA','Massachusetts'],['MI','Michigan'],['MN','Minnesota'],
  ['MS','Mississippi'],['MO','Missouri'],['MT','Montana'],['NE','Nebraska'],['NV','Nevada'],
  ['NH','New Hampshire'],['NJ','New Jersey'],['NM','New Mexico'],['NY','New York'],
  ['NC','North Carolina'],['ND','North Dakota'],['OH','Ohio'],['OK','Oklahoma'],
  ['OR','Oregon'],['PA','Pennsylvania'],['RI','Rhode Island'],['SC','South Carolina'],
  ['SD','South Dakota'],['TN','Tennessee'],['TX','Texas'],['UT','Utah'],['VT','Vermont'],
  ['VA','Virginia'],['WA','Washington'],['WV','West Virginia'],['WI','Wisconsin'],
  ['WY','Wyoming'],['PR','Puerto Rico'],['VI','US Virgin Islands'],['GU','Guam'],
]

// Neighbouring states with a shorter driving distance from St. Louis.
const REGIONAL = new Set(['IL','IA','KS','AR','KY','TN','OK','NE','IN','MS'])
// Remote (offshore or extreme distance) — flat higher shipping.
const REMOTE = new Set(['AK','HI','PR','VI','GU'])

// Returns 'local' | 'regional' | 'domestic' | 'remote' for a given US 2-letter state.
export function zoneForState(state) {
  const s = String(state || '').toUpperCase().trim()
  if (!s) return null
  if (s === 'MO') return 'local'
  if (REMOTE.has(s)) return 'remote'
  if (REGIONAL.has(s)) return 'regional'
  return 'domestic'
}

// Base per-order flat rate + a small per-item bump.
const ZONE_BASE = {
  local:    6,   // MO
  regional: 9,   // neighbouring states
  domestic: 12,  // rest of continental US
  remote:   18,  // AK/HI/US territories
}
const EXTRA_ITEM_FEE = 1.5 // per additional item beyond the first

// Returns a shipping cost in USD (number). itemCount is total pieces being shipped.
export function calcShippingCost(state, itemCount = 1) {
  const zone = zoneForState(state)
  if (!zone) return null // no state selected yet → cannot quote
  const base = ZONE_BASE[zone]
  const extra = Math.max(0, (itemCount || 1) - 1) * EXTRA_ITEM_FEE
  return +(base + extra).toFixed(2)
}

// Nice label for admin display.
export function zoneLabel(state) {
  const z = zoneForState(state)
  if (!z) return null
  return { local: 'Local (MO)', regional: 'Regional (neighbouring state)', domestic: 'Domestic US', remote: 'Remote (AK/HI/territory)' }[z]
}
