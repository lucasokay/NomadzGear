// Shared pricing logic (used by client for instant UI + server for authoritative quotes)
export const PRODUCTS = {
  tshirt: {
    id: 'tshirt',
    name: 'Custom T-Shirt',
    tagline: 'Premium ring-spun cotton',
    basePrice: 18,
    colors: [
      { id: 'black', name: 'Black', hex: '#111114' },
      { id: 'white', name: 'White', hex: '#f5f5f5' },
      { id: 'charcoal', name: 'Charcoal', hex: '#2c2c30' },
      { id: 'sand', name: 'Sand', hex: '#d9c9a8' },
      { id: 'orange', name: 'Blaze Orange', hex: '#ff6b1a' },
    ],
    sizes: ['S', 'M', 'L', 'XL', '2XL'],
    printLocations: ['Front', 'Back', 'Left Chest', 'Right Chest', 'Sleeve'],
  },
  tote: {
    id: 'tote',
    name: 'Canvas Tote Bag',
    tagline: '12oz heavyweight canvas',
    basePrice: 16,
    colors: [
      { id: 'natural', name: 'Natural', hex: '#e8dcc0' },
      { id: 'black', name: 'Black', hex: '#141416' },
      { id: 'olive', name: 'Olive', hex: '#4a5231' },
    ],
    sizes: ['Standard', 'Large'],
    printLocations: ['Front', 'Back'],
  },
  wallet: {
    id: 'wallet',
    name: 'Canvas Wallet',
    tagline: 'Durable waxed canvas',
    basePrice: 22,
    colors: [
      { id: 'natural', name: 'Natural', hex: '#c9b590' },
      { id: 'black', name: 'Black', hex: '#18181a' },
      { id: 'brown', name: 'Waxed Brown', hex: '#6b4a2b' },
    ],
    sizes: ['Bifold', 'Cardholder'],
    printLocations: ['Front'],
  },
};

export const PRINT_SIZES = [
  { id: 'small', label: 'Small (up to 4\" × 4\")', mult: 1.0 },
  { id: 'medium', label: 'Medium (up to 8\" × 8\")', mult: 1.15 },
  { id: 'large', label: 'Large (up to 12\" × 14\")', mult: 1.35 },
];

export function calcQuote({ productId, quantity = 1, printSizeId = 'medium', locations = 1, rush = false, pickup = true }) {
  const p = PRODUCTS[productId];
  if (!p) return { error: 'Invalid product' };
  const qty = Math.max(1, parseInt(quantity) || 1);
  const ps = PRINT_SIZES.find(x => x.id === printSizeId) || PRINT_SIZES[1];
  const locs = Math.max(1, parseInt(locations) || 1);

  let unit = p.basePrice * ps.mult;
  // Extra print locations: +$4 each beyond the first
  unit += Math.max(0, locs - 1) * 4;

  // Quantity discount tiers
  let discountPct = 0;
  if (qty >= 50) discountPct = 0.20;
  else if (qty >= 25) discountPct = 0.15;
  else if (qty >= 10) discountPct = 0.10;
  else if (qty >= 5) discountPct = 0.05;
  const discountedUnit = unit * (1 - discountPct);

  // Rush fee 30%
  const rushMult = rush ? 1.30 : 1.0;
  const finalUnit = discountedUnit * rushMult;

  const subtotal = finalUnit * qty;
  const shipping = pickup ? 0 : (qty <= 3 ? 6.5 : qty <= 10 ? 9.5 : 14.5);
  const total = subtotal + shipping;

  return {
    productId,
    productName: p.name,
    quantity: qty,
    unitPrice: Number(finalUnit.toFixed(2)),
    basePrice: p.basePrice,
    printSize: ps.label,
    locations: locs,
    rush,
    pickup,
    discountPct,
    subtotal: Number(subtotal.toFixed(2)),
    shipping: Number(shipping.toFixed(2)),
    total: Number(total.toFixed(2)),
    turnaround: rush ? '2–3 business days' : '5–7 business days',
  };
}
