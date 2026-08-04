'use client'
import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { CreditCard, ShoppingBag, Trash2, ArrowRight, ShieldCheck, Loader2, Check, Copy, Truck, MapPin, DollarSign, LogIn, User, Tag, X as XIcon, Home, Users } from 'lucide-react'
import NzNav from '@/components/nz/nav'
import ProductMockup from '@/components/nz/product-mockup'
import { useCart } from '@/lib/cart'
import { useCustomer } from '@/lib/customer'
import { US_STATES, calcShippingCost, SHIPPING_ORIGIN, zoneLabel } from '@/lib/shipping'

const METHODS = [
  { id: 'stripe',  label: 'Card / Apple Pay / Google Pay', icon: CreditCard },
  { id: 'venmo',   label: 'Venmo',   icon: DollarSign },
  { id: 'cashapp', label: 'Cash App', icon: DollarSign },
  { id: 'zelle',   label: 'Zelle',   icon: DollarSign },
  { id: 'custom',  label: 'Custom Checkout', icon: ShieldCheck },
]

function MiniPreview({ item }) {
  // For pre-designed Shop products, display the ACTUAL selected variant image
  // (or gallery / featured / mainImageUrl) — not a blank tshirt mockup. This is
  // what the customer already saw on the product page and expects to see here.
  if (item.type === 'shop') {
    const src = item.image || item.mainImageUrl || null
    return (
      <div className="w-24 h-24 rounded-xl bg-white/[0.04] border border-white/10 overflow-hidden flex-shrink-0 flex items-center justify-center">
        {src ? (
          <img src={src} alt={item.productName || 'Product'} className="w-full h-full object-cover"/>
        ) : (
          <div className="text-[10px] text-white/40 px-2 text-center">No image</div>
        )}
      </div>
    )
  }
  // Custom Design Studio items: SVG mockup with the customer's layers.
  const pa = { x: 165, y: 180, w: 170, h: 240 } // tshirt default (mini)
  return (
    <div className="w-24 h-24 rounded-xl bg-black/30 border border-white/10 overflow-hidden flex-shrink-0">
      <ProductMockup productId={item.productId} color={item.colorHex} showPrintArea={false}>
        {item.layers?.map(l => {
          const maxDim = Math.min(200, 240) * l.scale
          const aspect = l.width / l.height
          const w = aspect >= 1 ? maxDim : maxDim * aspect
          const h = aspect >= 1 ? maxDim / aspect : maxDim
          const cx = 165 + 170 * l.x, cy = 180 + 240 * l.y
          return (<image key={l.id} href={l.dataUrl} x={cx-w/2} y={cy-h/2} width={w} height={h} transform={`rotate(${l.rotation} ${cx} ${cy})`} preserveAspectRatio="xMidYMid meet"/>)
        })}
      </ProductMockup>
    </div>
  )
}

