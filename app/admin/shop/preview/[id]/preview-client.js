'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Loader2, Star, Truck, MapPin, ShieldCheck, Clock, Ruler } from 'lucide-react'

const STATUS_LABEL = { draft: 'Draft', published: 'Published', hidden: 'Hidden', sold_out: 'Sold Out', archived: 'Archived' }
const SIZE_LABEL = { YXS: 'Youth XS', YS: 'Youth S', YM: 'Youth M', YL: 'Youth L', YXL: 'Youth XL', S: 'S', M: 'M', L: 'L', XL: 'XL', '2XL': '2XL', '3XL': '3XL', '4XL': '4XL', '5XL': '5XL' }

export default function PreviewClient({ productId }) {
  const [loading, setLoading] = useState(true)
  const [product, setProduct] = useState(null)
  const [color, setColor] = useState(null)
  const [size, setSize] = useState('')
  const [qty, setQty] = useState(1)
  const [imgIdx, setImgIdx] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch(`/api/admin/shop/products/${productId}`, { credentials: 'include', cache: 'no-store' })
        const j = await r.json()
        if (!r.ok) throw new Error(j.error || 'Failed to load')
        setProduct(j)
        setColor(j.colors?.[0] || null)
        setSize(j.sizes?.[0] || '')
      } catch (e) { setError(e.message) }
      setLoading(false)
    })()
  }, [productId])

  if (loading) return <div className="min-h-screen bg-black text-white flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#A52443]"/></div>
  if (error || !product) return <div className="min-h-screen bg-black text-white flex items-center justify-center text-white/70">{error || 'Not found'}</div>

  // Build image gallery — main + color-specific mockups + generic mockups
  const gallery = [
    product.mainImageUrl,
    ...(color?.mockupUrl ? [color.mockupUrl] : []),
    ...(product.mockupImages || []).map(m => m.url),
  ].filter(Boolean)
  const active = gallery[imgIdx] || gallery[0] || ''

  // Price calculation
  const base = Number(product.basePrice) || 0
  const sale = product.salePrice != null ? Number(product.salePrice) : null
  const compareAt = product.compareAtPrice != null ? Number(product.compareAtPrice) : null
  const upcharge = size ? Number((product.sizeUpcharges || {})[size] || 0) : 0
  const shown = (sale ?? base) + upcharge
  const strike = sale != null ? base + upcharge : (compareAt != null && compareAt > base ? compareAt + upcharge : null)

  return (
    <div className="min-h-screen bg-black text-white">
      {/* Admin preview bar */}
      <div className="sticky top-0 z-30 bg-[#A52443]/90 backdrop-blur border-b border-black/20 text-white text-xs">
        <div className="max-w-6xl mx-auto px-4 py-2 flex items-center justify-between">
          <div className="inline-flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-white animate-pulse"/>
            <strong>ADMIN PREVIEW</strong>
            <span className="opacity-80">· {STATUS_LABEL[product.status] || product.status}</span>
            <span className="opacity-60">· This is how customers will see this product</span>
          </div>
          <div className="inline-flex items-center gap-3">
            <Link href={`/admin/shop/${product.id}`} className="hover:underline">← Back to editor</Link>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-6">
        <div className="text-[11px] tracking-widest uppercase text-white/50 mb-4">Home / Pre-Designed Shirts / {product.title}</div>
        <div className="grid md:grid-cols-2 gap-8">
          {/* Left — Gallery */}
          <div>
            <div className="aspect-square rounded-2xl bg-white/5 border border-white/10 overflow-hidden flex items-center justify-center">
              {active ? <img src={active} alt="" className="w-full h-full object-contain"/> : <div className="text-white/30">No image</div>}
            </div>
            {gallery.length > 1 && (
              <div className="mt-3 grid grid-cols-5 gap-2">
                {gallery.map((g, i) => (
                  <button key={i} onClick={() => setImgIdx(i)} className={`aspect-square rounded-lg overflow-hidden bg-white/5 border ${i === imgIdx ? 'border-[#A52443]' : 'border-white/10 hover:border-white/25'}`}>
                    <img src={g} alt="" className="w-full h-full object-contain"/>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right — Details */}
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-2">
              {product.newArrival && <span className="text-[10px] uppercase tracking-widest bg-[#A52443]/20 border border-[#A52443]/40 text-[#A52443] px-2 py-0.5 rounded-full">New</span>}
              {product.bestSeller && <span className="text-[10px] uppercase tracking-widest bg-amber-500/15 border border-amber-500/30 text-amber-300 px-2 py-0.5 rounded-full">Best Seller</span>}
              {product.featured && <span className="text-[10px] uppercase tracking-widest bg-purple-500/15 border border-purple-500/30 text-purple-300 px-2 py-0.5 rounded-full">Featured</span>}
              {(product.onSale || product.salePrice) && <span className="text-[10px] uppercase tracking-widest bg-red-500/15 border border-red-500/30 text-red-300 px-2 py-0.5 rounded-full">Sale</span>}
            </div>

            <h1 className="text-3xl font-semibold">{product.title || 'Untitled'}</h1>
            <div className="flex items-center gap-2 mt-1 text-xs text-white/60">
              {product.ratingCount > 0 ? (
                <>
                  <div className="flex items-center">
                    {[1,2,3,4,5].map(n => <Star key={n} className={`w-3.5 h-3.5 ${n <= Math.round(product.ratingAvg) ? 'fill-amber-400 text-amber-400' : 'text-white/20'}`}/>)}
                  </div>
                  <span>({product.ratingCount} reviews)</span>
                </>
              ) : <span className="text-white/40">No reviews yet</span>}
              <span className="text-white/30">·</span>
              <span className="font-mono text-white/50">{product.sku}</span>
            </div>

            <div className="mt-4 flex items-baseline gap-3">
              <span className="text-2xl font-semibold text-[#A52443]">${shown.toFixed(2)}</span>
              {strike && <span className="text-sm text-white/40 line-through">${strike.toFixed(2)}</span>}
            </div>

            {product.shortDescription && <p className="mt-3 text-sm text-white/80">{product.shortDescription}</p>}

            {/* Colors */}
            {product.colors?.length > 0 && (
              <div className="mt-5">
                <div className="text-[11px] uppercase tracking-widest text-white/60 mb-2">Color: <span className="text-white">{color?.name || 'Select'}</span></div>
                <div className="flex items-center gap-2 flex-wrap">
                  {product.colors.map(c => (
                    <button key={c.id || c.hex} onClick={() => setColor(c)} title={c.name} className={`w-8 h-8 rounded-full border ${color?.hex === c.hex ? 'border-[#A52443] ring-2 ring-[#A52443]/40' : 'border-white/25 hover:border-white/60'}`} style={{ background: c.hex }}/>
                  ))}
                </div>
              </div>
            )}

            {/* Sizes */}
            {product.sizes?.length > 0 && (
              <div className="mt-4">
                <div className="text-[11px] uppercase tracking-widest text-white/60 mb-2">Size: {size ? <span className="text-white">{SIZE_LABEL[size] || size}</span> : <span className="text-white/40">Select Size</span>}</div>
                <div className="flex items-center gap-2 flex-wrap">
                  {product.sizes.map(s => (
                    <button key={s} onClick={() => setSize(s)} className={`min-w-[44px] px-3 py-1.5 rounded-md text-sm border ${size === s ? 'bg-[#A52443]/20 border-[#A52443]/50 text-white' : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'}`}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quantity + CTA */}
            <div className="mt-5 flex items-center gap-3">
              <div className="text-[11px] uppercase tracking-widest text-white/60">Qty</div>
              <div className="inline-flex items-center border border-white/15 rounded-lg overflow-hidden">
                <button onClick={() => setQty(q => Math.max(1, q - 1))} className="px-3 py-2 hover:bg-white/5">−</button>
                <input value={qty} onChange={e => setQty(Math.max(1, Number(e.target.value) || 1))} className="w-12 text-center bg-transparent outline-none"/>
                <button onClick={() => setQty(q => q + 1)} className="px-3 py-2 hover:bg-white/5">+</button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <button disabled className="rounded-lg py-3 bg-white/10 border border-white/15 text-white/60 text-sm font-medium cursor-not-allowed">Add to Cart (Phase 5)</button>
              <button disabled className="rounded-lg py-3 bg-[#A52443]/60 text-white text-sm font-semibold cursor-not-allowed">Buy Now (Phase 5)</button>
            </div>

            {/* Info blocks */}
            <div className="mt-6 grid grid-cols-2 gap-3 text-xs">
              {product.localPickupAvailable && <InfoRow icon={MapPin} title="Local Pickup" text="Available in St. Louis, MO"/>}
              <InfoRow icon={Clock} title="Processing" text={product.processingTime || '1–3 business days'}/>
              <InfoRow icon={Truck} title="Shipping" text={product.shippingTime || '2–5 business days'}/>
              <InfoRow icon={ShieldCheck} title="Secure Checkout" text="Powered by Stripe"/>
            </div>
          </div>
        </div>

        {/* Description */}
        {product.fullDescription && (
          <div className="mt-10 max-w-3xl">
            <h2 className="text-lg font-semibold mb-2">Description</h2>
            <div className="text-sm text-white/75 whitespace-pre-wrap">{product.fullDescription}</div>
          </div>
        )}

        {/* Details grid */}
        <div className="mt-10 grid md:grid-cols-2 gap-6">
          <div>
            <h3 className="text-sm font-semibold mb-2 text-white/85 inline-flex items-center gap-2"><Ruler className="w-4 h-4 text-[#A52443]"/> Product Details</h3>
            <dl className="text-xs text-white/70 space-y-1">
              {product.material && <Row k="Material" v={product.material}/>}
              {product.brand && <Row k="Brand" v={product.brand}/>}
              {product.fit && <Row k="Fit" v={product.fit}/>}
              {product.neckStyle && <Row k="Neck" v={product.neckStyle}/>}
              {product.sleeveLength && <Row k="Sleeve" v={product.sleeveLength}/>}
              {product.printMethod && <Row k="Print Method" v={product.printMethod}/>}
            </dl>
          </div>
          {product.careInstructions && (
            <div>
              <h3 className="text-sm font-semibold mb-2 text-white/85">Care Instructions</h3>
              <p className="text-xs text-white/70 whitespace-pre-wrap">{product.careInstructions}</p>
            </div>
          )}
        </div>

        {product.tags?.length > 0 && (
          <div className="mt-8 flex items-center flex-wrap gap-2 text-[11px]">
            <span className="text-white/40 uppercase tracking-widest">Tags:</span>
            {product.tags.map(t => <span key={t} className="bg-white/5 border border-white/10 rounded-full px-2 py-0.5">{t}</span>)}
          </div>
        )}
      </div>
    </div>
  )
}

function InfoRow({ icon: Icon, title, text }) {
  return (
    <div className="rounded-lg bg-white/5 border border-white/10 p-3 flex items-start gap-2">
      <Icon className="w-4 h-4 text-[#A52443] mt-0.5"/>
      <div><div className="font-medium">{title}</div><div className="text-white/60">{text}</div></div>
    </div>
  )
}
function Row({ k, v }) {
  return <div className="flex items-start justify-between gap-4 py-1 border-b border-white/5 last:border-0"><dt className="text-white/50 uppercase text-[10px] tracking-widest">{k}</dt><dd className="text-right text-white/85">{v}</dd></div>
}
