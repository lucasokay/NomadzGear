'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Link from 'next/link'
import { Upload, RotateCw, Trash2, Move, ZoomIn, ZoomOut, Sparkles, Check, Loader2, MapPin, Zap, Truck, PackageCheck } from 'lucide-react'
import NzNav from '@/components/nz/nav'
import ProductMockup, { MOCKUP_LAYOUT } from '@/components/nz/product-mockup'
import { PRODUCTS, PRINT_SIZES, calcQuote } from '@/lib/pricing'

function useSearchProduct() {
  const [pid, setPid] = useState('tshirt')
  useEffect(() => {
    if (typeof window === 'undefined') return
    const p = new URLSearchParams(window.location.search).get('product')
    if (p && PRODUCTS[p]) setPid(p)
  }, [])
  return [pid, setPid]
}

export default function StudioPage() {
  const [productId, setProductId] = useSearchProduct()
  const product = PRODUCTS[productId]
  const [colorId, setColorId] = useState(product.colors[0].id)
  const [size, setSize] = useState(product.sizes[0])
  const [location, setLocation] = useState(product.printLocations[0])
  const [printSize, setPrintSize] = useState('medium')
  const [quantity, setQuantity] = useState(1)
  const [rush, setRush] = useState(false)
  const [pickup, setPickup] = useState(true)

  const [artwork, setArtwork] = useState(null) // { name, dataUrl, natW, natH }
  const [transform, setTransform] = useState({ x: 0.5, y: 0.5, scale: 0.6, rotation: 0 }) // relative to print area
  const [dragging, setDragging] = useState(false)

  const [saving, setSaving] = useState(false)
  const [savedQuote, setSavedQuote] = useState(null)

  // when switching product ensure defaults are valid
  useEffect(() => {
    const p = PRODUCTS[productId]
    if (!p.colors.find(c => c.id === colorId)) setColorId(p.colors[0].id)
    if (!p.sizes.includes(size)) setSize(p.sizes[0])
    if (!p.printLocations.includes(location)) setLocation(p.printLocations[0])
  }, [productId]) // eslint-disable-line

  const color = product.colors.find(c => c.id === colorId) || product.colors[0]
  const layout = MOCKUP_LAYOUT[productId]

  // Live quote
  const quote = useMemo(() => calcQuote({
    productId, quantity, printSizeId: printSize, locations: 1, rush, pickup,
  }), [productId, quantity, printSize, rush, pickup])

  // ---- Artwork upload ----
  const fileRef = useRef(null)
  const onFile = (file) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        setArtwork({ name: file.name, dataUrl: reader.result, natW: img.width, natH: img.height })
        setTransform({ x: 0.5, y: 0.5, scale: 0.6, rotation: 0 })
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  }
  const onDrop = (e) => { e.preventDefault(); onFile(e.dataTransfer.files?.[0]) }

  // ---- Drag inside print area ----
  const svgRef = useRef(null)
  const dragRef = useRef({ active: false, startX: 0, startY: 0, origX: 0.5, origY: 0.5 })

  const svgToLocal = (clientX, clientY) => {
    const svg = svgRef.current
    if (!svg) return { x: 0, y: 0 }
    const pt = svg.createSVGPoint()
    pt.x = clientX; pt.y = clientY
    const ctm = svg.getScreenCTM().inverse()
    const p = pt.matrixTransform(ctm)
    return { x: p.x, y: p.y }
  }

  const onArtPointerDown = (e) => {
    if (!artwork) return
    e.preventDefault()
    const { x, y } = svgToLocal(e.clientX, e.clientY)
    dragRef.current = { active: true, startX: x, startY: y, origX: transform.x, origY: transform.y }
    setDragging(true)
    window.addEventListener('pointermove', onWinMove)
    window.addEventListener('pointerup', onWinUp)
  }
  const onWinMove = (e) => {
    if (!dragRef.current.active) return
    const { x, y } = svgToLocal(e.clientX, e.clientY)
    const dx = (x - dragRef.current.startX) / layout.printArea.w
    const dy = (y - dragRef.current.startY) / layout.printArea.h
    let nx = Math.min(1, Math.max(0, dragRef.current.origX + dx))
    let ny = Math.min(1, Math.max(0, dragRef.current.origY + dy))
    setTransform(t => ({ ...t, x: nx, y: ny }))
  }
  const onWinUp = () => {
    dragRef.current.active = false
    setDragging(false)
    window.removeEventListener('pointermove', onWinMove)
    window.removeEventListener('pointerup', onWinUp)
  }

  // Compute artwork placement in svg coords
  const artPlacement = useMemo(() => {
    if (!artwork) return null
    const pa = layout.printArea
    const maxDim = Math.min(pa.w, pa.h) * transform.scale
    const aspect = artwork.natW / artwork.natH
    let w, h
    if (aspect >= 1) { w = maxDim; h = maxDim / aspect } else { h = maxDim; w = maxDim * aspect }
    const cx = pa.x + pa.w * transform.x
    const cy = pa.y + pa.h * transform.y
    return { x: cx - w/2, y: cy - h/2, w, h, cx, cy }
  }, [artwork, transform, layout])

  // Warnings
  const warnings = useMemo(() => {
    const w = []
    if (artwork && artwork.natW < 800) w.push('Low resolution — may look pixelated at large sizes.')
    if (artPlacement) {
      const pa = layout.printArea
      if (artPlacement.x < pa.x || artPlacement.y < pa.y || artPlacement.x+artPlacement.w > pa.x+pa.w || artPlacement.y+artPlacement.h > pa.y+pa.h) {
        w.push('Artwork is outside the safe print area.')
      }
    }
    return w
  }, [artwork, artPlacement, layout])

  const saveQuote = async () => {
    setSaving(true)
    try {
      // downsize artwork preview so we don't overload mongo
      let smallDataUrl = null
      if (artwork) {
        const img = new Image()
        img.src = artwork.dataUrl
        await new Promise(r => { img.onload = r })
        const cnv = document.createElement('canvas')
        const maxW = 400
        const ratio = Math.min(1, maxW / img.width)
        cnv.width = img.width * ratio
        cnv.height = img.height * ratio
        cnv.getContext('2d').drawImage(img, 0, 0, cnv.width, cnv.height)
        smallDataUrl = cnv.toDataURL('image/png', 0.8)
      }

      const body = {
        config: { productId, colorId, size, location, printSizeId: printSize, quantity, rush, pickup, locations: 1 },
        artwork: artwork ? { name: artwork.name, dataUrl: smallDataUrl, width: artwork.natW, height: artwork.natH } : null,
        transform,
      }
      const r = await fetch('/api/designs', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) })
      const j = await r.json()
      setSavedQuote(j)
    } catch (e) { console.error(e) }
    setSaving(false)
  }

  return (
    <div className="min-h-screen nz-ambient">
      <NzNav />
      <div className="pt-28 pb-16 max-w-7xl mx-auto px-5">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <div className="text-xs uppercase tracking-[0.2em] text-[#ff8b3d]">Designer Studio</div>
            <h1 className="mt-1 text-4xl md:text-5xl font-semibold nz-text-gradient">Design it live.</h1>
            <p className="text-white/60 mt-2 max-w-lg">Upload your artwork, drag it onto the product, and get an instant AI-powered price.</p>
          </div>
          <div className="nz-glass rounded-full px-4 py-2 text-xs text-white/70 inline-flex items-center gap-2">
            <MapPin className="w-3.5 h-3.5 text-[#ff8b3d]"/> Printed locally in St. Louis
          </div>
        </div>

        <div className="grid lg:grid-cols-12 gap-5">
          {/* Left: Live mockup */}
          <div className="lg:col-span-7 nz-card p-4 relative overflow-hidden">
            <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full" style={{background:'radial-gradient(circle,#ff6b1a55,transparent 70%)'}}/>
            <div className="relative h-[520px] md:h-[600px] rounded-2xl overflow-hidden"
              style={{background:'radial-gradient(ellipse at center, rgba(255,255,255,0.03), rgba(0,0,0,0.35))'}}
              onDragOver={(e)=>e.preventDefault()} onDrop={onDrop}
            >
              <ProductMockup ref={svgRef} productId={productId} color={color.hex} showPrintArea={!!artwork}>
                {artPlacement && (
                  <g
                    transform={`rotate(${transform.rotation} ${artPlacement.cx} ${artPlacement.cy})`}
                    style={{cursor: dragging ? 'grabbing':'grab'}}
                    onPointerDown={onArtPointerDown}
                  >
                    <image href={artwork.dataUrl} x={artPlacement.x} y={artPlacement.y} width={artPlacement.w} height={artPlacement.h} preserveAspectRatio="xMidYMid meet" />
                  </g>
                )}
              </ProductMockup>

              {!artwork && (
                <button onClick={() => fileRef.current?.click()}
                  className="absolute inset-x-6 md:inset-x-16 bottom-6 nz-glass rounded-2xl px-5 py-4 flex items-center justify-between hover:bg-white/10 transition">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{background:'linear-gradient(135deg,#ff6b1a,#ff8b3d)'}}><Upload className="w-5 h-5 text-black"/></div>
                    <div className="text-left">
                      <div className="font-medium">Upload your artwork</div>
                      <div className="text-xs text-white/60">Drop PNG, JPG, SVG here — or click to browse</div>
                    </div>
                  </div>
                  <span className="nz-orange-btn px-4 py-2 rounded-full text-xs">Choose file</span>
                </button>
              )}
            </div>

            {/* Toolbar */}
            {artwork && (
              <div className="mt-3 nz-glass rounded-2xl p-3 flex flex-wrap gap-2 items-center">
                <div className="text-xs text-white/60 mr-2 flex items-center gap-1"><Move className="w-3.5 h-3.5"/> Drag artwork · use tools →</div>
                <button className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1" onClick={()=>setTransform(t=>({...t, scale: Math.min(1.2, t.scale + 0.08)}))}><ZoomIn className="w-3.5 h-3.5"/>Bigger</button>
                <button className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1" onClick={()=>setTransform(t=>({...t, scale: Math.max(0.1, t.scale - 0.08)}))}><ZoomOut className="w-3.5 h-3.5"/>Smaller</button>
                <button className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1" onClick={()=>setTransform(t=>({...t, rotation: (t.rotation + 15) % 360}))}><RotateCw className="w-3.5 h-3.5"/>Rotate</button>
                <button className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs" onClick={()=>setTransform(t=>({...t, x:0.5, y:0.5}))}>Center</button>
                <button className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs" onClick={()=>setTransform({x:0.5,y:0.5,scale:0.6,rotation:0})}>Reset</button>
                <button className="ml-auto text-red-400/80 hover:text-red-400 text-xs inline-flex items-center gap-1" onClick={()=>{setArtwork(null); setSavedQuote(null)}}><Trash2 className="w-3.5 h-3.5"/>Remove</button>
              </div>
            )}

            {warnings.length > 0 && (
              <div className="mt-3 nz-glass rounded-2xl p-3 border border-yellow-500/30 bg-yellow-500/5">
                <div className="text-xs text-yellow-300 font-medium">Print Quality Check</div>
                <ul className="text-xs text-yellow-200/80 mt-1 list-disc pl-4">
                  {warnings.map((w,i)=>(<li key={i}>{w}</li>))}
                </ul>
              </div>
            )}

            <input type="file" ref={fileRef} accept="image/png,image/jpeg,image/svg+xml,image/webp" className="hidden" onChange={e=>onFile(e.target.files?.[0])}/>
          </div>

          {/* Right: Options + Price */}
          <div className="lg:col-span-5 space-y-4">
            {/* Product */}
            <div className="nz-card p-5">
              <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Product</div>
              <div className="grid grid-cols-3 gap-2">
                {Object.values(PRODUCTS).map(p => (
                  <button key={p.id} onClick={()=>setProductId(p.id)} className={`rounded-xl px-2 py-3 text-sm transition border ${productId===p.id ? 'border-[#ff8b3d] bg-[#ff6b1a]/10 text-white' : 'border-white/10 bg-white/5 text-white/70 hover:bg-white/8'}`}>
                    <div className="font-medium">{p.name.split(' ').slice(-1)[0]}</div>
                    <div className="text-[10px] text-white/50">from ${p.basePrice}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Color */}
            <div className="nz-card p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="text-xs uppercase tracking-widest text-white/50">Garment Color</div>
                <div className="text-xs text-white/60">{color.name}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                {product.colors.map(c => (
                  <button key={c.id} onClick={()=>setColorId(c.id)} className={`w-9 h-9 rounded-full border-2 transition ${colorId===c.id ? 'border-[#ff8b3d] scale-110' : 'border-white/20'}`} style={{background:c.hex}} title={c.name} />
                ))}
              </div>
            </div>

            {/* Grid options */}
            <div className="grid grid-cols-2 gap-4">
              <div className="nz-card p-4">
                <div className="text-xs uppercase tracking-widest text-white/50 mb-2">Size</div>
                <select value={size} onChange={e=>setSize(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#ff8b3d]">
                  {product.sizes.map(s => (<option key={s} value={s}>{s}</option>))}
                </select>
              </div>
              <div className="nz-card p-4">
                <div className="text-xs uppercase tracking-widest text-white/50 mb-2">Print Location</div>
                <select value={location} onChange={e=>setLocation(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#ff8b3d]">
                  {product.printLocations.map(s => (<option key={s} value={s}>{s}</option>))}
                </select>
              </div>
              <div className="nz-card p-4">
                <div className="text-xs uppercase tracking-widest text-white/50 mb-2">Print Size</div>
                <select value={printSize} onChange={e=>setPrintSize(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#ff8b3d]">
                  {PRINT_SIZES.map(s => (<option key={s.id} value={s.id}>{s.label}</option>))}
                </select>
              </div>
              <div className="nz-card p-4">
                <div className="text-xs uppercase tracking-widest text-white/50 mb-2">Quantity</div>
                <input type="number" min="1" value={quantity} onChange={e=>setQuantity(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#ff8b3d]"/>
              </div>
            </div>

            {/* Toggles */}
            <div className="nz-card p-5 space-y-3">
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <div className="text-sm font-medium inline-flex items-center gap-2"><Zap className="w-4 h-4 text-[#ff8b3d]"/>Rush order</div>
                  <div className="text-xs text-white/50">2–3 business days · +30%</div>
                </div>
                <input type="checkbox" checked={rush} onChange={e=>setRush(e.target.checked)} className="w-9 h-5 accent-[#ff6b1a]"/>
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <div className="text-sm font-medium inline-flex items-center gap-2"><Truck className="w-4 h-4 text-[#ff8b3d]"/>Local pickup</div>
                  <div className="text-xs text-white/50">Free · St. Louis, MO</div>
                </div>
                <input type="checkbox" checked={pickup} onChange={e=>setPickup(e.target.checked)} className="w-9 h-5 accent-[#ff6b1a]"/>
              </label>
            </div>

            {/* Live price */}
            <motion.div layout className="nz-card p-5 relative overflow-hidden">
              <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full" style={{background:'radial-gradient(circle,#ff6b1a55,transparent 70%)'}}/>
              <div className="flex items-center gap-2 text-xs text-white/60"><Sparkles className="w-3.5 h-3.5 text-[#ff8b3d]"/> AI Price Calculator · live</div>
              <div className="mt-3 flex items-end justify-between">
                <div>
                  <div className="text-4xl md:text-5xl font-semibold nz-orange-text">${quote.total.toFixed(2)}</div>
                  <div className="text-xs text-white/50 mt-1">${quote.unitPrice.toFixed(2)} each · {quote.turnaround}</div>
                </div>
                <div className="text-right text-xs text-white/60">
                  <div>Subtotal ${quote.subtotal.toFixed(2)}</div>
                  <div>Shipping ${quote.shipping.toFixed(2)}</div>
                  {quote.discountPct > 0 && <div className="text-[#ff8b3d]">-{Math.round(quote.discountPct*100)}% qty discount</div>}
                </div>
              </div>
              <button onClick={saveQuote} disabled={saving} className="mt-5 w-full nz-orange-btn py-3 rounded-full inline-flex items-center justify-center gap-2 disabled:opacity-70">
                {saving ? (<><Loader2 className="w-4 h-4 animate-spin"/> Saving…</>) : (<><PackageCheck className="w-4 h-4"/> Save & Get Quote</>)}
              </button>
              <div className="text-[11px] text-white/40 text-center mt-2">No account required. We'll generate a shareable quote code.</div>
            </motion.div>
          </div>
        </div>
      </div>

      {/* Saved quote modal */}
      <AnimatePresence>
        {savedQuote && (
          <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 bg-black/70 backdrop-blur-md z-[60] flex items-center justify-center p-5" onClick={()=>setSavedQuote(null)}>
            <motion.div initial={{scale:0.9, y:20, opacity:0}} animate={{scale:1, y:0, opacity:1}} exit={{scale:0.95, opacity:0}} className="nz-card max-w-md w-full p-8 relative overflow-hidden" onClick={e=>e.stopPropagation()}>
              <div className="nz-orb" style={{width:200,height:200,background:'#ff6b1a',opacity:0.35,top:-60,right:-60}}/>
              <div className="relative">
                <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4" style={{background:'linear-gradient(135deg,#ff6b1a,#ff8b3d)'}}>
                  <Check className="w-7 h-7 text-black"/>
                </div>
                <div className="text-2xl font-semibold nz-text-gradient">Quote saved!</div>
                <div className="text-white/60 text-sm mt-1">Your design is locked in. Share this code with our team.</div>
                <div className="mt-5 nz-glass rounded-xl p-4 text-center">
                  <div className="text-xs uppercase tracking-widest text-white/50">Quote code</div>
                  <div className="text-3xl font-semibold nz-orange-text mt-1">{savedQuote.code}</div>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                  <div className="nz-glass rounded-xl p-3"><div className="text-white/50 text-xs">Total</div><div className="font-semibold">${savedQuote.quote?.total?.toFixed(2)}</div></div>
                  <div className="nz-glass rounded-xl p-3"><div className="text-white/50 text-xs">Turnaround</div><div className="font-semibold">{savedQuote.quote?.turnaround}</div></div>
                </div>
                <div className="mt-6 flex gap-2">
                  <button className="nz-orange-btn flex-1 py-2.5 rounded-full text-sm" onClick={()=>setSavedQuote(null)}>Keep designing</button>
                  <Link href="/" className="nz-ghost-btn flex-1 py-2.5 rounded-full text-sm text-center">Back to home</Link>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