export default function CheckoutPage() {
  const { items, remove, update, updateAll, clear, subtotal, shipping: cartShipping, total } = useCart()
  const { customer } = useCustomer()
  const [contact, setContact] = useState({ name: '', email: '', phone: '' })
  // Delivery: for items where pickup === false, customer must fill a shipping address.
  // For items where pickup === true, they choose porch vs meet-up.
  const [shippingAddress, setShippingAddress] = useState({ line1: '', line2: '', city: '', state: '', zip: '' })
  const [pickupMethod, setPickupMethod] = useState('porch')       // 'porch' | 'meetup'
  const [pickupNote, setPickupNote] = useState('')                // meet-up location or porch instructions
  const [method, setMethod] = useState('stripe')
  const [manualCode, setManualCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [confirm, setConfirm] = useState(null) // manual payment confirmation
  const [error, setError] = useState(null)

  // Derived: any item requires shipping? any item requires pickup?
  const needsShipping = useMemo(() => items.some(it => !it.pickup), [items])
  const needsPickup   = useMemo(() => items.some(it =>  it.pickup), [items])
  const shipItemCount = useMemo(() => items.filter(it => !it.pickup).reduce((s, it) => s + (Number(it.quantity) || 1), 0), [items])

  // ----- Phase 5A: EasyPost live rates (opt-in when configured OR mock allowed) -----
  const [epStatus, setEpStatus] = useState(null) // { configured, mode, mockAllowed, senderConfigured }
  const [epRates, setEpRates] = useState([])
  const [epRateSel, setEpRateSel] = useState(null)  // { quoteId, carrier, service, amount, deliveryDays, isMock }
  const [epMock, setEpMock] = useState(false)
  const [epLoading, setEpLoading] = useState(false)
  const [epError, setEpError] = useState(null)
  useEffect(() => { fetch('/api/shipping/status', { cache: 'no-store' }).then(r => r.json()).then(setEpStatus).catch(() => {}) }, [])
  const canUseEP = !!(epStatus && (epStatus.configured || epStatus.mockAllowed) && epStatus.senderConfigured)
  const epAddressComplete = shippingAddress.line1 && shippingAddress.city && shippingAddress.state && shippingAddress.zip && contact.name
  // Debounced rate fetch when address is complete
  useEffect(() => {
    if (!needsShipping || !canUseEP || !epAddressComplete) { setEpRates([]); setEpRateSel(null); return }
    const t = setTimeout(async () => {
      setEpLoading(true); setEpError(null)
      try {
        const r = await fetch('/api/shipping/rates', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items,
            address: {
              name: contact.name, street1: shippingAddress.line1, street2: shippingAddress.line2,
              city: shippingAddress.city, state: shippingAddress.state, zip: shippingAddress.zip,
              country: 'US', phone: contact.phone, email: contact.email,
            },
          })
        })
        const j = await r.json()
        if (!r.ok) throw new Error(j.error || 'Rate fetch failed')
        setEpRates(j.rates || []); setEpMock(!!j.mock)
        // Auto-select cheapest
        if ((j.rates || []).length && !epRateSel) {
          const cheapest = [...j.rates].sort((a, b) => a.amount - b.amount)[0]
          setEpRateSel(cheapest)
        }
      } catch (e) { setEpError(e.message); setEpRates([]); setEpRateSel(null) }
      setEpLoading(false)
    }, 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, shippingAddress, contact.name, contact.phone, contact.email, needsShipping, canUseEP, epAddressComplete])

  // Shipping cost: prefer selected EP rate; fall back to zone estimate
  const dynamicShipping = useMemo(() => {
    if (!needsShipping) return 0
    if (canUseEP && epRateSel) return Number(epRateSel.amount) || 0
    const c = calcShippingCost(shippingAddress.state, shipItemCount)
    return c == null ? cartShipping : c
  }, [shippingAddress.state, shipItemCount, needsShipping, cartShipping, canUseEP, epRateSel])
  const shipping = needsShipping ? dynamicShipping : 0

  // Prefill contact from signed-in customer
  useEffect(() => {
    if (customer) {
      setContact(prev => ({
        name: prev.name || customer.name || '',
        email: prev.email || customer.email || '',
        phone: prev.phone || customer.phone || '',
      }))
    }
  }, [customer])

  // Promo code
  const [promoCode, setPromoCode] = useState('')
  const [applied, setApplied] = useState(null) // { code, discountPct, discount, description }
  const [promoError, setPromoError] = useState(null)
  const [promoBusy, setPromoBusy] = useState(false)

  const applyPromo = async () => {
    setPromoError(null)
    if (!promoCode.trim()) return
    setPromoBusy(true)
    try {
      const r = await fetch('/api/coupons/validate', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ code: promoCode.trim().toUpperCase(), subtotal })
      })
      const j = await r.json()
      if (j.valid) { setApplied(j); setPromoError(null) }
      else { setApplied(null); setPromoError(j.error || 'Invalid code') }
    } catch { setPromoError('Network error') }
    setPromoBusy(false)
  }
  const clearPromo = () => { setApplied(null); setPromoCode(''); setPromoError(null) }

  // Re-validate promo when subtotal changes
  useEffect(() => {
    if (applied && subtotal > 0) {
      const discount = +(subtotal * applied.discountPct).toFixed(2)
      setApplied(prev => prev ? { ...prev, discount } : null)
    }
  }, [subtotal]) // eslint-disable-line

  const discount = applied?.discount || 0
  const grandTotal = Math.max(0, +(subtotal - discount + shipping).toFixed(2))

  // Phase 8 · Stripe Tax preview.  Debounced call to /api/tax/preview whenever
  // any tax-relevant field changes (address, cart, discount, shipping, pickup).
  const [taxPreview, setTaxPreview] = useState(null) // { ready, subtotal, shipping, tax, total, ... } or null
  const [taxLoading, setTaxLoading] = useState(false)
  const [taxError, setTaxError] = useState('')
  // Item · IP-based geolocation. Pre-fill the customer's state so pickup
  // orders (and pre-shipping-address shipped orders) can preview sales tax
  // without the customer having to type an address manually.
  const [geoState, setGeoState] = useState('')  // e.g. 'MO'
  const [geoCity, setGeoCity] = useState('')
  const [geoPostal, setGeoPostal] = useState('')
  const [manualState, setManualState] = useState('')  // when IP detection fails
  useEffect(() => {
    let cancelled = false
    fetch('/api/geo/state', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(j => {
        if (cancelled || !j) return
        if (j.ok && j.state) {
          setGeoState(j.state)
          if (j.city) setGeoCity(j.city)
          if (j.postal) setGeoPostal(j.postal)
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])
  // The active tax state = shipping.state (if entered) OR ip-detected OR manually picked.
  const effectiveTaxState = shippingAddress.state || geoState || manualState || ''
  const effectiveTaxZip = shippingAddress.zip || geoPostal || ''
  const effectiveTaxCity = shippingAddress.city || geoCity || ''
  const addressReadyForTax = needsShipping
    ? !!(shippingAddress.line1 && shippingAddress.city && shippingAddress.state && shippingAddress.zip)
    : !!(effectiveTaxState && effectiveTaxZip)  // pickup: need at least state + zip
  useEffect(() => {
    if (items.length === 0) { setTaxPreview(null); setTaxError(''); return }
    if (!addressReadyForTax) { setTaxPreview(null); setTaxError(''); return }
    const controller = new AbortController()
    const handle = setTimeout(async () => {
      setTaxLoading(true); setTaxError('')
      try {
        // For pickup we still preview tax — using the detected/manual state as
        // the customer's billing jurisdiction (same signal Stripe would use at
        // payment). Alternative payment methods (Venmo/Zelle/Cash App) rely on
        // this preview so the customer sees the tax-inclusive total up-front.
        const previewAddress = needsShipping ? {
          name: contact.name, street1: shippingAddress.line1, street2: shippingAddress.line2,
          line1: shippingAddress.line1, line2: shippingAddress.line2,
          city: shippingAddress.city, state: shippingAddress.state, zip: shippingAddress.zip, country: 'US',
        } : {
          name: contact.name || 'Customer',
          street1: 'Local Pickup', line1: 'Local Pickup',
          city: effectiveTaxCity || 'St. Louis',
          state: effectiveTaxState,
          zip: effectiveTaxZip,
          country: 'US',
        }
        const r = await fetch('/api/tax/preview', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items,
            address: previewAddress,
            couponCode: applied?.code || null,
            shippingQuoteId: (canUseEP && epRateSel) ? epRateSel.quoteId : null,
            pickup: !needsShipping && needsPickup,
          }),
          signal: controller.signal,
        })
        const j = await r.json()
        if (r.ok && j.ok) { setTaxPreview(j); setTaxError('') }
        else { setTaxPreview(null); setTaxError(j.reason || j.error || 'Tax preview unavailable') }
      } catch (e) {
        if (e.name !== 'AbortError') { setTaxPreview(null); setTaxError('') }
      } finally { setTaxLoading(false) }
    }, 500)
    return () => { clearTimeout(handle); controller.abort() }
  }, [items, shippingAddress.line1, shippingAddress.line2, shippingAddress.city, shippingAddress.state, shippingAddress.zip, effectiveTaxState, effectiveTaxZip, effectiveTaxCity, needsShipping, needsPickup, addressReadyForTax, applied?.code, epRateSel?.quoteId, canUseEP, contact.name])

  const taxAmount = taxPreview?.tax || 0
  const displayTotal = taxPreview?.ready ? taxPreview.total : grandTotal

  // Custom Checkout PIN gate
  const [customUnlocked, setCustomUnlocked] = useState(false)
  const [customPin, setCustomPin] = useState('')
  const [customTotal, setCustomTotal] = useState('')
  const [customNotes, setCustomNotes] = useState('')

  const canPay = items.length > 0 && contact.name && contact.email
    && (!needsShipping || (shippingAddress.line1 && shippingAddress.city && shippingAddress.state && shippingAddress.zip))
    && (!needsPickup || pickupMethod)

  // Full payload sent to any checkout endpoint (stripe/manual/custom).
  const checkoutPayload = () => ({
    items, contact,
    delivery: {
      needsShipping,
      needsPickup,
      // Send both the canonical shape (street1/street2) AND the legacy shape (line1/line2)
      // so the server-side fingerprint check matches the one recorded when rates were quoted.
      shippingAddress: needsShipping ? {
        name: contact.name,
        street1: shippingAddress.line1,
        street2: shippingAddress.line2,
        line1: shippingAddress.line1,
        line2: shippingAddress.line2,
        city: shippingAddress.city,
        state: shippingAddress.state,
        zip: shippingAddress.zip,
        country: 'US',
        phone: contact.phone,
        email: contact.email,
      } : null,
      shippingCost: needsShipping ? shipping : 0,
      // Phase 7: server-side Shippo quote binding
      shippingQuoteId: (canUseEP && epRateSel) ? epRateSel.quoteId : null,
      pickup: !needsShipping && needsPickup,     // used by /checkout/stripe as delivery.pickup
      pickupMethod: needsPickup ? pickupMethod : null,
      pickupNote: needsPickup ? pickupNote : null,
    },
    couponCode: applied?.code || null,
    // Include tax preview + effective location so manual (Venmo/Zelle/Cash App)
    // and custom checkouts can persist the same tax-inclusive total the customer
    // was shown. Stripe checkout re-computes its own tax; the preview is only
    // used to inform the customer up-front.
    taxPreview: taxPreview?.ready ? {
      subtotal: taxPreview.subtotal,
      shipping: taxPreview.shipping,
      tax: taxPreview.tax,
      total: taxPreview.total,
      location: taxPreview.location || null,
      jurisdictionBreakdown: taxPreview.jurisdictionBreakdown || null,
    } : null,
    taxLocation: {
      state: effectiveTaxState || null,
      city: effectiveTaxCity || null,
      postal: effectiveTaxZip || null,
      source: shippingAddress.state ? 'address' : (geoState ? 'ip' : (manualState ? 'manual' : null)),
    },
  })

  const stripeCheckout = async () => {
    setError(null); setLoading(true)
    try {
      const res = await fetch('/api/checkout/stripe', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify(checkoutPayload())
      })
      const j = await res.json()
      if (j.url) { window.location.href = j.url; return }
      setError(j.error || 'Payment could not be initiated. Please try Venmo / Zelle / Cash App as an alternative.')
    } catch (e) { setError('Network error, please try again.') }
    setLoading(false)
  }

  const manualSubmit = async () => {
    if (!manualCode.trim()) { setError('Please enter your confirmation number.'); return }
    setError(null); setLoading(true)
    try {
      const res = await fetch('/api/checkout/manual', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ ...checkoutPayload(), method, confirmationCode: manualCode })
      })
      const j = await res.json()
      if (j.orderCode) { setConfirm(j); clear() }
      else setError(j.error || 'Could not save your order.')
    } catch (e) { setError('Network error, please try again.') }
    setLoading(false)
  }

  const unlockCustom = () => {
    if (customPin === '3401') { setCustomUnlocked(true); setError(null) }
    else setError('Wrong PIN.')
  }
  const customSubmit = async () => {
    if (!customTotal || Number(customTotal) <= 0) { setError('Enter a valid custom amount.'); return }
    setError(null); setLoading(true)
    try {
      const res = await fetch('/api/checkout/custom', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ items, contact, customTotal: Number(customTotal), pin: '3401', notes: customNotes })
      })
      const j = await res.json()
      if (j.orderCode) { setConfirm({ ...j, custom: true }); clear() }
      else setError(j.error || 'Could not submit.')
    } catch { setError('Network error') }
    setLoading(false)
  }

  const payTo = {
    venmo: '@ashleyvvhite',
    cashapp: '$techsnooty',
    zelle: '714-914-1272',
  }

  return (
    <div className="min-h-screen nz-ambient">
      <NzNav />
      <div className="pt-28 pb-16 max-w-6xl mx-auto px-5">
        <div className="mb-8">
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Checkout</div>
          <h1 className="mt-2 nz-display text-4xl md:text-6xl leading-[0.9] text-white">ALMOST YOURS<span className="text-[#A52443]">.</span></h1>
        </div>

        {items.length === 0 && !confirm && (
          <div className="nz-card p-10 text-center">
            <ShoppingBag className="w-10 h-10 mx-auto text-white/40"/>
            <div className="mt-3 text-lg font-medium">Your cart is empty.</div>
            <div className="text-white/60 text-sm mt-1">Head to the studio to customize your first piece.</div>
            <Link href="/studio" className="nz-orange-btn inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm mt-5">Open Designer Studio <ArrowRight className="w-4 h-4"/></Link>
          </div>
        )}

        {items.length > 0 && (
          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-4">
              {!customer && (
                <div className="nz-card p-4 flex flex-wrap items-center justify-between gap-3 border-[#A52443]/30">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{background:'linear-gradient(135deg,#7A1028,#A52443)'}}><User className="w-4 h-4 text-black"/></div>
                    <div>
                      <div className="text-sm font-medium">Sign in for faster checkout & Custom Offers.</div>
                      <div className="text-xs text-white/60">Save this cart, track orders, and pay approved custom offers.</div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Link href={`/login?next=${encodeURIComponent('/checkout')}`} className="nz-orange-btn px-4 py-2 rounded-full text-xs inline-flex items-center gap-1"><LogIn className="w-3.5 h-3.5"/>Sign in</Link>
                    <Link href={`/register?next=${encodeURIComponent('/checkout')}`} className="nz-ghost-btn px-4 py-2 rounded-full text-xs">Create account</Link>
                  </div>
                </div>
              )}
              {customer && (
                <div className="nz-card p-3 flex items-center gap-3 border-teal-500/30 bg-teal-500/[0.03]">
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-teal-500/15"><Check className="w-4 h-4 text-teal-300"/></div>
                  <div className="text-sm">Signed in as <span className="font-medium">{customer.email}</span></div>
                </div>
              )}
              <div className="nz-card p-5">
                <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
                  <div className="text-xs uppercase tracking-widest text-white/50">Your Items ({items.length})</div>
                  <label className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] cursor-pointer transition ${items.length > 0 && items.every(i => i.pickup) ? 'border-[#A52443]/60 bg-[#7A1028]/15 text-white' : 'border-white/15 bg-white/[0.02] text-white/70 hover:border-white/25'}`}>
                    <input
                      type="checkbox"
                      className="accent-[#7A1028]"
                      disabled={items.length === 0}
                      checked={items.length > 0 && items.every(i => !!i.pickup)}
                      onChange={e => updateAll({ pickup: e.target.checked })}
                    />
                    <span>Local pickup for all items (St. Louis, MO)</span>
                  </label>
                </div>
                <div className="space-y-3">
                  {items.map(it => (
                    <div key={it.id} className="flex gap-4 p-3 rounded-xl bg-white/[0.03] border border-white/5">
                      <MiniPreview item={it}/>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-medium truncate">{it.productName}</div>
                            {it.type === 'shop' ? (
                              <>
                                <div className="text-xs text-white/60 mt-0.5">
                                  {[it.colorName, it.size, `Qty ${it.quantity}`].filter(Boolean).join(' · ')}
                                </div>
                                <div className="text-xs text-white/50 mt-0.5 inline-flex items-center gap-2">
                                  <span>{it.pickup ? 'Local pickup' : 'Ship'} · {it.sku ? `SKU ${it.sku}` : 'Pre-designed'}</span>
                                  <button onClick={() => update(it.id, { pickup: !it.pickup })} className="text-[10px] px-1.5 py-0.5 rounded border border-white/15 text-white/70 hover:border-[#A52443] hover:text-white transition">{it.pickup ? 'Ship instead' : 'Pick up'}</button>
                                </div>
                              </>
                            ) : (
                            <>
                            <div className="text-xs text-white/60 mt-0.5">{it.colorName} · {it.size} · {it.location} · Qty {it.quantity}</div>
                            <div className="text-xs text-white/50 mt-0.5 inline-flex items-center gap-2 flex-wrap">
                              <span>
                                {it.rush ? 'Rush' : 'Standard'} · {it.pickup ? 'Local pickup' : 'Ship'}
                                {(() => {
                                  const fc = (it.frontLayers || it.layers || []).length
                                  const bc = (it.backLayers || []).length
                                  const total = fc + bc
                                  const hasUpload = !!it.uploadedMockup
                                  const parts = []
                                  if (total > 0) parts.push(`${total} design${total !== 1 ? 's' : ''}${bc > 0 ? ` (${fc} front · ${bc} back)` : ''}`)
                                  if (hasUpload) parts.push('📎 Customer mockup')
                                  return parts.length ? <span className="ml-1">· {parts.join(' · ')}</span> : null
                                })()}
                              </span>
                              <button onClick={() => update(it.id, { pickup: !it.pickup })} className="text-[10px] px-1.5 py-0.5 rounded border border-white/15 text-white/70 hover:border-[#A52443] hover:text-white transition">{it.pickup ? 'Ship instead' : 'Pick up'}</button>
                            </div>
                            </>
                            )}
                            {it.uploadedMockup && (
                              <div className="mt-2 text-[11px] text-white/70">
                                <a href={it.uploadedMockup.url} target="_blank" rel="noopener noreferrer" className="underline text-[#A52443]">{it.uploadedMockup.filename}</a>
                                {it.uploadedMockup.notes && <div className="text-white/50 mt-0.5 italic">&ldquo;{it.uploadedMockup.notes}&rdquo;</div>}
                              </div>
                            )}
                          </div>
                          <div className="text-right">
                            <div className="font-semibold nz-orange-text">${it.quote?.total?.toFixed(2)}</div>
                            <button onClick={()=>remove(it.id)} className="text-white/40 hover:text-red-400 mt-1" aria-label="remove"><Trash2 className="w-4 h-4"/></button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Contact */}
              <div className="nz-card p-5">
                <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Contact info</div>
                <div className="grid sm:grid-cols-3 gap-3">
                  <input placeholder="Full name" value={contact.name} onChange={e=>setContact({...contact, name:e.target.value})} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
                  <input placeholder="Email" type="email" value={contact.email} onChange={e=>setContact({...contact, email:e.target.value})} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
                  <input placeholder="Phone (optional)" value={contact.phone} onChange={e=>setContact({...contact, phone:e.target.value})} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
                </div>
              </div>

              {/* Shipping address — REQUIRED for any item that is NOT local pickup */}
              {needsShipping && (
                <div className="nz-card p-5">
                  <div className="flex items-center justify-between mb-3">
                    <div className="text-xs uppercase tracking-widest text-white/50 inline-flex items-center gap-1.5"><Truck className="w-3.5 h-3.5 text-[#A52443]"/>Shipping address</div>
                    <div className="text-[10px] text-white/40">ships from {SHIPPING_ORIGIN.city}, {SHIPPING_ORIGIN.state} {SHIPPING_ORIGIN.zip}</div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input required placeholder="Address line 1 *" value={shippingAddress.line1} onChange={e=>setShippingAddress(s=>({...s, line1:e.target.value}))} className="sm:col-span-2 bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
                    <input placeholder="Address line 2 (apt / suite)" value={shippingAddress.line2} onChange={e=>setShippingAddress(s=>({...s, line2:e.target.value}))} className="sm:col-span-2 bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
                    <input required placeholder="City *" value={shippingAddress.city} onChange={e=>setShippingAddress(s=>({...s, city:e.target.value}))} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
                    <div className="grid grid-cols-2 gap-3">
                      <select required value={shippingAddress.state} onChange={e=>setShippingAddress(s=>({...s, state:e.target.value}))} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]">
                        <option value="" className="bg-neutral-900">State *</option>
                        {US_STATES.map(([code, name]) => <option key={code} value={code} className="bg-neutral-900">{code} — {name}</option>)}
                      </select>
                      <input required placeholder="ZIP *" value={shippingAddress.zip} onChange={e=>setShippingAddress(s=>({...s, zip:e.target.value.replace(/[^0-9-]/g,'')}))} maxLength={10} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
                    </div>
                  </div>
                  {shippingAddress.state && (!canUseEP || !epRateSel) && (
                    <div className="mt-2 text-[11px] text-white/50 leading-relaxed">
                      Zone: <span className="text-white font-medium">{zoneLabel(shippingAddress.state)}</span> · calculated shipping <span className="text-[#A52443] font-semibold">${shipping.toFixed(2)}</span></div>
                  )}
                  {/* Phase 7 · Shippo live rates */}
                  {needsShipping && epStatus && (
                    <div className="mt-3">
                      {!epStatus.configured && (
                        <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-[11px] text-red-300">Live shipping is not configured. Please contact support.</div>
                      )}
                      {epStatus.configured && !epStatus.senderConfigured && (
                        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-[11px] text-amber-300">Sender address is required. Please complete Shipping Settings before requesting rates.</div>
                      )}
                      {canUseEP && !epAddressComplete && (
                        <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-[11px] text-white/60">Enter your full shipping address to see live rates.</div>
                      )}
                      {canUseEP && epAddressComplete && epLoading && (
                        <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-[11px] text-white/60">Fetching live rates…</div>
                      )}
                      {canUseEP && epAddressComplete && epError && (
                        <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-[11px] text-red-300">{epError}</div>
                      )}
                      {canUseEP && epAddressComplete && !epLoading && !epError && epRates.length > 0 && (
                        <div className="mt-2">
                          <div className="text-[11px] uppercase tracking-widest text-white/60 mb-2 flex items-center gap-2">
                            Shipping method
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">LIVE · {(epStatus?.mode || '').toUpperCase()}</span>
                          </div>
                          <div className="space-y-1.5">
                            {epRates.map(r => (
                              <label key={r.quoteId} className={`flex items-center gap-3 rounded-lg border p-3 cursor-pointer transition ${epRateSel?.quoteId === r.quoteId ? 'border-[#A52443] bg-[#7A1028]/15' : 'border-white/10 bg-white/5 hover:bg-white/10'}`}>
                                <input type="radio" name="ep-rate" checked={epRateSel?.quoteId === r.quoteId} onChange={() => setEpRateSel(r)} className="accent-[#A52443]"/>
                                <div className="flex-1">
                                  <div className="text-sm font-medium">{r.carrier} {r.service}</div>
                                  {r.deliveryDays != null && <div className="text-[11px] text-white/50">{r.deliveryDays} business day{r.deliveryDays === 1 ? '' : 's'}</div>}
                                  {r.durationTerms && r.deliveryDays == null && <div className="text-[11px] text-white/50">{r.durationTerms}</div>}
                                </div>
                                <div className="text-sm font-semibold text-[#A52443]">${Number(r.amount).toFixed(2)}</div>
                              </label>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Local pickup sub-choice — Porch Pickup vs Meet Up */}
              {needsPickup && (
                <div className="nz-card p-5">
                  <div className="text-xs uppercase tracking-widest text-white/50 inline-flex items-center gap-1.5 mb-3"><MapPin className="w-3.5 h-3.5 text-[#A52443]"/>Local pickup preference</div>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {[
                      { id: 'porch',  label: 'Porch Pickup', icon: Home,  desc: `Pick up from ${SHIPPING_ORIGIN.street}, ${SHIPPING_ORIGIN.city}` },
                      { id: 'meetup', label: 'Meet Up',      icon: Users, desc: 'Agree on a mutually convenient spot' },
                    ].map(opt => (
                      <button key={opt.id} onClick={() => setPickupMethod(opt.id)} className={`text-left p-3 rounded-xl border transition ${pickupMethod === opt.id ? 'border-[#A52443] bg-[#7A1028]/15' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'}`}>
                        <div className="flex items-center gap-2">
                          <opt.icon className={`w-4 h-4 ${pickupMethod === opt.id ? 'text-[#A52443]' : 'text-white/60'}`}/>
                          <span className="text-sm font-semibold">{opt.label}</span>
                          {pickupMethod === opt.id && <Check className="w-3.5 h-3.5 text-[#A52443] ml-auto"/>}
                        </div>
                        <div className="text-[11px] text-white/50 mt-1 leading-relaxed">{opt.desc}</div>
                      </button>
                    ))}
                  </div>
                  <textarea value={pickupNote} onChange={e => setPickupNote(e.target.value)} rows={2} placeholder={pickupMethod === 'meetup' ? 'Where would you like to meet? (address / landmark / preferred time)' : 'Porch pickup instructions (optional): preferred time, gate code, etc.'} className="mt-3 w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
                </div>
              )}

              {/* Payment methods */}
              <div className="nz-card p-5">
                <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Payment method</div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {METHODS.map(m => (
                    <button key={m.id} onClick={()=>setMethod(m.id)} className={`nz-tab flex flex-col items-center gap-1 ${method===m.id ? 'active' : ''}`}>
                      <m.icon className="w-4 h-4"/>
                      <span className="text-[11px] leading-tight text-center">{m.label}</span>
                    </button>
                  ))}
                </div>

                <AnimatePresence mode="wait">
                {method === 'stripe' ? (
                  <motion.div key="stripe" initial={{opacity:0, y:8}} animate={{opacity:1, y:0}} className="mt-4 p-4 rounded-xl bg-white/[0.04] border border-white/10">
                    <div className="flex items-center gap-2 text-sm text-white/80"><ShieldCheck className="w-4 h-4 text-[#A52443]"/> Secure checkout via Stripe. Apple Pay & Google Pay appear automatically on supported devices.</div>
                    <button onClick={stripeCheckout} disabled={!canPay || loading} className="mt-4 nz-orange-btn w-full py-3 rounded-full inline-flex items-center justify-center gap-2">
                      {loading ? (<><Loader2 className="w-4 h-4 animate-spin"/>Redirecting to Stripe…</>) : (<><CreditCard className="w-4 h-4"/>Pay ${displayTotal.toFixed(2)} securely</>)}
                    </button>
                  </motion.div>
                ) : method === 'custom' ? (
                  <motion.div key="custom" initial={{opacity:0, y:8}} animate={{opacity:1, y:0}} className="mt-4 p-4 rounded-xl bg-white/[0.04] border border-[#A52443]/30 space-y-4">
                    <div className="flex items-start gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#A52443] mt-0.5 flex-shrink-0"/>
                      <div className="text-xs text-white/70 leading-relaxed">Custom Checkout is a <b>PIN-gated</b> flow for pre-negotiated custom totals. Once you submit, admin reviews & approves — you’ll be able to pay from your <Link href="/account" className="text-[#A52443] underline">account</Link>.</div>
                    </div>
                    {!customer && (
                      <div className="rounded-lg p-3 bg-yellow-500/10 border border-yellow-500/30 text-xs text-yellow-200">
                        <b>Sign in required</b> to track & pay approved custom offers.{' '}
                        <Link href={`/login?next=${encodeURIComponent('/checkout')}`} className="underline">Sign in</Link> or <Link href={`/register?next=${encodeURIComponent('/checkout')}`} className="underline">create account</Link>.
                      </div>
                    )}
                    {!customUnlocked ? (
                      <div className="space-y-2">
                        <div className="text-sm font-medium">Enter 4-digit PIN to unlock</div>
                        <div className="flex gap-2">
                          <input type="password" inputMode="numeric" maxLength={4} value={customPin} onChange={e=>setCustomPin(e.target.value.replace(/\D/g,''))} placeholder="PIN" className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443] text-center tracking-widest text-lg"/>
                          <button onClick={unlockCustom} className="nz-orange-btn px-5 py-2.5 rounded-full text-sm">Unlock</button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="text-xs uppercase tracking-widest text-[#A52443] inline-flex items-center gap-1"><Check className="w-3 h-3"/> Unlocked</div>
                        <div>
                          <label className="text-[11px] uppercase tracking-widest text-white/50">Custom total (USD)</label>
                          <div className="mt-1 relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-white/60">$</span>
                            <input type="number" step="0.01" min="0" value={customTotal} onChange={e=>setCustomTotal(e.target.value)} placeholder="e.g. 275.00" className="w-full pl-7 bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-lg outline-none focus:border-[#A52443]"/>
                          </div>
                        </div>
                        <div>
                          <label className="text-[11px] uppercase tracking-widest text-white/50">Notes (optional)</label>
                          <textarea value={customNotes} onChange={e=>setCustomNotes(e.target.value)} rows={2} placeholder="Special instructions, invoice reference…" className="mt-1 w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
                        </div>
                        <button onClick={customSubmit} disabled={!canPay || loading || !customTotal} className="nz-orange-btn w-full py-3 rounded-full inline-flex items-center justify-center gap-2">
                          {loading ? <><Loader2 className="w-4 h-4 animate-spin"/>Submitting…</> : <>Submit for admin approval</>}
                        </button>
                      </div>
                    )}
                  </motion.div>
                ) : (
                  <motion.div key={method} initial={{opacity:0, y:8}} animate={{opacity:1, y:0}} className="mt-4 p-4 rounded-xl bg-white/[0.04] border border-white/10 space-y-4">
                    <div className="space-y-1">
                      <div className="text-sm font-medium">Step 1 — Send <span className="nz-orange-text">${displayTotal.toFixed(2)}</span></div>
                      <div className="text-xs text-white/60">Transfer the exact total to the account below.</div>
                    </div>
                    <div className="rounded-xl bg-black/30 border border-white/10 p-4 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[10px] uppercase tracking-widest text-white/50">{METHODS.find(m=>m.id===method).label}</div>
                        <div className="text-xl font-semibold mt-1">{payTo[method]}</div>
                      </div>
                      <button onClick={()=>{ navigator.clipboard.writeText(payTo[method]); }} className="nz-ghost-btn px-3 py-2 rounded-full text-xs inline-flex items-center gap-1"><Copy className="w-3.5 h-3.5"/>Copy</button>
                    </div>
                    <div className="text-sm font-medium">Step 2 — Paste your confirmation number</div>
                    <input value={manualCode} onChange={e=>setManualCode(e.target.value)} placeholder={`e.g. ${method==='venmo'?'#3412-...':method==='cashapp'?'CA-8Y5...':'Zelle confirmation #'}`} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
                    <button onClick={manualSubmit} disabled={!canPay || loading || !manualCode.trim()} className="nz-orange-btn w-full py-3 rounded-full inline-flex items-center justify-center gap-2">
                      {loading ? (<><Loader2 className="w-4 h-4 animate-spin"/>Submitting…</>) : (<>Submit Order</>)}
                    </button>
                    <div className="text-[11px] text-white/45">We’ll verify your transfer within 1 business hour and then start production.</div>
                  </motion.div>
                )}
                </AnimatePresence>
                {error && <div className="mt-3 text-sm text-red-400">{error}</div>}
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="nz-card p-5 sticky top-24 relative overflow-hidden">
                <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full" style={{background:'radial-gradient(circle,#7A102855,transparent 70%)'}}/>
                <div className="relative">
                  <div className="text-xs uppercase tracking-widest text-white/50">Order summary</div>
                  <div className="mt-4 space-y-2 text-sm">
                    <div className="flex justify-between text-white/70"><span>Subtotal</span><span>${subtotal.toFixed(2)}</span></div>
                    {applied && (
                      <div className="flex justify-between text-teal-300"><span>{applied.code} · −{Math.round(applied.discountPct*100)}%</span><span>−${discount.toFixed(2)}</span></div>
                    )}
                    <div className="flex justify-between text-white/70"><span>Shipping</span><span>{shipping === 0 ? 'Free (pickup)' : `$${shipping.toFixed(2)}`}</span></div>
                    <div className="flex justify-between text-white/70">
                      <span className="inline-flex items-center gap-1.5">Sales Tax {taxLoading && <Loader2 className="w-3 h-3 animate-spin"/>}</span>
                      <span>
                        {taxLoading ? '…' : (
                          taxPreview?.ready ? (taxAmount > 0 ? `$${taxAmount.toFixed(2)}` : '$0.00') :
                          (addressReadyForTax ? (taxError || '—') :
                            (needsShipping ? 'Enter address' : 'Detecting…'))
                        )}
                      </span>
                    </div>
                    {/* When pickup + IP detection failed → let the customer pick their state manually so tax can still be previewed. */}
                    {!needsShipping && !geoState && !shippingAddress.state && (
                      <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-2.5 py-2 mt-1">
                        <div className="text-[10.5px] text-amber-200/90 mb-1.5">We couldn&apos;t detect your state automatically. Pick your state so we can show your sales tax:</div>
                        <div className="flex gap-1.5">
                          <select value={manualState} onChange={e=>setManualState(e.target.value)} className="flex-1 bg-black/50 border border-white/15 rounded px-2 py-1.5 text-xs outline-none focus:border-[#A52443]">
                            <option value="">Select your state…</option>
                            {['AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY'].map(s => <option key={s} value={s}>{s}</option>)}
                          </select>
                          <input value={effectiveTaxZip} onChange={e=>setGeoPostal(e.target.value.replace(/\D/g,'').slice(0,5))} placeholder="ZIP" className="w-20 bg-black/50 border border-white/15 rounded px-2 py-1.5 text-xs outline-none focus:border-[#A52443]"/>
                        </div>
                      </div>
                    )}
                    {taxPreview?.ready && taxPreview.location?.state && (
                      <div className="text-[10px] text-white/40 -mt-1">
                        Tax location: {taxPreview.location.city}, {taxPreview.location.state} {taxPreview.location.postal_code}
                        {taxPreview.jurisdictionBreakdown?.[0]?.rate != null && ` · ${taxPreview.jurisdictionBreakdown[0].rate}%`}
                        {' · calculated by Stripe Tax'}
                      </div>
                    )}
                    {/* Confirm that the total is identical across all payment methods. */}
                    {taxPreview?.ready && (
                      <div className="text-[10px] text-teal-300/70 -mt-0.5">Same total for Stripe, Venmo, Zelle &amp; Cash App</div>
                    )}
                    {taxPreview?.ready && taxAmount === 0 && taxPreview.taxabilityReason && (
                      <div className="text-[10px] text-white/40 -mt-1 italic">
                        {taxPreview.taxabilityReason === 'not_collecting' && 'No tax registered for this state — $0 tax.'}
                        {taxPreview.taxabilityReason === 'product_exempt' && 'Product tax-exempt in this jurisdiction.'}
                        {taxPreview.taxabilityReason === 'customer_exempt' && 'Customer is tax-exempt.'}
                        {taxPreview.taxabilityReason === 'excluded_territory' && 'Territory outside taxable region.'}
                        {taxPreview.taxabilityReason === 'zero_rated' && 'Zero-rated in this jurisdiction.'}
                      </div>
                    )}
                    <div className="h-px bg-white/10 my-2"/>
                    <div className="flex justify-between text-lg font-semibold"><span>Total</span><span className="nz-orange-text">${displayTotal.toFixed(2)}</span></div>
                  </div>

                  {/* Promo code */}
                  <div className="mt-5">
                    <div className="text-[11px] uppercase tracking-widest text-white/50 mb-2 inline-flex items-center gap-1"><Tag className="w-3 h-3"/>Promo code</div>
                    {!applied ? (
                      <div className="flex gap-2">
                        <input value={promoCode} onChange={e=>setPromoCode(e.target.value.toUpperCase())} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault(); applyPromo()}}} placeholder="e.g. WELCOME10" className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443] uppercase tracking-widest"/>
                        <button onClick={applyPromo} disabled={promoBusy || !promoCode.trim()} className="nz-ghost-btn px-4 py-2 rounded-lg text-xs inline-flex items-center gap-1">
                          {promoBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : 'Apply'}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between rounded-lg p-3 border border-teal-500/30 bg-teal-500/[0.06]">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-teal-500/20 flex-shrink-0"><Check className="w-4 h-4 text-teal-300"/></div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold truncate">{applied.code}</div>
                            <div className="text-[11px] text-white/60 truncate">{applied.description}</div>
                          </div>
                        </div>
                        <button onClick={clearPromo} className="text-white/50 hover:text-red-400" aria-label="remove promo"><XIcon className="w-4 h-4"/></button>
                      </div>
                    )}
                    {promoError && <div className="mt-1.5 text-xs text-red-400">{promoError}</div>}
                    {!applied && !promoError && !customer && (
                      <div className="mt-1.5 text-[10px] text-white/40">Some codes (like WELCOME10) require sign in.</div>
                    )}
                  </div>
                  <div className="mt-5 grid grid-cols-2 gap-2 text-[11px]">
                    <div className="nz-glass rounded-xl px-3 py-2 inline-flex items-center gap-1.5"><Truck className="w-3.5 h-3.5 text-[#A52443]"/>5–7 day turnaround</div>
                    <div className="nz-glass rounded-xl px-3 py-2 inline-flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-[#A52443]"/>Local pickup free</div>
                    <div className="nz-glass rounded-xl px-3 py-2 inline-flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-[#A52443]"/>Secure payments</div>
                    <div className="nz-glass rounded-xl px-3 py-2 inline-flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-[#A52443]"/>Satisfaction guarantee</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <AnimatePresence>
          {confirm && (
            <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 bg-black/80 backdrop-blur-md z-[60] flex items-center justify-center p-5">
              <motion.div initial={{scale:0.9, y:20, opacity:0}} animate={{scale:1, y:0, opacity:1}} className="nz-card max-w-md w-full p-8 text-center relative overflow-hidden">
                <div className="nz-orb" style={{width:240,height:240,background:'#7A1028',opacity:0.35,top:-80,right:-60}}/>
                <div className="relative">
                  <div className="mx-auto w-14 h-14 rounded-2xl flex items-center justify-center mb-4" style={{background:'linear-gradient(135deg,#7A1028,#A52443)'}}><Check className="w-7 h-7 text-black"/></div>
                  <div className="text-2xl font-semibold nz-text-gradient">{confirm.custom ? 'Custom offer submitted!' : 'Order received!'}</div>
                  <div className="text-white/60 text-sm mt-2">
                    {confirm.custom
                      ? <>We’re reviewing your custom offer. Once approved, you can pay it from your <Link href="/account" className="text-[#A52443] underline">account</Link>.</>
                      : <>We’ll verify your {METHODS.find(m=>m.id===method)?.label} transfer within 1 business hour and email you.</>
                    }
                  </div>
                  <div className="mt-5 nz-glass rounded-xl p-4"><div className="text-xs uppercase tracking-widest text-white/50">Order number</div><div className="text-3xl font-semibold nz-orange-text mt-1">{confirm.orderCode}</div></div>
                  <div className="mt-6 flex gap-2">
                    {confirm.custom
                      ? <Link href="/account" className="nz-orange-btn flex-1 py-2.5 rounded-full text-sm text-center">Go to my account</Link>
                      : <Link href="/" className="nz-orange-btn flex-1 py-2.5 rounded-full text-sm text-center">Back to home</Link>
                    }
                    <Link href="/studio" className="nz-ghost-btn flex-1 py-2.5 rounded-full text-sm text-center">Design more</Link>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
