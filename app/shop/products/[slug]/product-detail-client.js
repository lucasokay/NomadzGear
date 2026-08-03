'use client'
import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight, Star, Heart, Minus, Plus, ShoppingBag, Zap, MapPin, Truck, Clock, ShieldCheck, Ruler, Info, X, ZoomIn, ChevronDown, Check, AlertCircle, Loader2, ArrowRight } from 'lucide-react'
import NzNav from '@/components/nz/nav'
import NzFooter from '@/components/nz/footer'
import { useCart } from '@/lib/cart'

const WISHLIST_KEY = 'nz_wishlist_v1'

function fmtMoney(n) { const v = Number(n); return Number.isFinite(v) ? '$' + v.toFixed(2) : '—' }

export default function ProductDetailClient({ product, related = [] }) {
  const router = useRouter()
  const cart = useCart()

  const availableColors = useMemo(() => (product.colors || []), [product.colors])
  const availableSizes  = useMemo(() => (product.sizes  || []), [product.sizes])

  const [color, setColor] = useState(null)
  const [size, setSize] = useState('')
  const [qty, setQty] = useState(1)
  const [error, setError] = useState('')
  const [addingToCart, setAddingToCart] = useState(false)
  const [buyingNow, setBuyingNow] = useState(false)
  const [showSizeGuide, setShowSizeGuide] = useState(false)
  const [wishlistIds, setWishlistIds] = useState([])
  const [addedFlash, setAddedFlash] = useState(false)

  // Load wishlist state
  useEffect(() => {
    try { setWishlistIds(JSON.parse(localStorage.getItem(WISHLIST_KEY) || '[]')) } catch (_e) { /* silent */ }
  }, [])
  const isWished = wishlistIds.includes(product.id)
  const toggleWishlist = () => {
    setWishlistIds(prev => {
      const next = prev.includes(product.id) ? prev.filter(x => x !== product.id) : [...prev, product.id]
      try { localStorage.setItem(WISHLIST_KEY, JSON.stringify(next)) } catch (_e) { /* silent */ }
      return next
    })
  }

  // Build gallery — main + color-specific mockup (if selected) + all mockupImages
  const gallery = useMemo(() => {
    const list = []
    if (product.mainImageUrl) list.push({ url: product.mainImageUrl, alt: product.title })
    if (color?.mockupUrl) list.push({ url: color.mockupUrl, alt: `${product.title} in ${color.name}` })
    for (const m of (product.mockupImages || [])) {
      if (m.url && !list.find(x => x.url === m.url)) list.push({ url: m.url, alt: product.title })
    }
    return list
  }, [product, color])

  const [imgIdx, setImgIdx] = useState(0)
  useEffect(() => { setImgIdx(0) }, [color])
  useEffect(() => { if (imgIdx >= gallery.length) setImgIdx(0) }, [gallery.length, imgIdx])

  // Price calculation (live) — snapshot on Add to Cart
  const priceInfo = useMemo(() => {
    const base = Number(product.basePrice) || 0
    const sale = product.salePrice != null ? Number(product.salePrice) : null
    const upcharge = size ? Number((product.sizeUpcharges || {})[size] || 0) : 0
    const unitBase = base + upcharge
    const unitSale = sale != null ? sale + upcharge : null
    const compareAt = product.compareAtPrice != null ? Number(product.compareAtPrice) + upcharge : null
    const finalUnit = unitSale ?? unitBase
    const strike = unitSale != null ? unitBase : (compareAt != null && compareAt > unitBase ? compareAt : null)
    return { base, sale, unitBase, unitSale, finalUnit, strike, upcharge, compareAt }
  }, [product, size])

  const soldOut = product.status === 'sold_out'
  const rating = Number(product.ratingAvg) || 0
  const rc = Number(product.ratingCount) || 0

  const validate = () => {
    if (soldOut) { setError('This product is currently sold out.'); return false }
    if (availableColors.length > 0 && !color) { setError('Please select a color.'); return false }
    if (availableSizes.length > 0 && !size)   { setError('Please select a size.'); return false }
    setError('')
    return true
  }

  const buildCartItem = () => {
    const unit = priceInfo.finalUnit
    const subtotal = +(unit * qty).toFixed(2)
    // Shipping is calculated live at checkout via Shippo based on the customer's address.
    const shipping = 0
    const total = +(subtotal + shipping).toFixed(2)
    return {
      // Marker so the cart/checkout can route to shop-item logic in Phase 5
      type: 'shop',
      shopProductId: product.id,
      productName: product.title,
      sku: product.sku,
      slug: product.slug,
      image: color?.mockupUrl || product.mainImageUrl || null,
      // Selection
      colorId:   color?.id || null,
      colorName: color?.name || null,
      colorHex:  color?.hex || null,
      size: size || null,
      quantity: qty,
      // Snapshot price fields (server will re-validate at checkout)
      priceSnapshot: {
        basePrice: priceInfo.base,
        salePrice: priceInfo.sale,
        compareAtPrice: product.compareAtPrice ?? null,
        sizeUpcharge: priceInfo.upcharge,
        unitPrice: unit,
      },
      // Cart's expected shape
      quote: { subtotal, shipping, total, pickup: false, unitPrice: unit },
    }
  }

  const addToCart = async () => {
    if (!validate()) return
    setAddingToCart(true)
    try {
      cart.add(buildCartItem())
      setAddedFlash(true)
      setTimeout(() => setAddedFlash(false), 2500)
    } catch (e) { setError(e.message) }
    setAddingToCart(false)
  }
  const buyNow = async () => {
    if (!validate()) return
    setBuyingNow(true)
    try {
      cart.add(buildCartItem())
      router.push('/checkout')
    } catch (e) { setError(e.message); setBuyingNow(false) }
  }

  return (
    <div className="min-h-screen bg-black text-white">
      <NzNav/>

      {/* Breadcrumbs */}
      <div className="pt-24 md:pt-28 px-5">
        <div className="max-w-7xl mx-auto text-[11px] tracking-widest uppercase text-white/50">
          <Link href="/" className="hover:text-white">Home</Link>
          <span className="mx-2 text-white/30">/</span>
          <Link href="/shop" className="hover:text-white">Pre-Designed Shirts</Link>
          {product.categoryName && (<><span className="mx-2 text-white/30">/</span><Link href={`/shop?category=${encodeURIComponent(product.categoryName.toLowerCase())}`} className="hover:text-white">{product.categoryName}</Link></>)}
          <span className="mx-2 text-white/30">/</span>
          <span className="text-white/85">{product.title}</span>
        </div>
      </div>

      {/* Main product section */}
      <section className="px-5 py-6 md:py-10">
        <div className="max-w-7xl mx-auto grid md:grid-cols-2 gap-8 md:gap-12">
          {/* Gallery */}
          <ProductGallery images={gallery} soldOut={soldOut} imgIdx={imgIdx} setImgIdx={setImgIdx}/>

          {/* Info column */}
          <div className="min-w-0 pb-24 md:pb-0">
            {/* Badges */}
            <div className="flex items-center gap-2 flex-wrap mb-3">
              {product.newArrival && <Badge cls="bg-[#A52443]/20 border-[#A52443]/40 text-[#f5c4d0]">New Arrival</Badge>}
              {product.bestSeller && <Badge cls="bg-amber-500/15 border-amber-500/30 text-amber-300">Best Seller</Badge>}
              {product.featured   && <Badge cls="bg-purple-500/15 border-purple-500/30 text-purple-300">Featured</Badge>}
              {(product.onSale || product.salePrice) && <Badge cls="bg-red-500/15 border-red-500/30 text-red-300">Sale</Badge>}
              {soldOut && <Badge cls="bg-white/10 border-white/20 text-white/70">Sold Out</Badge>}
            </div>

            <h1 className="text-3xl md:text-4xl font-black tracking-tight uppercase leading-[1.05]" style={{ fontFamily: 'var(--font-bebas), Bebas Neue, sans-serif' }}>{product.title}</h1>

            <div className="flex items-center gap-3 mt-2 text-xs text-white/60 flex-wrap">
              {rc > 0 ? (
                <div className="flex items-center gap-1.5">
                  <div className="flex">{[1,2,3,4,5].map(n => <Star key={n} className={`w-3.5 h-3.5 ${n <= Math.round(rating) ? 'fill-amber-400 text-amber-400' : 'text-white/20'}`}/>)}</div>
                  <span>{rating.toFixed(1)} ({rc} reviews)</span>
                </div>
              ) : <span className="text-white/40">No reviews yet</span>}
              <span className="text-white/25">·</span>
              <span className="font-mono">{product.sku}</span>
              <span className="text-white/25">·</span>
              <span className={soldOut ? 'text-red-300' : 'text-emerald-300'}>{soldOut ? 'Sold Out' : 'In Stock'}</span>
            </div>

            {/* Price */}
            <div className="mt-4 flex items-baseline gap-3">
              <span className="text-3xl font-semibold text-[#A52443]">{fmtMoney(priceInfo.finalUnit)}</span>
              {priceInfo.strike && <span className="text-base text-white/40 line-through">{fmtMoney(priceInfo.strike)}</span>}
              {priceInfo.upcharge > 0 && <span className="text-xs text-white/50">(+{fmtMoney(priceInfo.upcharge)} size upcharge)</span>}
            </div>

            {product.shortDescription && <p className="mt-4 text-sm text-white/80 leading-relaxed">{product.shortDescription}</p>}

            {/* Colors */}
            {availableColors.length > 0 && (
              <div className="mt-6">
                <div className="text-[11px] uppercase tracking-widest text-white/70 mb-2">
                  Color: <span className="text-white">{color?.name || <span className="text-white/40">Please select</span>}</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {availableColors.map(c => {
                    const on = color?.hex === c.hex
                    const disabled = c.soldOut === true
                    return (
                      <button key={c.id || c.hex} onClick={() => !disabled && setColor(c)} aria-label={c.name} title={c.name} disabled={disabled}
                              className={`relative w-10 h-10 rounded-full border-2 transition ${on ? 'border-[#A52443] ring-2 ring-[#A52443]/40' : 'border-white/20 hover:border-white/60'} ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
                              style={{ background: c.hex }}>
                        {on && <Check className="w-4 h-4 absolute inset-0 m-auto text-white drop-shadow-[0_0_3px_black]"/>}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Sizes */}
            {availableSizes.length > 0 && (
              <div className="mt-5">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-[11px] uppercase tracking-widest text-white/70">
                    Size: {size ? <span className="text-white">{size}</span> : <span className="text-white/40">Please select</span>}
                  </div>
                  <button onClick={() => setShowSizeGuide(true)} className="text-[11px] text-[#A52443] hover:underline inline-flex items-center gap-1"><Ruler className="w-3 h-3"/> Size Guide</button>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {availableSizes.map(s => {
                    const on = size === s
                    const uc = Number((product.sizeUpcharges || {})[s] || 0)
                    return (
                      <button key={s} onClick={() => setSize(s)}
                              className={`min-w-[48px] px-3 py-2 rounded-md text-sm border transition ${on ? 'bg-[#A52443]/20 border-[#A52443]/50 text-white' : 'bg-white/5 border-white/10 text-white/75 hover:bg-white/10'}`}>
                        {s}{uc > 0 && <span className="ml-1 text-[9px] text-white/50 align-top">+${uc.toFixed(0)}</span>}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Quantity */}
            <div className="mt-5 flex items-center gap-4">
              <div className="text-[11px] uppercase tracking-widest text-white/70">Qty</div>
              <div className="inline-flex items-center border border-white/15 rounded-lg overflow-hidden">
                <button onClick={() => setQty(q => Math.max(1, q - 1))} aria-label="Decrease quantity" className="w-9 h-9 flex items-center justify-center hover:bg-white/5"><Minus className="w-3.5 h-3.5"/></button>
                <input value={qty} onChange={e => setQty(Math.max(1, parseInt(e.target.value) || 1))} className="w-12 text-center bg-transparent outline-none text-sm" inputMode="numeric" aria-label="Quantity"/>
                <button onClick={() => setQty(q => q + 1)} aria-label="Increase quantity" className="w-9 h-9 flex items-center justify-center hover:bg-white/5"><Plus className="w-3.5 h-3.5"/></button>
              </div>
              <div className="text-xs text-white/50">Line total: <span className="text-white font-medium">{fmtMoney(priceInfo.finalUnit * qty)}</span></div>
            </div>

            {/* Errors + success */}
            {error && (
              <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 text-red-300 text-sm px-4 py-2.5 inline-flex items-center gap-2"><AlertCircle className="w-4 h-4"/> {error}</div>
            )}
            {addedFlash && (
              <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 text-sm px-4 py-2.5 inline-flex items-center gap-2"><Check className="w-4 h-4"/> Added to cart. <Link href="/checkout" className="ml-2 underline hover:no-underline">View cart →</Link></div>
            )}

            {/* CTAs (desktop) */}
            <div className="mt-6 hidden md:grid grid-cols-2 gap-3">
              <button onClick={addToCart} disabled={addingToCart || soldOut} className="rounded-lg py-3 bg-white/10 border border-white/20 hover:bg-white/15 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed">
                {addingToCart ? <Loader2 className="w-4 h-4 animate-spin"/> : <ShoppingBag className="w-4 h-4"/>} Add to Cart
              </button>
              <button onClick={buyNow} disabled={buyingNow || soldOut} className="rounded-lg py-3 bg-[#A52443] hover:bg-[#c02852] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed">
                {buyingNow ? <Loader2 className="w-4 h-4 animate-spin"/> : <Zap className="w-4 h-4"/>} Buy It Now
              </button>
            </div>
            <div className="mt-3 hidden md:block">
              <button onClick={toggleWishlist} className={`text-xs inline-flex items-center gap-1.5 ${isWished ? 'text-[#A52443]' : 'text-white/60 hover:text-white'}`}>
                <Heart className={`w-3.5 h-3.5 ${isWished ? 'fill-current' : ''}`}/> {isWished ? 'Saved to wishlist' : 'Add to wishlist'}
              </button>
            </div>

            {/* Info blocks */}
            <div className="mt-6 grid grid-cols-2 gap-2 text-xs">
              {product.localPickupAvailable && <InfoBlock icon={MapPin}     title="Local Pickup"   text="Available in St. Louis, MO"/>}
              <InfoBlock                          icon={Clock}      title="Processing"     text={product.processingTime || '1–3 business days'}/>
              <InfoBlock                          icon={Truck}      title="Shipping"       text={product.shippingTime || '2–5 business days'}/>
              <InfoBlock                          icon={ShieldCheck} title="Secure Checkout" text="Powered by Stripe"/>
            </div>
          </div>
        </div>
      </section>

      {/* Description + details */}
      {(product.fullDescription || hasAnyDetails(product) || product.careInstructions || product.returnPolicy) && (
        <section className="px-5 py-8 border-t border-white/5">
          <div className="max-w-7xl mx-auto grid md:grid-cols-3 gap-8">
            {product.fullDescription && (
              <div className="md:col-span-2">
                <SectionH>Description</SectionH>
                <div className="text-sm text-white/80 whitespace-pre-wrap leading-relaxed">{product.fullDescription}</div>
              </div>
            )}
            <div className="space-y-6">
              {hasAnyDetails(product) && (
                <div>
                  <SectionH>Product Details</SectionH>
                  <dl className="text-xs text-white/75 divide-y divide-white/5">
                    {product.material     && <Row k="Material"     v={product.material}/>}
                    {product.brand        && <Row k="Brand"        v={product.brand}/>}
                    {product.fit          && <Row k="Fit"          v={product.fit}/>}
                    {product.neckStyle    && <Row k="Neck"         v={product.neckStyle}/>}
                    {product.sleeveLength && <Row k="Sleeve"       v={product.sleeveLength}/>}
                    {product.printMethod  && <Row k="Print Method" v={product.printMethod}/>}
                  </dl>
                </div>
              )}
              {product.careInstructions && (
                <div>
                  <SectionH>Care Instructions</SectionH>
                  <p className="text-xs text-white/75 whitespace-pre-wrap leading-relaxed">{product.careInstructions}</p>
                </div>
              )}
              {product.returnPolicy && (
                <div>
                  <SectionH>Return Policy</SectionH>
                  <p className="text-xs text-white/75 whitespace-pre-wrap leading-relaxed">{product.returnPolicy}</p>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Related products */}
      {related.length > 0 && (
        <section className="px-5 py-10 border-t border-white/5">
          <div className="max-w-7xl mx-auto">
            <div className="flex items-center justify-between mb-5">
              <div>
                <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Related</div>
                <h2 className="text-2xl font-semibold mt-1">You might also like</h2>
              </div>
              <Link href="/shop" className="text-xs text-white/60 hover:text-white inline-flex items-center gap-1">Shop all <ArrowRight className="w-3.5 h-3.5"/></Link>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
              {related.map(p => <MiniCard key={p.id} p={p}/>)}
            </div>
          </div>
        </section>
      )}

      <NzFooter/>

      {/* Mobile sticky add-to-cart bar */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-black/95 backdrop-blur border-t border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <div className="text-[10px] uppercase tracking-widest text-white/50">
              {color ? color.name : 'No color'} {size ? `· ${size}` : ''}
            </div>
            <div className="text-lg font-semibold text-[#A52443]">{fmtMoney(priceInfo.finalUnit * qty)}</div>
          </div>
          <button onClick={addToCart} disabled={addingToCart || soldOut} className="rounded-lg px-4 py-2.5 bg-white/10 border border-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50">
            <ShoppingBag className="w-3.5 h-3.5"/> Add
          </button>
          <button onClick={buyNow} disabled={buyingNow || soldOut} className="rounded-lg px-4 py-2.5 bg-[#A52443] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50">
            <Zap className="w-3.5 h-3.5"/> Buy
          </button>
        </div>
      </div>

      {/* Size Guide Modal */}
      {showSizeGuide && <SizeGuideModal onClose={() => setShowSizeGuide(false)}/>}
    </div>
  )
}

/* ----- Gallery ----- */
function ProductGallery({ images, soldOut, imgIdx, setImgIdx }) {
  const [expanded, setExpanded] = useState(false)
  const [zoom, setZoom] = useState({ x: 50, y: 50, active: false })
  const containerRef = useRef(null)
  const touchStartX = useRef(null)

  const active = images[imgIdx] || images[0]

  const onMouseMove = (e) => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    const x = ((e.clientX - rect.left) / rect.width) * 100
    const y = ((e.clientY - rect.top) / rect.height) * 100
    setZoom({ x, y, active: true })
  }
  const onMouseLeave = () => setZoom(z => ({ ...z, active: false }))

  // Mobile swipe
  const onTouchStart = (e) => { touchStartX.current = e.touches[0].clientX }
  const onTouchEnd = (e) => {
    if (touchStartX.current == null) return
    const dx = e.changedTouches[0].clientX - touchStartX.current
    if (Math.abs(dx) > 40) {
      if (dx < 0 && imgIdx < images.length - 1) setImgIdx(imgIdx + 1)
      if (dx > 0 && imgIdx > 0)                 setImgIdx(imgIdx - 1)
    }
    touchStartX.current = null
  }

  // Keyboard nav
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowLeft'  && imgIdx > 0)                 setImgIdx(imgIdx - 1)
      if (e.key === 'ArrowRight' && imgIdx < images.length - 1) setImgIdx(imgIdx + 1)
      if (e.key === 'Escape') setExpanded(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [imgIdx, images.length, setImgIdx])

  return (
    <div className="min-w-0">
      <div ref={containerRef} onMouseMove={onMouseMove} onMouseLeave={onMouseLeave} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} className="relative aspect-square rounded-2xl overflow-hidden bg-[#0e0910] border border-white/10 group cursor-zoom-in" onClick={() => setExpanded(true)}>
        {active?.url ? (
          <>
            <img src={active.url} alt={active.alt || ''} className="absolute inset-0 w-full h-full object-contain transition-transform duration-300" style={zoom.active ? { transform: 'scale(2)', transformOrigin: `${zoom.x}% ${zoom.y}%` } : {}}/>
            <div className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity bg-black/60 backdrop-blur border border-white/20 rounded-full px-2 py-1 text-[10px] tracking-widest uppercase inline-flex items-center gap-1"><ZoomIn className="w-3 h-3"/> Hover to zoom · Click to expand</div>
          </>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-white/20"><ShoppingBag className="w-16 h-16"/></div>
        )}
        {soldOut && <div className="absolute inset-0 bg-black/50 flex items-center justify-center pointer-events-none"><div className="text-lg tracking-[0.32em] uppercase font-bold text-white/90">Sold Out</div></div>}
        {/* Prev/Next (desktop only) */}
        {images.length > 1 && (
          <>
            <button onClick={e => { e.stopPropagation(); setImgIdx(i => Math.max(0, i - 1)) }} disabled={imgIdx === 0} aria-label="Previous image" className="hidden md:flex absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 border border-white/20 items-center justify-center hover:bg-black/80 disabled:opacity-30"><ChevronLeft className="w-4 h-4"/></button>
            <button onClick={e => { e.stopPropagation(); setImgIdx(i => Math.min(images.length - 1, i + 1)) }} disabled={imgIdx === images.length - 1} aria-label="Next image" className="hidden md:flex absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 border border-white/20 items-center justify-center hover:bg-black/80 disabled:opacity-30"><ChevronRight className="w-4 h-4"/></button>
          </>
        )}
        {/* Mobile dots */}
        {images.length > 1 && (
          <div className="md:hidden absolute bottom-3 left-0 right-0 flex justify-center gap-1.5">
            {images.map((_, i) => <span key={i} className={`w-1.5 h-1.5 rounded-full ${i === imgIdx ? 'bg-[#A52443]' : 'bg-white/40'}`}/>)}
          </div>
        )}
      </div>
      {/* Thumbnails */}
      {images.length > 1 && (
        <div className="mt-3 grid grid-cols-5 gap-2">
          {images.map((g, i) => (
            <button key={i} onClick={() => setImgIdx(i)} className={`aspect-square rounded-lg overflow-hidden bg-white/5 border transition ${i === imgIdx ? 'border-[#A52443]' : 'border-white/10 hover:border-white/25'}`}>
              <img src={g.url} alt="" className="w-full h-full object-contain" loading="lazy"/>
            </button>
          ))}
        </div>
      )}

      {/* Lightbox */}
      {expanded && (
        <div onClick={() => setExpanded(false)} className="fixed inset-0 z-[60] bg-black/95 flex items-center justify-center p-4 cursor-zoom-out">
          <button onClick={e => { e.stopPropagation(); setExpanded(false) }} className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center hover:bg-white/20"><X className="w-4 h-4"/></button>
          {images.length > 1 && (
            <>
              <button onClick={e => { e.stopPropagation(); setImgIdx(i => Math.max(0, i - 1)) }} disabled={imgIdx === 0} className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center hover:bg-white/20 disabled:opacity-30"><ChevronLeft className="w-5 h-5"/></button>
              <button onClick={e => { e.stopPropagation(); setImgIdx(i => Math.min(images.length - 1, i + 1)) }} disabled={imgIdx === images.length - 1} className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center hover:bg-white/20 disabled:opacity-30"><ChevronRight className="w-5 h-5"/></button>
            </>
          )}
          <img src={active.url} alt={active.alt || ''} onClick={e => e.stopPropagation()} className="max-h-[92vh] max-w-full object-contain"/>
        </div>
      )}
    </div>
  )
}

/* ----- Small components ----- */
function Badge({ cls, children }) {
  return <span className={`inline-block text-[10px] uppercase tracking-widest font-bold px-2 py-0.5 rounded-full border ${cls}`}>{children}</span>
}
function InfoBlock({ icon: Icon, title, text }) {
  return (
    <div className="rounded-lg bg-white/5 border border-white/10 p-3 flex items-start gap-2">
      <Icon className="w-4 h-4 text-[#A52443] mt-0.5 flex-shrink-0"/>
      <div className="min-w-0"><div className="font-medium">{title}</div><div className="text-white/60 truncate">{text}</div></div>
    </div>
  )
}
function SectionH({ children }) {
  return <h3 className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443] mb-3">{children}</h3>
}
function Row({ k, v }) {
  return <div className="flex items-start justify-between gap-4 py-2 first:pt-0 last:pb-0"><dt className="text-white/45 uppercase text-[10px] tracking-widest">{k}</dt><dd className="text-right text-white/90">{v}</dd></div>
}
function hasAnyDetails(p) {
  return !!(p.material || p.brand || p.fit || p.neckStyle || p.sleeveLength || p.printMethod)
}

function MiniCard({ p }) {
  return (
    <Link href={`/shop/products/${p.slug}`} className="group block">
      <div className="relative aspect-square rounded-xl overflow-hidden bg-[#0e0910] border border-white/10 group-hover:border-[#A52443]/50 transition">
        {p.mainImageUrl ? <img src={p.mainImageUrl} alt={p.title} loading="lazy" className="absolute inset-0 w-full h-full object-cover"/> : <div className="absolute inset-0 flex items-center justify-center text-white/20"><ShoppingBag className="w-8 h-8"/></div>}
        {p.status === 'sold_out' && <div className="absolute inset-0 bg-black/50 flex items-center justify-center"><div className="text-[10px] tracking-widest uppercase font-bold text-white/85">Sold Out</div></div>}
      </div>
      <div className="mt-2 px-1">
        <div className="text-sm font-medium leading-snug line-clamp-2 group-hover:text-[#A52443] transition-colors">{p.title}</div>
        <div className="text-sm mt-0.5">
          {p.salePrice ? <><span className="text-[#A52443] font-semibold">{fmtMoney(p.salePrice)}</span> <span className="text-white/40 line-through text-xs">{fmtMoney(p.basePrice)}</span></> : <span className="font-semibold">{fmtMoney(p.basePrice)}</span>}
        </div>
      </div>
    </Link>
  )
}

/* ----- Size Guide Modal ----- */
const SIZE_GUIDE_ROWS = [
  { size: 'YXS',  chest: '25"', length: '20"' },
  { size: 'YS',   chest: '27"', length: '21"' },
  { size: 'YM',   chest: '29"', length: '23"' },
  { size: 'YL',   chest: '31"', length: '25"' },
  { size: 'YXL',  chest: '33"', length: '26"' },
  { size: 'S',    chest: '36"', length: '28"' },
  { size: 'M',    chest: '40"', length: '29"' },
  { size: 'L',    chest: '44"', length: '30"' },
  { size: 'XL',   chest: '48"', length: '31"' },
  { size: '2XL',  chest: '52"', length: '32"' },
  { size: '3XL',  chest: '56"', length: '33"' },
  { size: '4XL',  chest: '60"', length: '34"' },
  { size: '5XL',  chest: '64"', length: '35"' },
]
function SizeGuideModal({ onClose }) {
  return (
    <div onClick={onClose} className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div onClick={e => e.stopPropagation()} className="w-full max-w-lg bg-[#0d0a0e] border border-white/10 rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="text-lg font-semibold inline-flex items-center gap-2"><Ruler className="w-4 h-4 text-[#A52443]"/> Size Guide</div>
          <button onClick={onClose} className="w-9 h-9 rounded hover:bg-white/10 inline-flex items-center justify-center"><X className="w-4 h-4"/></button>
        </div>
        <div className="p-5">
          <p className="text-xs text-white/60 mb-4">Measurements are approximate — apparel is unisex fit unless noted. All dimensions in inches.</p>
          <table className="w-full text-sm">
            <thead className="text-[10px] uppercase tracking-widest text-white/50 border-b border-white/10">
              <tr><th className="text-left py-2">Size</th><th className="text-left py-2">Chest (in)</th><th className="text-left py-2">Body Length (in)</th></tr>
            </thead>
            <tbody>
              {SIZE_GUIDE_ROWS.map(r => (
                <tr key={r.size} className="border-b border-white/5 last:border-0">
                  <td className="py-2 font-mono">{r.size}</td>
                  <td className="py-2 text-white/85">{r.chest}</td>
                  <td className="py-2 text-white/85">{r.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 text-[11px] text-white/50">Not sure? Reach out — we&rsquo;ll help you pick the right fit.</p>
        </div>
      </div>
    </div>
  )
}
