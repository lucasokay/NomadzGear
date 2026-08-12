'use client'
import { useState, useEffect, useRef, useMemo } from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { Upload, Loader2, Check, ShoppingBag, Grid, LayoutGrid, X, Ruler, AlertTriangle, Lock, Unlock, RotateCcw } from 'lucide-react'
import NzNav from '@/components/nz/nav'
import { TRANSFER_SIZES, GANG_SHEETS, priceTransfer, priceGangSheet, priceTransferWithConfig, priceGangSheetWithConfig } from '@/lib/transfers'
import { useCart } from '@/lib/cart'

const ACCEPT = 'image/png,image/svg+xml,image/jpeg,image/webp'
const MAX_MB = 100

// Convert File → dataURL (used for the local preview only). The Cloudinary URL is what we ship in the cart.
async function fileToDataUrl(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file) })
}
async function uploadHd(dataUrl) {
  const r = await fetch('/api/upload-mockup', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ dataUrl }) })
  if (!r.ok) throw new Error((await r.json()).error || 'Upload failed')
  return await r.json()
}

export default function TransfersPage() {
  const [tab, setTab] = useState('individual') // 'individual' | 'gang'
  return (
    <div className="min-h-screen nz-ambient text-white">
      <NzNav/>
      <section className="pt-28 md:pt-32 pb-6 relative">
        <div className="mx-auto max-w-7xl px-5">
          <div className="text-center mb-6">
            <div className="text-xs uppercase tracking-[0.28em] text-[#A52443] mb-2">DTF Transfer Sheets</div>
            <h1 className="text-4xl md:text-5xl font-semibold">Print-ready DTF Transfers</h1>
            <p className="text-white/60 mt-2 max-w-xl mx-auto text-sm">Upload your artwork, choose a size and quantity, and we&apos;ll press it onto a premium DTF transfer. Perfect for iron-on application at home or in your shop.</p>
          </div>
          <div className="inline-flex mx-auto p-1 rounded-full bg-white/5 border border-white/10 w-full max-w-md items-center">
            {[['individual','Individual Transfers',Grid],['gang','Gang Sheet Builder',LayoutGrid]].map(([id,label,Icon]) => (
              <button key={id} onClick={()=>setTab(id)} className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-full text-xs md:text-sm font-semibold uppercase tracking-widest transition ${tab===id?'bg-gradient-to-r from-[#7A1028] to-[#A52443] text-white shadow-lg':'text-white/60 hover:text-white'}`}>
                <Icon className="w-4 h-4"/>{label}
              </button>
            ))}
          </div>
        </div>
      </section>
      <section className="pb-24">
        <div className="mx-auto max-w-7xl px-5">
          {tab === 'individual' ? <IndividualTransfer/> : <GangSheetBuilder/>}
        </div>
      </section>
    </div>
  )
}

// ============================================================
// INDIVIDUAL TRANSFER PANEL
// Upload → pick size → pick qty → add to cart
// ============================================================
function IndividualTransfer() {
  const { add: addToCart } = useCart()
  // Item 12 · Hydrate live pricing from the admin manager. Falls back to hardcoded defaults.
  const [livePricing, setLivePricing] = useState(null)
  useEffect(() => {
    fetch('/api/transfer-pricing', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(j => { if (j && Array.isArray(j.transfers) && j.transfers.length) setLivePricing(j) })
      .catch(() => {})
  }, [])
  const sizes = livePricing?.transfers?.length ? livePricing.transfers : TRANSFER_SIZES
  const [artwork, setArtwork] = useState(null) // { url, filename, mime, bytes, previewDataUrl }
  const [uploading, setUploading] = useState(false)
  const [err, setErr] = useState('')
  const [sizeId, setSizeId] = useState(TRANSFER_SIZES[0].id)
  const [qty, setQty] = useState(10)
  const [notes, setNotes] = useState('')
  const [added, setAdded] = useState(false)

  const size = useMemo(() => sizes.find(s => s.id === sizeId) || sizes[0], [sizeId, sizes])
  const priceInfo = useMemo(() => priceTransferWithConfig(livePricing || { transfers: TRANSFER_SIZES }, size?.id || sizeId, qty), [sizeId, qty, livePricing, size])

  const onFile = async (f) => {
    if (!f) return
    setErr('')
    if (f.size > MAX_MB * 1024 * 1024) return setErr(`File too large (max ${MAX_MB}MB).`)
    if (!ACCEPT.includes(f.type) && !f.name.toLowerCase().endsWith('.svg')) return setErr('Unsupported format. Use PNG, SVG, JPG or WEBP.')
    setUploading(true)
    try {
      const previewDataUrl = await fileToDataUrl(f)
      const up = await uploadHd(previewDataUrl)
      setArtwork({ url: up.url, publicId: up.publicId, filename: f.name, mime: f.type, bytes: f.size, previewDataUrl })
    } catch (e) { setErr(e.message) }
    finally { setUploading(false) }
  }

  const onAdd = () => {
    if (!artwork) return setErr('Please upload your design first.')
    if (priceInfo.error) return setErr(priceInfo.error)
    // Reuse the existing cart schema — transfer items are flagged with transferMode='individual'.
    const cartItem = {
      productId: 'transfer',
      productName: `DTF Transfer · ${size.label}`,
      transferMode: 'individual',
      transferSize: size.label,
      transferSizeId: sizeId,
      transferDims: size.dims,
      quantity: qty,
      pickup: false,
      rush: false,
      quote: { total: priceInfo.total, unitPrice: priceInfo.unit, subtotal: priceInfo.total },
      // Preserve HD Cloudinary URL for admin production download + a small preview for the cart thumbnail.
      uploadedMockups: [{ ...artwork, confirmedAt: new Date().toISOString() }],
      uploadNotes: notes || null,
    }
    addToCart(cartItem)
    setAdded(true); setTimeout(()=>setAdded(false), 2200)
  }

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      {/* Left: upload + preview */}
      <div className="nz-card p-6">
        <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Your artwork</div>
        {!artwork ? (
          <label className="block relative rounded-2xl border-2 border-dashed border-white/15 hover:border-[#A52443] bg-black/20 p-10 text-center cursor-pointer transition">
            {uploading ? (
              <div className="inline-flex items-center gap-2 text-white/70"><Loader2 className="w-5 h-5 animate-spin"/>Uploading HD file…</div>
            ) : (
              <div>
                <Upload className="w-10 h-10 mx-auto text-[#A52443] mb-2"/>
                <div className="text-lg font-semibold text-white">Upload your design</div>
                <div className="text-xs text-white/50 mt-1">PNG · SVG · JPG · WEBP · Max {MAX_MB}MB · Transparent PNG recommended for DTF</div>
              </div>
            )}
            <input type="file" accept={ACCEPT} className="absolute inset-0 opacity-0 cursor-pointer" disabled={uploading} onChange={e=>onFile(e.target.files?.[0])}/>
          </label>
        ) : (
          <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[repeating-conic-gradient(rgba(255,255,255,0.03)_0%_25%,transparent_0%_50%)] bg-[length:24px_24px] flex items-center justify-center min-h-[280px]">
            <img src={artwork.previewDataUrl || artwork.url} alt="artwork" className="max-w-full max-h-[400px] object-contain"/>
            <button onClick={()=>{ setArtwork(null); setErr('') }} className="absolute top-2 right-2 nz-ghost-btn rounded-full p-1.5" aria-label="remove"><X className="w-3.5 h-3.5"/></button>
            <div className="absolute bottom-0 inset-x-0 bg-black/60 px-3 py-1.5 text-[11px] text-white/80 flex items-center justify-between">
              <span className="truncate">{artwork.filename}</span>
              <span className="text-white/50 ml-2 flex-shrink-0">{Math.round(artwork.bytes/1024)} KB</span>
            </div>
          </div>
        )}
        {err && <div className="mt-2 text-xs text-red-400 flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5"/>{err}</div>}
      </div>
      {/* Right: size + qty + price */}
      <div className="nz-card p-6 flex flex-col">
        <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Transfer size</div>
        <div className="grid grid-cols-2 gap-2 mb-4">
          {sizes.map(s => (
            <button key={s.id} onClick={()=>setSizeId(s.id)} className={`text-left p-2.5 rounded-xl border transition ${sizeId===s.id?'border-[#A52443] bg-[#7A1028]/15':'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'}`}>
              <div className="text-[11px] font-semibold">{s.label}</div>
              <div className="text-[10px] text-white/50 mt-0.5">from ${s.tiers?.[Object.keys(s.tiers || {})[0]] ?? '—'}</div>
            </button>
          ))}
        </div>

        <div className="text-xs uppercase tracking-widest text-white/50 mb-2">Quantity</div>
        <div className="flex items-center gap-2 mb-3">
          <button onClick={()=>setQty(q=>Math.max(1, (Number(q)||0)-1))} className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/10">−</button>
          <input
            type="number" min={1}
            value={qty}
            onChange={e => {
              const v = e.target.value
              if (v === '') { setQty(''); return }
              const n = parseInt(v, 10)
              if (Number.isFinite(n) && n >= 0) setQty(n)
            }}
            onBlur={() => {
              const n = typeof qty === 'number' ? qty : parseInt(qty, 10)
              setQty(Number.isFinite(n) && n >= 1 ? n : 1)
            }}
            className="w-24 bg-white/5 border border-white/10 rounded-lg text-center py-2 outline-none focus:border-[#A52443]"
          />
          <button onClick={()=>setQty(q=>(Number(q)||0)+1)} className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/10">+</button>
          <div className="ml-auto flex gap-1">
            {[1,5,10,25,50].map(preset => (
              <button key={preset} onClick={()=>setQty(preset)} className={`text-[10px] px-2 py-1 rounded-md ${qty===preset?'bg-[#A52443] text-white':'bg-white/5 hover:bg-white/10 text-white/70'}`}>{preset}</button>
            ))}
          </div>
        </div>

        <textarea rows={2} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Notes for the print team (optional)…" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs outline-none focus:border-[#A52443] mb-4"/>

        <div className="mt-auto pt-3 border-t border-white/5">
          <div className="flex items-baseline justify-between">
            <div className="text-[11px] uppercase tracking-widest text-white/50">Total</div>
            <div className="text-3xl font-semibold nz-orange-text">${(priceInfo.total || 0).toFixed(2)}</div>
          </div>
          <div className="text-[11px] text-white/50 mt-0.5">${(priceInfo.unit || 0).toFixed(2)} per transfer · {qty} × {size?.label.split(' · ')[1]}</div>
          <button onClick={onAdd} disabled={!artwork} className="mt-4 w-full nz-orange-btn py-3 rounded-full inline-flex items-center justify-center gap-2 disabled:opacity-50">
            {added ? <><Check className="w-4 h-4"/>Added to cart!</> : <><ShoppingBag className="w-4 h-4"/>Add to cart · ${(priceInfo.total || 0).toFixed(2)}</>}
          </button>
          <Link href="/checkout" className="mt-2 block text-center text-xs text-[#A52443] hover:underline">or go to checkout →</Link>
        </div>
      </div>
    </div>
  )
}

// ============================================================
// GANG SHEET BUILDER — mini-editor
// Fixed 13" width sheet. Upload multiple designs, drag/resize on the sheet.
// Warns when designs bleed past the printable area.
// ============================================================
function GangSheetBuilder() {
  const { add: addToCart } = useCart()
  // Item 12 · Hydrate live pricing from admin manager.
  const [liveSheets, setLiveSheets] = useState(null)
  useEffect(() => {
    fetch('/api/transfer-pricing', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(j => { if (j && Array.isArray(j.gangSheets) && j.gangSheets.length) setLiveSheets(j) })
      .catch(() => {})
  }, [])
  const sheets = liveSheets?.gangSheets?.length ? liveSheets.gangSheets : GANG_SHEETS
  const [sheetId, setSheetId] = useState(GANG_SHEETS[0].id)
  const [designs, setDesigns] = useState([]) // { id, url, filename, natW, natH, x, y, wIn, hIn, rotation }
  const [activeId, setActiveId] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [err, setErr] = useState('')
  const [notes, setNotes] = useState('')
  const [added, setAdded] = useState(false)
  const svgRef = useRef(null)
  const dragRef = useRef({ mode: null, id: null, startX: 0, startY: 0, orig: null })

  const sheet = useMemo(() => sheets.find(s => s.id === sheetId) || sheets[0], [sheetId, sheets])
  const priceInfo = useMemo(() => priceGangSheetWithConfig(liveSheets || { gangSheets: GANG_SHEETS }, sheet?.id || sheetId), [sheetId, liveSheets, sheet])
  // Canvas → SVG coord: 1 inch = 40 SVG units (so 13"×60" = 520×2400)
  const IN_TO_PX = 40
  const sheetW = sheet.dims[0] * IN_TO_PX
  const sheetH = sheet.dims[1] * IN_TO_PX
  const safeMargin = 0.25 * IN_TO_PX // 0.25" bleed safety

  const anyOutOfBounds = designs.some(d => {
    const halfW = (d.wIn * IN_TO_PX) / 2, halfH = (d.hIn * IN_TO_PX) / 2
    return (d.x - halfW < safeMargin) || (d.y - halfH < safeMargin) || (d.x + halfW > sheetW - safeMargin) || (d.y + halfH > sheetH - safeMargin)
  })

  const onFiles = async (files) => {
    setErr('')
    for (const f of files) {
      if (f.size > MAX_MB * 1024 * 1024) { setErr(`${f.name}: too large (max ${MAX_MB}MB)`); continue }
      setUploading(true)
      try {
        const previewDataUrl = await fileToDataUrl(f)
        const up = await uploadHd(previewDataUrl)
        // Load natural dims
        const nat = await new Promise((res) => { const img = new Image(); img.onload = () => res({ w: img.width, h: img.height }); img.onerror = () => res({ w: 400, h: 400 }); img.src = previewDataUrl })
        // Default place at center, sized 4" wide (respect aspect)
        const wIn = 4
        const hIn = +(wIn * (nat.h / nat.w)).toFixed(2)
        setDesigns(prev => [...prev, {
          id: crypto.randomUUID(),
          url: up.url, publicId: up.publicId, previewDataUrl, filename: f.name, natW: nat.w, natH: nat.h,
          x: sheetW / 2, y: sheetH / 2, wIn, hIn, rotation: 0,
          // Default to FREE so width and height can be entered independently (e.g. 22x60).
          // Customers can flip the lock back on from the right-side panel whenever they want.
          aspectLocked: false,
        }])
      } catch (e) { setErr(e.message) }
      finally { setUploading(false) }
    }
  }

  const svgPoint = (clientX, clientY) => {
    const svg = svgRef.current
    if (!svg) return { x: 0, y: 0 }
    const rect = svg.getBoundingClientRect()
    const scaleX = sheetW / rect.width
    const scaleY = sheetH / rect.height
    return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY }
  }
  const onPointerDown = (e, d, mode = 'move') => {
    e.stopPropagation(); e.preventDefault()
    setActiveId(d.id)
    const { x, y } = svgPoint(e.clientX, e.clientY)
    dragRef.current = { mode, id: d.id, startX: x, startY: y, orig: { x: d.x, y: d.y, wIn: d.wIn, hIn: d.hIn, rotation: d.rotation } }
    const onMove = (ev) => {
      const { x: nx, y: ny } = svgPoint(ev.clientX, ev.clientY)
      const dx = nx - dragRef.current.startX, dy = ny - dragRef.current.startY
      setDesigns(prev => prev.map(item => {
        if (item.id !== d.id) return item
        if (dragRef.current.mode === 'move') return { ...item, x: dragRef.current.orig.x + dx, y: dragRef.current.orig.y + dy }
        if (dragRef.current.mode === 'scale') {
          const distStart = Math.hypot(dragRef.current.startX - dragRef.current.orig.x, dragRef.current.startY - dragRef.current.orig.y)
          const distNow = Math.hypot(nx - dragRef.current.orig.x, ny - dragRef.current.orig.y)
          const factor = Math.max(0.2, Math.min(4, distNow / Math.max(1, distStart)))
          if (item.aspectLocked === false) {
            // Independent axis scaling — use x/y component ratios
            const dxRatio = Math.max(0.2, Math.min(4, Math.abs(nx - dragRef.current.orig.x) / Math.max(1, Math.abs(dragRef.current.startX - dragRef.current.orig.x))))
            const dyRatio = Math.max(0.2, Math.min(4, Math.abs(ny - dragRef.current.orig.y) / Math.max(1, Math.abs(dragRef.current.startY - dragRef.current.orig.y))))
            return { ...item, wIn: Math.max(0.5, +(dragRef.current.orig.wIn * dxRatio).toFixed(2)), hIn: Math.max(0.5, +(dragRef.current.orig.hIn * dyRatio).toFixed(2)) }
          }
          return { ...item, wIn: Math.max(0.5, +(dragRef.current.orig.wIn * factor).toFixed(2)), hIn: Math.max(0.5, +(dragRef.current.orig.hIn * factor).toFixed(2)) }
        }
        return item
      }))
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const removeActive = () => {
    if (!activeId) return
    setDesigns(prev => prev.filter(d => d.id !== activeId))
    setActiveId(null)
  }
  const duplicateActive = () => {
    const d = designs.find(x => x.id === activeId); if (!d) return
    setDesigns(prev => [...prev, { ...d, id: crypto.randomUUID(), x: d.x + 40, y: d.y + 40 }])
  }

  // Physical dimension helpers — source of truth is inches. 300 DPI is the print resolution
  // target used both for the low-resolution warning and for downstream export planning.
  const PRINT_DPI = 300
  const activeDesign = designs.find(d => d.id === activeId) || null
  const setActiveWIn = (val) => {
    const w = Math.max(0.25, Math.min(sheet.dims[0] - 0.5, Number(val) || 0.25))
    setDesigns(prev => prev.map(d => {
      if (d.id !== activeId) return d
      if (d.aspectLocked !== false && d.natW > 0 && d.natH > 0) {
        const ratio = d.natH / d.natW
        return { ...d, wIn: +w.toFixed(2), hIn: +(w * ratio).toFixed(2) }
      }
      return { ...d, wIn: +w.toFixed(2) }
    }))
  }
  const setActiveHIn = (val) => {
    const h = Math.max(0.25, Math.min(sheet.dims[1] - 0.5, Number(val) || 0.25))
    setDesigns(prev => prev.map(d => {
      if (d.id !== activeId) return d
      if (d.aspectLocked !== false && d.natW > 0 && d.natH > 0) {
        const ratio = d.natW / d.natH
        return { ...d, hIn: +h.toFixed(2), wIn: +(h * ratio).toFixed(2) }
      }
      return { ...d, hIn: +h.toFixed(2) }
    }))
  }
  const toggleAspectLock = () => {
    setDesigns(prev => prev.map(d => d.id === activeId ? { ...d, aspectLocked: d.aspectLocked === false ? true : false } : d))
  }
  const resetDimensions = () => {
    setDesigns(prev => prev.map(d => {
      if (d.id !== activeId) return d
      const wIn = 4
      const hIn = +(wIn * (d.natH / Math.max(1, d.natW))).toFixed(2)
      return { ...d, wIn, hIn, rotation: 0 }
    }))
  }
  const lowResActive = activeDesign && activeDesign.natW > 0
    ? (activeDesign.natW < activeDesign.wIn * PRINT_DPI * 0.75 || activeDesign.natH < activeDesign.hIn * PRINT_DPI * 0.75)
    : false
  const effectiveDpiActive = activeDesign && activeDesign.wIn > 0
    ? Math.min(
        Math.round((activeDesign.natW || 0) / activeDesign.wIn),
        Math.round((activeDesign.natH || 0) / Math.max(0.01, activeDesign.hIn)),
      )
    : 0

  const onAdd = () => {
    if (designs.length === 0) return setErr('Add at least one design to the sheet.')
    if (priceInfo.error) return setErr(priceInfo.error)
    // Persist each design with its dimensions + placement so admin can regenerate the exact layout.
    const cartItem = {
      productId: 'transfer-gang',
      productName: `DTF Gang Sheet · ${sheet.label}`,
      transferMode: 'gang',
      transferSize: sheet.label,
      transferSizeId: sheetId,
      transferDims: sheet.dims,
      quantity: 1,
      pickup: false,
      rush: false,
      quote: { total: priceInfo.total, unitPrice: priceInfo.total, subtotal: priceInfo.total },
      uploadedMockups: designs.map(d => ({
        url: d.url, publicId: d.publicId, filename: d.filename, mime: 'image/png', bytes: 0,
        // Placement metadata — inches from top-left of the sheet, plus size + rotation.
        // Print target: 300 DPI. Source natural size in px lets the print team detect
        // low-resolution artwork before running the job.
        placement: {
          x_in: +(d.x / IN_TO_PX).toFixed(3), y_in: +(d.y / IN_TO_PX).toFixed(3),
          w_in: d.wIn, h_in: d.hIn, rotation: d.rotation,
          print_dpi: 300,
          natural_w_px: d.natW || 0, natural_h_px: d.natH || 0,
          effective_dpi: (d.wIn > 0 && d.hIn > 0)
            ? Math.min(Math.round((d.natW || 0) / d.wIn), Math.round((d.natH || 0) / d.hIn))
            : 0,
          aspect_locked: d.aspectLocked !== false,
        },
        confirmedAt: new Date().toISOString(),
      })),
      uploadNotes: notes || null,
      gangSheetWarning: anyOutOfBounds ? 'One or more designs extend outside the printable area.' : null,
    }
    addToCart(cartItem)
    setAdded(true); setTimeout(()=>setAdded(false), 2200)
  }

  return (
    <div className="grid lg:grid-cols-[1fr_360px] gap-6">
      {/* Left: sheet canvas */}
      <div className="nz-card p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <div className="text-xs uppercase tracking-widest text-white/50">Sheet</div>
            <div className="text-lg font-semibold inline-flex items-center gap-2"><Ruler className="w-4 h-4 text-[#A52443]"/>{sheet.label}</div>
          </div>
          <div className="flex items-center gap-1.5">
            <button disabled={!activeId} onClick={duplicateActive} className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs disabled:opacity-40">Duplicate</button>
            <button disabled={!activeId} onClick={removeActive} className="text-red-400/80 hover:text-red-400 px-3 py-1.5 rounded-full text-xs disabled:opacity-40">Delete</button>
          </div>
        </div>
        {/* Visually fit the sheet into the available viewport regardless of size.
            The SVG viewBox stays in real inch × IN_TO_PX coordinates so drag, resize,
            physical dimensions and export coordinates are untouched — only the on-
            screen width/height attributes change. */}
        <div className="rounded-xl overflow-hidden bg-[#050505] border border-white/5 flex items-center justify-center" style={{ maxHeight: 640, minHeight: 320 }}>
          <div style={{ padding: 16 }}>
            {(() => {
              const MAX_VIEW_W = 540 // px available in the middle column at desktop widths
              const MAX_VIEW_H = 600 // px — leaves room for the 16px padding above/below
              const fitPxPerIn = Math.min(MAX_VIEW_W / sheet.dims[0], MAX_VIEW_H / sheet.dims[1])
              const displayW = sheet.dims[0] * fitPxPerIn
              const displayH = sheet.dims[1] * fitPxPerIn
              return (
                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${sheetW} ${sheetH}`}
                  width={displayW}
                  height={displayH}
                  preserveAspectRatio="xMidYMid meet"
                  style={{ background: '#f4f4f6', touchAction: 'none' }}
                  onClick={() => setActiveId(null)}
                >
              {/* Safe printable area */}
              <rect x={safeMargin} y={safeMargin} width={sheetW - safeMargin*2} height={sheetH - safeMargin*2} fill="none" stroke="rgba(122,16,40,0.65)" strokeWidth="1" strokeDasharray="8 6"/>
              {/* Ruler labels every 6 inches */}
              {Array.from({ length: Math.ceil(sheet.dims[1] / 6) + 1 }).map((_, i) => (
                <g key={i}>
                  <line x1={0} x2={sheetW} y1={i * 6 * IN_TO_PX} y2={i * 6 * IN_TO_PX} stroke="rgba(0,0,0,0.05)" strokeWidth="1"/>
                  <text x={4} y={i * 6 * IN_TO_PX + 12} fill="rgba(0,0,0,0.35)" fontSize="10" fontFamily="Inter">{i * 6}&quot;</text>
                </g>
              ))}
              {/* Designs */}
              {designs.map(d => {
                const w = d.wIn * IN_TO_PX
                const h = d.hIn * IN_TO_PX
                const isActive = d.id === activeId
                const outX = (d.x - w/2 < safeMargin) || (d.x + w/2 > sheetW - safeMargin)
                const outY = (d.y - h/2 < safeMargin) || (d.y + h/2 > sheetH - safeMargin)
                const out = outX || outY
                return (
                  <g key={d.id} transform={`rotate(${d.rotation} ${d.x} ${d.y})`}>
                    <image href={d.previewDataUrl || d.url} x={d.x - w/2} y={d.y - h/2} width={w} height={h} preserveAspectRatio="xMidYMid meet" onPointerDown={(e)=>onPointerDown(e, d, 'move')} style={{ cursor: 'grab' }}/>
                    {isActive && (
                      <>
                        <rect x={d.x - w/2} y={d.y - h/2} width={w} height={h} fill="none" stroke={out ? '#dc2626' : '#7A1028'} strokeWidth="2" pointerEvents="none"/>
                        <circle cx={d.x + w/2} cy={d.y + h/2} r={7} fill="#fff" stroke="#7A1028" strokeWidth="2" onPointerDown={(e)=>onPointerDown(e, d, 'scale')} style={{ cursor: 'nwse-resize' }}/>
                      </>
                    )}
                  </g>
                )
              })}
                </svg>
              )
            })()}
          </div>
        </div>
        {anyOutOfBounds && (
          <div className="mt-3 text-[11px] text-amber-300 flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5"/>One or more designs extend past the printable safety line. Please reposition or shrink them.</div>
        )}
      </div>

      {/* Right: sidebar */}
      <div className="space-y-4">
        <div className="nz-card p-5">
          <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Sheet size (13&quot; wide)</div>
          <div className="space-y-1.5">
            {sheets.map(s => (
              <button key={s.id} onClick={()=>setSheetId(s.id)} className={`w-full flex items-center justify-between p-2.5 rounded-xl border transition ${sheetId===s.id?'border-[#A52443] bg-[#7A1028]/15':'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'}`}>
                <span className="text-xs font-medium">{s.label}</span>
                <span className="text-[#A52443] font-semibold text-sm">${s.price}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="nz-card p-5">
          <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Designs ({designs.length})</div>
          <label className="block relative rounded-xl border-2 border-dashed border-white/15 hover:border-[#A52443] bg-black/20 p-3 text-center cursor-pointer transition mb-2">
            {uploading ? <span className="text-white/60 text-xs inline-flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin"/>Uploading…</span> : (
              <span className="text-xs text-[#A52443] font-semibold">+ Add design (PNG · SVG · JPG · WEBP)</span>
            )}
            <input type="file" multiple accept={ACCEPT} className="absolute inset-0 opacity-0 cursor-pointer" disabled={uploading} onChange={e=>onFiles(Array.from(e.target.files || []))}/>
          </label>
          {designs.length > 0 && (
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {designs.map(d => (
                <button key={d.id} onClick={()=>setActiveId(d.id)} className={`w-full flex items-center gap-2 p-1.5 rounded border ${activeId===d.id?'border-[#A52443] bg-[#7A1028]/15':'border-white/5 bg-white/[0.03]'}`}>
                  <img src={d.previewDataUrl || d.url} className="w-9 h-9 rounded object-contain bg-black/30"/>
                  <div className="flex-1 min-w-0 text-left">
                    <div className="text-[11px] truncate">{d.filename}</div>
                    <div className="text-[9px] text-white/50">{d.wIn.toFixed(1)}&quot;×{d.hIn.toFixed(1)}&quot;</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
        {activeDesign && (
          <div className="nz-card p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="text-xs uppercase tracking-widest text-white/50">Selected Design</div>
              <button type="button" onClick={resetDimensions} title="Reset to default size" className="text-[10px] text-white/60 hover:text-white inline-flex items-center gap-1"><RotateCcw className="w-3 h-3"/>Reset</button>
            </div>
            <div className="text-[11px] text-white/70 mb-3 truncate">{activeDesign.filename}</div>

            <div className="grid grid-cols-2 gap-2 mb-3">
              <label className="block">
                <span className="text-[10px] uppercase tracking-widest text-white/50">Width (in)</span>
                <input
                  type="number" step="0.05" min="0.25" max={sheet.dims[0] - 0.5}
                  value={activeDesign.wIn}
                  onChange={e => setActiveWIn(e.target.value)}
                  className="mt-1 w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-[#A52443]"
                />
              </label>
              <label className="block">
                <span className="text-[10px] uppercase tracking-widest text-white/50">Height (in)</span>
                <input
                  type="number" step="0.05" min="0.25" max={sheet.dims[1] - 0.5}
                  value={activeDesign.hIn}
                  onChange={e => setActiveHIn(e.target.value)}
                  className="mt-1 w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-[#A52443]"
                />
              </label>
            </div>

            <button
              type="button" onClick={toggleAspectLock}
              className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-[11px] font-medium border transition mb-3 ${activeDesign.aspectLocked === false ? 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10' : 'bg-[#7A1028]/15 border-[#A52443]/60 text-[#F3D9DF]'}`}
              title={activeDesign.aspectLocked === false ? 'Aspect ratio unlocked — width & height scale independently' : 'Aspect ratio locked — width & height stay proportional to the original image'}
            >
              {activeDesign.aspectLocked === false ? <Unlock className="w-3 h-3"/> : <Lock className="w-3 h-3"/>}
              {activeDesign.aspectLocked === false ? 'Aspect ratio: Free' : 'Aspect ratio: Locked'}
            </button>

            <div className="grid grid-cols-2 gap-2 text-[10px] text-white/50 mb-2">
              <div>
                <div className="uppercase tracking-widest">Source</div>
                <div className="text-white/70 text-[11px]">{activeDesign.natW} × {activeDesign.natH}px</div>
              </div>
              <div>
                <div className="uppercase tracking-widest">Effective DPI</div>
                <div className={`text-[11px] ${effectiveDpiActive >= 300 ? 'text-emerald-300' : effectiveDpiActive >= 225 ? 'text-amber-300' : 'text-red-300'}`}>
                  {effectiveDpiActive} DPI
                </div>
              </div>
            </div>

            {lowResActive && (
              <div className="mt-2 rounded-lg border border-amber-400/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                <div className="flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0"/>
                  <div>
                    <div className="font-semibold mb-0.5">Low print resolution</div>
                    This image is smaller than 300 DPI at the chosen size. Print quality may be soft or pixelated. Upload a higher-resolution file or shrink the design for a sharper print.
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
        <div className="nz-card p-5">
          <textarea rows={2} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Notes for the print team (optional)…" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs outline-none focus:border-[#A52443] mb-3"/>
          {err && <div className="mb-2 text-xs text-red-400 flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5"/>{err}</div>}
          <div className="flex items-baseline justify-between">
            <div className="text-[11px] uppercase tracking-widest text-white/50">Total</div>
            <div className="text-3xl font-semibold nz-orange-text">${(priceInfo.total || 0).toFixed(2)}</div>
          </div>
          <button onClick={onAdd} disabled={designs.length===0} className="mt-3 w-full nz-orange-btn py-3 rounded-full inline-flex items-center justify-center gap-2 disabled:opacity-50">
            {added ? <><Check className="w-4 h-4"/>Added to cart!</> : <><ShoppingBag className="w-4 h-4"/>Add gang sheet · ${(priceInfo.total || 0).toFixed(2)}</>}
          </button>
        </div>
      </div>
    </div>
  )
}
