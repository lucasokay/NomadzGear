'use client'
export const dynamic = 'force-dynamic'
import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Link from 'next/link'
import { Upload, RotateCw, Trash2, Move, ZoomIn, ZoomOut, Sparkles, Check, Loader2, MapPin, Zap, Truck, PackageCheck, Plus, Layers, RefreshCw, ShoppingBag, ScanEye, UserCircle2, AlertTriangle, Copy, Eye, EyeOff, ChevronUp, ChevronDown } from 'lucide-react'
import NzNav from '@/components/nz/nav'
import ProductMockup, { MOCKUP_LAYOUT, photoPathFor } from '@/components/nz/product-mockup'
import TryOnModal from '@/components/nz/tryon-modal'
import CustomMockupUpload from '@/components/nz/custom-mockup-upload'
import { PRODUCTS, PRINT_SIZES, calcQuote, mergePricing } from '@/lib/pricing'
import { useCart } from '@/lib/cart'
import { getTotalDesignCount } from '@/lib/design-count'

function useSearchProduct() {
  const [pid, setPid] = useState('tshirt')
  useEffect(() => {
    if (typeof window === 'undefined') return
    const p = new URLSearchParams(window.location.search).get('product')
    if (p && PRODUCTS[p]) setPid(p)
  }, [])
  return [pid, setPid]
}

// Stagger positions so multiple uploaded designs don't overlap.
// Offsets are in normalized placement-area coordinates (0..1 clamped later, unclamped here).
// Pattern: center → left → right → up → down → up-left → up-right → down-left → down-right, then repeats.
const LAYER_OFFSETS = [
  [0.00, 0.00], [-0.18, 0.00], [0.18, 0.00], [0.00, -0.18], [0.00, 0.18],
  [-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14],
]
function newLayer(base, index = 0) {
  const [ox, oy] = LAYER_OFFSETS[index % LAYER_OFFSETS.length]
  return { id: crypto.randomUUID(), x: 0.5 + ox, y: 0.5 + oy, scale: 0.55, rotation: 0, applied: false, visible: true, ...base }
}

// Convert a fetch-able URL (same-origin) into a dataURL so it can be embedded inside an SVG.
async function urlToDataUrl(url) {
  try {
    const r = await fetch(url)
    if (!r.ok) return null
    const blob = await r.blob()
    return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob) })
  } catch { return null }
}

// Render a composite mockup (product photo + layers) to a JPEG dataURL.
// Uses an inlined SVG (all resources as dataURLs) → HTMLImage → canvas pipeline.
async function renderCompositeMockup({ photoUrl, layers, placementFor }) {
  const W = 1000, H = 1240 // 2x native for print-friendly quality
  const photoData = await urlToDataUrl(photoUrl)
  if (!photoData) return null
  const parts = layers.map(l => {
    if (l.visible === false) return ''
    const pl = placementFor(l); if (!pl) return ''
    const filterAttr = l.applied ? ' filter="url(#fp)"' : ''
    return `<g transform="rotate(${l.rotation.toFixed(2)} ${(pl.cx*2).toFixed(1)} ${(pl.cy*2).toFixed(1)})"><image href="${l.dataUrl}" x="${(pl.x*2).toFixed(1)}" y="${(pl.y*2).toFixed(1)}" width="${(pl.w*2).toFixed(1)}" height="${(pl.h*2).toFixed(1)}" preserveAspectRatio="xMidYMid meet"${filterAttr}/></g>`
  }).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs><filter id="fp" x="-4%" y="-4%" width="108%" height="108%" filterUnits="objectBoundingBox" primitiveUnits="objectBoundingBox" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.35 0.42" numOctaves="2" seed="9" stitchTiles="stitch" result="weave"/><feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="3" stitchTiles="stitch" result="microWeave"/><feDisplacementMap in="SourceGraphic" in2="weave" scale="0.012" xChannelSelector="R" yChannelSelector="G" result="warped"/><feDisplacementMap in="warped" in2="microWeave" scale="0.004" xChannelSelector="R" yChannelSelector="G"/></filter></defs><image href="${photoData}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid meet"/>${parts}</svg>`
  const svgBlob = new Blob([svg], { type: 'image/svg+xml' })
  const svgUrl = URL.createObjectURL(svgBlob)
  try {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = svgUrl })
    const cnv = document.createElement('canvas')
    cnv.width = W; cnv.height = H
    const ctx = cnv.getContext('2d')
    ctx.drawImage(img, 0, 0, W, H)
    return cnv.toDataURL('image/jpeg', 0.85)
  } catch { return null }
  finally { URL.revokeObjectURL(svgUrl) }
}

export default function StudioPage() {
  const [productId, setProductId] = useSearchProduct()
  // Dynamic colors from /api/product-colors merged with hardcoded fallback
  const [dynColors, setDynColors] = useState([])
  useEffect(() => {
    fetch('/api/product-colors').then(r => r.ok ? r.json() : { colors: [] }).then(j => {
      setDynColors(Array.isArray(j.colors) ? j.colors : [])
    }).catch(() => setDynColors([]))
  }, [])
  const baseProduct = PRODUCTS[productId]
  // Live pricing config also carries per-product size availability (admin toggles
  // sizes on/off at /admin/pricing so studio never offers e.g. 2XL when the shop
  // doesn't stock it for that shirt).
  const [pricingCfg, setPricingCfg] = useState(null)
  useEffect(() => {
    fetch('/api/pricing', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(j => { if (j) setPricingCfg(j.pricing || {}) })
      .catch(() => {})
  }, [])
  const product = useMemo(() => {
    const hardcoded = baseProduct.colors || []
    const dyn = dynColors.filter(c => c.productId === productId && c.active !== false)
    const existingIds = new Set(hardcoded.map(c => c.id))
    const extras = dyn
      .filter(c => !existingIds.has(c.slug))
      .map(c => ({ id: c.slug, name: c.name, hex: c.hex, frontImageUrl: c.frontImageUrl, backImageUrl: c.backImageUrl }))
    const liveSizes = pricingCfg?.[productId]?.sizes
    return {
      ...baseProduct,
      colors: [...hardcoded, ...extras],
      sizes: Array.isArray(liveSizes) && liveSizes.length ? liveSizes : baseProduct.sizes,
    }
  }, [baseProduct, dynColors, productId, pricingCfg])
  const [colorId, setColorId] = useState(product.colors[0].id)
  const [view, setView] = useState('front')
  // Upload Your Own Mockup flow — supports MULTIPLE files for the Social Media Order flow.
  const [mockupMethod, setMockupMethod] = useState('studio') // 'studio' | 'upload'
  const [uploadedMockups, setUploadedMockups] = useState([]) // array of { url, publicId, filename, mime, bytes }
  const [uploadNotes, setUploadNotes] = useState('')
  const [uploadConfirmed, setUploadConfirmed] = useState(false)
  const [uploadingMockup, setUploadingMockup] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [socialMediaOrder, setSocialMediaOrder] = useState(false) // "This is a social media order — I already have my design"
  const [size, setSize] = useState(product.sizes[0])
  const [location, setLocation] = useState(product.printLocations[0])
  const [printSize, setPrintSize] = useState('small')
  const [quantity, setQuantity] = useState(1)
  const [rush, setRush] = useState(false)
  const [pickup, setPickup] = useState(true)
  const [locations, setLocations] = useState(1)  // number of print locations (+$3 each additional)

  // Multi-layer artwork — SEPARATE state per PRODUCT and per SIDE (front/back).
  // Switching sides never copies designs. Switching products never copies designs.
  // Each product has its own isolated design state so a T-shirt design never
  // appears on a Tote Bag or Wallet (and vice versa).  This is #13/14/15 fix.
  //
  //   designsByProduct[productId] = { front:[], back:[], activeFront:null, activeBack:null }
  //
  // We keep the OLD frontLayers/backLayers/activeIdFront/activeIdBack variable
  // names available as derived values + setter proxies so no other call-site
  // in this file has to change.
  const [designsByProduct, setDesignsByProduct] = useState({})
  const _blankSide = { front: [], back: [], activeFront: null, activeBack: null }
  const _pd = designsByProduct[productId] || _blankSide
  const frontLayers = _pd.front
  const backLayers  = _pd.back
  const activeIdFront = _pd.activeFront
  const activeIdBack  = _pd.activeBack
  const _patchProductDesigns = (pid, patch) => {
    setDesignsByProduct(prev => {
      const cur = prev[pid] || _blankSide
      const merged = typeof patch === 'function' ? patch(cur) : patch
      return { ...prev, [pid]: { ...cur, ...merged } }
    })
  }
  const setFrontLayers = (updater) => _patchProductDesigns(productId, cur => ({
    front: typeof updater === 'function' ? updater(cur.front) : updater,
  }))
  const setBackLayers = (updater) => _patchProductDesigns(productId, cur => ({
    back: typeof updater === 'function' ? updater(cur.back) : updater,
  }))
  const setActiveIdFront = (v) => _patchProductDesigns(productId, { activeFront: v })
  const setActiveIdBack  = (v) => _patchProductDesigns(productId, { activeBack:  v })

  // Auto-sync `locations` with the total number of design layers the customer has added.
  // First design is included in the base price; every additional design adds +$3 (handled by calcQuote).
  // Derived via lib/design-count.js on purpose. A stale build-time sed patch in the
  // deployment image used to delete an inline count expression from this spot and then
  // failed to re-insert it, which broke static generation of /studio. See that module.
  const totalDesignCount = getTotalDesignCount(frontLayers, backLayers)
  useEffect(() => {
    const target = Math.max(1, totalDesignCount || 1)
    if (target !== locations) setLocations(target)
  }, [totalDesignCount]) // eslint-disable-line react-hooks/exhaustive-deps

  const layers = view === 'back' ? backLayers : frontLayers
  const setLayers = (updater) => {
    if (view === 'back') setBackLayers(updater)
    else setFrontLayers(updater)
  }
  // Selection state is scoped per-side so switching views doesn't leak the active layer between sides.
  // (activeIdFront / activeIdBack are now derived from designsByProduct — see block above.)
  const activeId = view === 'back' ? activeIdBack : activeIdFront
  const setActiveId = (id) => { if (view === 'back') setActiveIdBack(id); else setActiveIdFront(id) }
  const active = layers.find(l => l.id === activeId) || null

  const [savedQuote, setSavedQuote] = useState(null)
  const [saving, setSaving] = useState(false)
  const [addedToCart, setAddedToCart] = useState(false)
  const { add: addToCart } = useCart()

  const [tryOnOpen, setTryOnOpen] = useState(false)
  const [aiChecking, setAiChecking] = useState(false)
  const [aiResult, setAiResult] = useState(null) // { verdict, resolution_note, issues, recommendations, max_print_inches }
  const [aiError, setAiError] = useState(null)

  useEffect(() => {
    const p = PRODUCTS[productId]
    if (!p.colors.find(c => c.id === colorId)) setColorId(p.colors[0].id)
    if (!p.sizes.includes(size)) setSize(p.sizes[0])
    if (!p.printLocations.includes(location)) setLocation(p.printLocations[0])
    // Reset view to 'front' when a product has no Back print location (#15 — predictable product-switch behavior)
    if (!p.printLocations.includes('Back') && view === 'back') setView('front')
  }, [productId]) // eslint-disable-line

  // Fetch live pricing config so admin-updated prices show immediately in Studio.
  const [livePricing, setLivePricing] = useState(null)
  useEffect(() => {
    fetch('/api/pricing', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : { pricing: null })
      .then(j => setLivePricing(j.pricing || null))
      .catch(() => {})
  }, [])

  const color = product.colors.find(c => c.id === colorId) || product.colors[0]
  const layout = MOCKUP_LAYOUT[productId]
  // Use designCount instead of legacy "locations" so the pricing follows the new admin-managed rules.
  const quote = useMemo(
    () => calcQuote({ productId, quantity, printSizeId: printSize, designCount: totalDesignCount, locations, rush, pickup, config: livePricing }),
    [productId, quantity, printSize, totalDesignCount, locations, rush, pickup, livePricing]
  )

  const fileRef = useRef(null)
  const onFile = (file) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const layer = newLayer({ name: file.name, dataUrl: reader.result, natW: img.width, natH: img.height }, layers.length)
        setLayers(prev => [...prev, layer])
        setActiveId(layer.id)
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  }
  const onDrop = (e) => { e.preventDefault(); onFile(e.dataTransfer.files?.[0]) }

  // Drag any active layer via SVG pointer events
  const svgRef = useRef(null)
  const dragRef = useRef({ mode: null, id: null, startX: 0, startY: 0, orig: null, rafId: 0, lastX: 0, lastY: 0 })
  const svgToLocal = (clientX, clientY) => {
    const svg = svgRef.current
    if (!svg || typeof svg.getScreenCTM !== 'function') return null
    const ctm = svg.getScreenCTM()
    if (!ctm) return null
    // Preferred: DOMPoint (modern browsers, works in all environments)
    if (typeof DOMPoint !== 'undefined') {
      const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse())
      return { x: p.x, y: p.y }
    }
    // SVG fallback
    if (typeof svg.createSVGPoint === 'function') {
      const pt = svg.createSVGPoint(); pt.x = clientX; pt.y = clientY
      const p = pt.matrixTransform(ctm.inverse())
      return { x: p.x, y: p.y }
    }
    // Manual bbox fallback
    const rect = svg.getBoundingClientRect()
    const vb = svg.viewBox?.baseVal
    if (!vb || !rect.width || !rect.height) return null
    return {
      x: vb.x + ((clientX - rect.left) / rect.width) * vb.width,
      y: vb.y + ((clientY - rect.top) / rect.height) * vb.height,
    }
  }
  const onLayerPointerDown = (e, layer) => {
    e.stopPropagation()
    e.preventDefault()
    setActiveId(layer.id)
    const { x, y } = svgToLocal(e.clientX, e.clientY)
    dragRef.current = { mode: 'move', id: layer.id, startX: x, startY: y, orig: { x: layer.x, y: layer.y, scale: layer.scale, rotation: layer.rotation }, rafId: 0, lastX: e.clientX, lastY: e.clientY }
    try { e.target.setPointerCapture?.(e.pointerId) } catch(_){}
    window.addEventListener('pointermove', onWinMove, { passive: true })
    window.addEventListener('pointerup', onWinUp)
    window.addEventListener('pointercancel', onWinUp)
    window.addEventListener('blur', onWinUp)
  }
  // Corner handle: uniform scale from center. corner is one of 'tl','tr','bl','br'
  const onHandlePointerDown = (e, layer, corner) => {
    e.stopPropagation()
    e.preventDefault()
    setActiveId(layer.id)
    const { x, y } = svgToLocal(e.clientX, e.clientY)
    dragRef.current = { mode: 'scale', corner, id: layer.id, startX: x, startY: y, orig: { x: layer.x, y: layer.y, scale: layer.scale, rotation: layer.rotation }, rafId: 0, lastX: e.clientX, lastY: e.clientY }
    try { e.target.setPointerCapture?.(e.pointerId) } catch(_){}
    window.addEventListener('pointermove', onWinMove, { passive: true })
    window.addEventListener('pointerup', onWinUp)
    window.addEventListener('pointercancel', onWinUp)
    window.addEventListener('blur', onWinUp)
  }
  // Rotate handle: rotate around center
  const onRotateHandlePointerDown = (e, layer) => {
    e.stopPropagation()
    e.preventDefault()
    setActiveId(layer.id)
    const { x, y } = svgToLocal(e.clientX, e.clientY)
    dragRef.current = { mode: 'rotate', id: layer.id, startX: x, startY: y, orig: { x: layer.x, y: layer.y, scale: layer.scale, rotation: layer.rotation }, rafId: 0, lastX: e.clientX, lastY: e.clientY }
    try { e.target.setPointerCapture?.(e.pointerId) } catch(_){}
    window.addEventListener('pointermove', onWinMove, { passive: true })
    window.addEventListener('pointerup', onWinUp)
    window.addEventListener('pointercancel', onWinUp)
    window.addEventListener('blur', onWinUp)
  }
  // Batch pointer events via requestAnimationFrame → smooth 60fps, no per-frame re-render storm
  const onWinMove = (e) => {
    const d = dragRef.current
    if (!d.mode) return
    d.lastX = e.clientX; d.lastY = e.clientY
    if (d.rafId) return
    d.rafId = requestAnimationFrame(() => {
      d.rafId = 0
      if (!dragRef.current.mode) return
      applyDragFrame()
    })
  }
  const applyDragFrame = () => {
    const d = dragRef.current
    if (!d.mode) return
    const { x, y } = svgToLocal(d.lastX, d.lastY)
    const id = d.id
    const SHIRT_W = 500, SHIRT_H = 620
    if (d.mode === 'move') {
      // Drag now works across the FULL shirt viewBox (500x620), not just the print-area.
      // Allow a small overshoot (-0.05..1.05) so designs can nearly touch the edge without clipping.
      const dx = (x - d.startX) / SHIRT_W
      const dy = (y - d.startY) / SHIRT_H
      const nx = Math.min(1.05, Math.max(-0.05, d.orig.x + dx))
      const ny = Math.min(1.05, Math.max(-0.05, d.orig.y + dy))
      setLayers(prev => prev.map(l => l.id === id ? { ...l, x: nx, y: ny } : l))
    } else if (d.mode === 'scale') {
      const cx = SHIRT_W * d.orig.x
      const cy = SHIRT_H * d.orig.y
      const d0 = Math.max(1, Math.hypot(d.startX - cx, d.startY - cy))
      const d1 = Math.hypot(x - cx, y - cy)
      const newScale = Math.min(1.4, Math.max(0.08, d.orig.scale * (d1 / d0)))
      setLayers(prev => prev.map(l => l.id === id ? { ...l, scale: newScale } : l))
    } else if (d.mode === 'rotate') {
      const cx = SHIRT_W * d.orig.x
      const cy = SHIRT_H * d.orig.y
      const a0 = Math.atan2(d.startY - cy, d.startX - cx)
      const a1 = Math.atan2(y - cy, x - cx)
      const deg = (d.orig.rotation + (a1 - a0) * 180 / Math.PI) % 360
      setLayers(prev => prev.map(l => l.id === id ? { ...l, rotation: deg } : l))
    }
  }
  const onWinUp = () => {
    const d = dragRef.current
    if (d.rafId) { cancelAnimationFrame(d.rafId); d.rafId = 0 }
    d.mode = null
    window.removeEventListener('pointermove', onWinMove)
    window.removeEventListener('pointerup', onWinUp)
    window.removeEventListener('pointercancel', onWinUp)
    window.removeEventListener('blur', onWinUp)
  }

  const placementFor = (layer) => {
    if (!layer) return null
    const pa = layout.printArea
    // Scale is still relative to the print-area size (backward compat with existing scale slider).
    const maxDim = Math.min(pa.w, pa.h) * layer.scale
    const aspect = layer.natW / layer.natH
    let w, h
    if (aspect >= 1) { w = maxDim; h = maxDim / aspect } else { h = maxDim; w = maxDim * aspect }
    // Position uses the FULL shirt viewBox now (500x620), so designs can move anywhere on the visible garment.
    // layer.x=0.5, y=0.5 lands on shirt centre (which was also print-area centre = same physical spot).
    const SHIRT_W = 500, SHIRT_H = 620
    const cx = SHIRT_W * layer.x
    const cy = SHIRT_H * layer.y
    return { x: cx - w/2, y: cy - h/2, w, h, cx, cy }
  }

  const updateActive = (patch) => {
    // Auto-select the last layer if user forgot to click one
    let targetId = activeId
    if (!targetId && layers.length > 0) {
      targetId = layers[layers.length - 1].id
      setActiveId(targetId)
    }
    if (!targetId) return
    setLayers(prev => prev.map(l => l.id === targetId ? { ...l, ...patch(l) } : l))
  }
  const removeActive = () => {
    const targetId = activeId || (layers.length > 0 ? layers[layers.length - 1].id : null)
    if (!targetId) return
    setLayers(prev => prev.filter(l => l.id !== targetId))
    setActiveId(null)
  }

  // ---------- Advanced Layer Manager (Phase 4) ----------
  // duplicate the active layer — offset a bit so the copy is visible
  const duplicateActive = () => {
    const targetId = activeId
    if (!targetId) { alert('Select a design layer to duplicate.'); return }
    setLayers(prev => {
      const l = prev.find(x => x.id === targetId)
      if (!l) return prev
      const copy = { ...l, id: crypto.randomUUID(), x: Math.min(1, l.x + 0.05), y: Math.min(1, l.y + 0.05) }
      const idx = prev.findIndex(x => x.id === targetId)
      const next = [...prev]
      next.splice(idx + 1, 0, copy)
      return next
    })
  }
  // Toggle layer visibility. Hidden layers still exist in cart/order but skip rendering.
  const toggleActiveVisible = () => {
    updateActive(l => ({ visible: !l.visible }))
  }
  // Bring forward / send backward — reorder in array (last item renders on top).
  const moveActive = (dir /* +1 = forward, -1 = backward */) => {
    const targetId = activeId
    if (!targetId) return
    setLayers(prev => {
      const idx = prev.findIndex(l => l.id === targetId)
      const newIdx = idx + dir
      if (idx === -1 || newIdx < 0 || newIdx >= prev.length) return prev
      const next = [...prev]
      const [l] = next.splice(idx, 1)
      next.splice(newIdx, 0, l)
      return next
    })
  }
  // ---------- Faz 6: Studio draft persistence ----------
  // Save the customer's work-in-progress locally so a page refresh does not lose their designs.
  // Restore once on mount; then quietly sync on any state change.
  const DRAFT_KEY = 'nz_studio_draft_v1'
  const draftLoadedRef = useRef(false)
  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const raw = localStorage.getItem(DRAFT_KEY)
      if (!raw) { draftLoadedRef.current = true; return }
      const d = JSON.parse(raw)
      // Restore only fields we know are safe.
      if (d.productId && PRODUCTS[d.productId]) setProductId(d.productId)
      if (d.colorId) setColorId(d.colorId)
      if (d.size) setSize(d.size)
      if (d.printSize) setPrintSize(d.printSize)
      if (typeof d.quantity === 'number') setQuantity(d.quantity)
      if (typeof d.rush === 'boolean') setRush(d.rush)
      if (typeof d.pickup === 'boolean') setPickup(d.pickup)
      // NEW: per-product designs. Falls back to legacy shape (single frontLayers/backLayers arrays)
      // if the saved draft is from before the productId-scoped refactor.
      if (d.designsByProduct && typeof d.designsByProduct === 'object') {
        setDesignsByProduct(d.designsByProduct)
      } else {
        // Legacy migration: attach saved arrays to whichever product was active when saved.
        const legacyPid = d.productId && PRODUCTS[d.productId] ? d.productId : 'tshirt'
        setDesignsByProduct({ [legacyPid]: {
          front: Array.isArray(d.frontLayers) ? d.frontLayers : [],
          back:  Array.isArray(d.backLayers)  ? d.backLayers  : [],
          activeFront: null,
          activeBack:  null,
        } })
      }
      if (d.view) setView(d.view)
    } catch { /* ignore parse errors — fresh session */ }
    draftLoadedRef.current = true
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (typeof window === 'undefined' || !draftLoadedRef.current) return
    // Only persist while there is actual work across ANY product.
    const hasAny = Object.values(designsByProduct).some(v => (v.front?.length || 0) + (v.back?.length || 0) > 0)
    if (!hasAny) {
      localStorage.removeItem(DRAFT_KEY); return
    }
    try {
      const payload = { productId, colorId, size, printSize, quantity, rush, pickup, designsByProduct, view, savedAt: Date.now() }
      localStorage.setItem(DRAFT_KEY, JSON.stringify(payload))
    } catch { /* localStorage full — skip silently */ }
  }, [productId, colorId, size, printSize, quantity, rush, pickup, designsByProduct, view])

  // ---------- Faz 5: Keyboard shortcuts ----------
  // Delete = remove active layer · Arrow keys = nudge active layer 1% at a time · Shift+Arrow = 5%
  useEffect(() => {
    const onKey = (e) => {
      // Ignore when typing in an input / textarea / select or when a modifier is pressed for zoom / paste.
      const tag = (e.target?.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.metaKey || e.ctrlKey) return
      if (!active) return
      const step = e.shiftKey ? 0.05 : 0.01
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeActive() }
      else if (e.key === 'ArrowLeft')  { e.preventDefault(); updateActive(l => ({ x: Math.max(-0.05, l.x - step) })) }
      else if (e.key === 'ArrowRight') { e.preventDefault(); updateActive(l => ({ x: Math.min(1.05, l.x + step) })) }
      else if (e.key === 'ArrowUp')    { e.preventDefault(); updateActive(l => ({ y: Math.max(-0.05, l.y - step) })) }
      else if (e.key === 'ArrowDown')  { e.preventDefault(); updateActive(l => ({ y: Math.min(1.05, l.y + step) })) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active]) // eslint-disable-line

  const resetAll = () => {
    if (!confirm('Reset all design layers on BOTH sides of the current product?')) return
    setFrontLayers([]); setBackLayers([]); setActiveIdFront(null); setActiveIdBack(null); setSavedQuote(null); setAddedToCart(false)
  }
  const resetAllProducts = () => {
    if (!confirm('Reset ALL products and clear every design? This cannot be undone.')) return
    setDesignsByProduct({}); setSavedQuote(null); setAddedToCart(false)
    try { localStorage.removeItem(DRAFT_KEY) } catch {}
  }

  const warnings = useMemo(() => {
    const w = []
    const scanSide = (arr, sideLabel) => arr.forEach(l => {
      if (l.natW < 800) w.push(`${sideLabel} · ${l.name}: low resolution — may look pixelated at large sizes.`)
      const pl = placementFor(l), pa = layout.printArea
      if (pl && (pl.x < pa.x || pl.y < pa.y || pl.x+pl.w > pa.x+pa.w || pl.y+pl.h > pa.y+pa.h)) w.push(`${sideLabel} · ${l.name}: outside the safe print area.`)
    })
    scanSide(frontLayers, 'Front')
    scanSide(backLayers, 'Back')
    return w
  }, [frontLayers, backLayers, layout]) // eslint-disable-line

  const compressPreview = async (dataUrl, maxW = 400) => {
    const img = new Image(); img.src = dataUrl
    await new Promise(r => { img.onload = r })
    const cnv = document.createElement('canvas')
    const ratio = Math.min(1, maxW / img.width)
    cnv.width = img.width * ratio; cnv.height = img.height * ratio
    cnv.getContext('2d').drawImage(img, 0, 0, cnv.width, cnv.height)
    return cnv.toDataURL('image/png', 0.85)
  }

  // HD asset upload → Cloudinary via /api/upload-mockup. Returns the secure URL or null on failure.
  // Uploads the FULL-RESOLUTION file, so the admin can download production-ready HD assets.
  const uploadHdToCloudinary = async (dataUrl) => {
    try {
      const r = await fetch('/api/upload-mockup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dataUrl }) })
      if (!r.ok) return null
      const j = await r.json()
      return { url: j.url, publicId: j.publicId, bytes: j.bytes, format: j.format }
    } catch { return null }
  }

  // Upload progress state (shown while the customer waits for HD uploads to complete before Add-to-Cart finishes).
  const [uploadProgress, setUploadProgress] = useState({ current: 0, total: 0, label: '' })

  // Bundle one layer: preview thumb (~50KB) + Cloudinary HD upload for admin download.
  // We KEEP a small-preview dataUrl in the cart so the admin/checkout mini-mockup can render offline,
  // but the HD original lives on Cloudinary so the printing team gets pixel-perfect artwork.
  const bundleLayer = async (l, progressBump) => {
    const [previewData, hd] = await Promise.all([
      compressPreview(l.dataUrl),
      uploadHdToCloudinary(l.dataUrl),
    ])
    progressBump()
    return {
      id: l.id, name: l.name,
      dataUrl: previewData,             // small preview for UI thumbnails
      originalUrl: hd?.url || null,     // HD Cloudinary URL for admin download
      originalPublicId: hd?.publicId || null,
      originalBytes: hd?.bytes || null,
      width: l.natW, height: l.natH,
      x: l.x, y: l.y, scale: l.scale, rotation: l.rotation,
      applied: !!l.applied, visible: l.visible !== false,
    }
  }

  const buildSavePayload = async () => {
    // Legacy /api/designs payload — send the current view's (front) layers as before for backward compat.
    const compressed = await Promise.all(frontLayers.map(async l => ({
      id: l.id, name: l.name, dataUrl: await compressPreview(l.dataUrl), width: l.natW, height: l.natH,
      x: l.x, y: l.y, scale: l.scale, rotation: l.rotation, applied: !!l.applied,
    })))
    return {
      config: { productId, colorId, colorHex: color.hex, size, location, printSizeId: printSize, quantity, rush, pickup, locations: 1 },
      layers: compressed,
    }
  }

  // Build a complete cart-item bundle: BOTH sides + composite mockup screenshots + any uploaded file.
  // Every original layer file is uploaded to Cloudinary so the admin can download HD production files.
  const buildFullBundle = async () => {
    const totalUploads = frontLayers.length + backLayers.length + 2 // + 2 composite mockups
    let done = 0
    const bump = () => { done += 1; setUploadProgress({ current: done, total: totalUploads, label: `Uploading design files (${done}/${totalUploads})…` }) }
    setUploadProgress({ current: 0, total: totalUploads, label: `Preparing files…` })

    const [compressedFront, compressedBack] = await Promise.all([
      Promise.all(frontLayers.map(l => bundleLayer(l, bump))),
      Promise.all(backLayers.map(l => bundleLayer(l, bump))),
    ])

    const frontPhoto = color.frontImageUrl || photoPathFor(productId, color.hex, 'front')
    const backPhoto  = color.backImageUrl  || photoPathFor(productId, color.hex, 'back')

    // Render + upload composite mockup screenshots in parallel.
    setUploadProgress(p => ({ ...p, label: `Rendering & uploading mockup screenshots…` }))
    const [studioFrontMockupUrl, studioBackMockupUrl] = await Promise.all([
      (async () => {
        if (frontLayers.length === 0) { bump(); return null }
        const dataUrl = await renderCompositeMockup({ photoUrl: frontPhoto, layers: frontLayers, placementFor })
        bump()
        if (!dataUrl) return null
        const hd = await uploadHdToCloudinary(dataUrl)
        return hd?.url || dataUrl // if upload fails, keep the dataUrl as a fallback
      })(),
      (async () => {
        if (backLayers.length === 0) { bump(); return null }
        const dataUrl = await renderCompositeMockup({ photoUrl: backPhoto, layers: backLayers, placementFor })
        bump()
        if (!dataUrl) return null
        const hd = await uploadHdToCloudinary(dataUrl)
        return hd?.url || dataUrl
      })(),
    ])

    setUploadProgress({ current: 0, total: 0, label: '' })
    return { compressedFront, compressedBack, studioFrontMockupUrl, studioBackMockupUrl }
  }

  const saveQuote = async () => {
    setSaving(true)
    try {
      const body = await buildSavePayload()
      const r = await fetch('/api/designs', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) })
      const j = await r.json()
      setSavedQuote(j)
    } catch (e) { console.error(e) }
    setSaving(false)
  }

  const handleAddToCart = async () => {
    // BOTH the Design Studio work AND any uploaded mockup are saved into the SAME cart item.
    // Nothing is replaced — the admin will see every artifact separately.
    const hasStudioWork = frontLayers.length > 0 || backLayers.length > 0
    const hasUpload = uploadedMockups.length > 0
    if (!hasStudioWork && !hasUpload) { alert('Please add at least one design in the Studio or upload a mockup.'); return }
    if (hasUpload && !uploadConfirmed) { alert('Please confirm the placement checkbox for the uploaded mockup(s).'); return }

    setSaving(true)
    try {
      const bundle = hasStudioWork
        ? await buildFullBundle()
        : { compressedFront: [], compressedBack: [], studioFrontMockupUrl: null, studioBackMockupUrl: null }

      const cartItem = {
        productId, productName: product.name, colorId, colorHex: color.hex, colorName: color.name,
        size, location, printSize, quantity, rush, pickup, locations,
        // designCount is the authoritative field for the new pricing model — send it to
        // the backend so pricing snapshots line up with what the customer saw in the Studio.
        designCount: totalDesignCount,
        quote,
        mockupMethod: socialMediaOrder ? 'social' : (hasStudioWork && hasUpload ? 'both' : (hasUpload ? 'upload' : 'studio')),
        socialMediaOrder,
        layers: bundle.compressedFront,
        frontLayers: bundle.compressedFront,
        backLayers: bundle.compressedBack,
        studioFrontMockupUrl: bundle.studioFrontMockupUrl,
        studioBackMockupUrl:  bundle.studioBackMockupUrl,
        // Multi-file customer mockups. Also keep the legacy single field for older admin/checkout code paths.
        uploadedMockups: hasUpload ? uploadedMockups.map(m => ({ ...m, confirmedAt: new Date().toISOString() })) : [],
        uploadedMockup: hasUpload ? { ...uploadedMockups[0], notes: uploadNotes, confirmedAt: new Date().toISOString() } : null,
        uploadNotes: uploadNotes || null,
      }
      addToCart(cartItem)
      setAddedToCart(true)
      // Clear ONLY the current product's designs after adding to cart — other
      // products the customer may have started designing stay untouched (#14/#15).
      _patchProductDesigns(productId, { front: [], back: [], activeFront: null, activeBack: null })
      setTimeout(() => setAddedToCart(false), 2200)
    } catch (e) {
      console.error(e); alert('Something went wrong preparing your item. Please try again.')
    } finally { setSaving(false) }
  }

  const runAiQualityCheck = async () => {
    if (!active) { alert('Select a design layer first.'); return }
    setAiChecking(true); setAiError(null); setAiResult(null)
    try {
      // downsize before sending to save bandwidth
      const small = await compressPreview(active.dataUrl, 900)
      const r = await fetch('/api/ai/quality-check', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: small, printSizeInches: printSize === 'large' ? 12 : printSize === 'medium' ? 8 : 4 })
      })
      const j = await r.json()
      if (!r.ok) setAiError(j.error || 'AI check failed')
      else setAiResult(j)
    } catch (e) { setAiError('Network error') }
    setAiChecking(false)
  }

  const isDarkGarment = (() => {
    const c = (color.hex || '').replace('#','')
    if (c.length < 6) return true
    const r = parseInt(c.slice(0,2),16), g = parseInt(c.slice(2,4),16), b = parseInt(c.slice(4,6),16)
    return (r*0.299 + g*0.587 + b*0.114) < 128
  })()

  return (
    <div className="min-h-screen nz-ambient">
      <NzNav />
      <div className="pt-28 pb-16 max-w-7xl mx-auto px-5">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Designer Studio</div>
            <h1 className="mt-2 nz-display text-4xl md:text-6xl leading-[0.9] text-white">DESIGN IT LIVE<span className="text-[#A52443]">.</span></h1>
            <p className="text-[#B7B7B7] mt-3 max-w-lg text-[14px]">Upload multiple designs, drag them onto the product, and get an instant AI-powered price.</p>
          </div>
          <div className="nz-glass rounded-full px-4 py-2 text-xs text-white/70 inline-flex items-center gap-2">
            <MapPin className="w-3.5 h-3.5 text-[#A52443]"/> Printed locally in St. Louis
          </div>
        </div>

        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 nz-card p-4 relative overflow-hidden">
            <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full" style={{background:'radial-gradient(circle,#7A102855,transparent 70%)'}}/>
            {/* Front/Back view toggle — available for any product that has a Back print location.
                (T-shirt, Tote Bag, and Canvas Wallet all support both sides — #12 fix.) */}
            {(product?.printLocations || []).includes('Back') && (
              <div className="relative mb-3 flex justify-center">
                <div className="inline-flex items-center gap-1 p-1 rounded-full bg-black/40 border border-white/10">
                  {[['front', frontLayers.length], ['back', backLayers.length]].map(([v, cnt]) => (
                    <button
                      key={v}
                      onClick={() => setView(v)}
                      className={`px-4 py-1.5 rounded-full text-[11px] tracking-[0.18em] font-semibold uppercase transition inline-flex items-center gap-1.5 ${view === v ? 'bg-gradient-to-r from-[#7A1028] to-[#A52443] text-white shadow-lg' : 'text-white/60 hover:text-white'}`}
                    >
                      {v}
                      {cnt > 0 && (
                        <span className={`text-[9px] px-1.5 py-0.5 rounded-full ${view === v ? 'bg-white/20 text-white' : 'bg-[#A52443]/30 text-[#A52443]'}`}>{cnt}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="relative h-[600px] md:h-[760px] lg:h-[820px] rounded-2xl overflow-hidden"
              style={{background:'radial-gradient(ellipse at center, rgba(255,255,255,0.04), rgba(0,0,0,0.35))'}}
              onDragOver={(e)=>e.preventDefault()} onDrop={onDrop}
              onClick={(e) => {
                // Empty-area click deselects the active layer.
                // Ignore clicks that bubbled from layer/handle interactions (they call stopPropagation).
                if (e.target === e.currentTarget && activeId) setActiveId(null)
              }}
              onWheel={(e)=>{
                // Wheel scales the design ONLY when the customer holds Alt or Ctrl / Cmd.
                // Prevents accidental scaling when the customer scrolls the page over the studio area
                // (this was reported as the "design stuck to cursor" bug).
                if (!active) return
                if (!(e.altKey || e.ctrlKey || e.metaKey)) return
                e.preventDefault()
                updateActive(l => ({ scale: Math.min(1.4, Math.max(0.08, l.scale + (e.deltaY < 0 ? 0.05 : -0.05))) }))
              }}>
              <ProductMockup ref={svgRef} productId={productId} color={color.hex} view={view} photoUrl={view === 'back' ? color.backImageUrl : color.frontImageUrl} showPrintArea={layers.length > 0}>
                {layers.map(l => {
                  if (l.visible === false) return null
                  const pl = placementFor(l)
                  if (!pl) return null
                  const isActive = l.id === activeId
                  const hSize = Math.max(6, Math.min(pl.w, pl.h) * 0.08)
                  const rotArm = Math.max(20, Math.min(pl.w, pl.h) * 0.20)
                  return (
                    <g key={l.id} transform={`rotate(${l.rotation} ${pl.cx} ${pl.cy})`}>
                      <image href={l.dataUrl} x={pl.x} y={pl.y} width={pl.w} height={pl.h} preserveAspectRatio="xMidYMid meet"
                        filter={l.applied ? 'url(#nz-fabric-print)' : undefined}
                        onPointerDown={(e) => onLayerPointerDown(e, l)}
                        style={{cursor:'grab'}}/>
                      {isActive && (
                        <>
                          <rect x={pl.x} y={pl.y} width={pl.w} height={pl.h} fill="none" stroke="#A52443" strokeWidth="1.5" strokeDasharray="5 3" pointerEvents="none"/>
                          {/* Rotate handle arm + circle */}
                          <line x1={pl.cx} y1={pl.y} x2={pl.cx} y2={pl.y - rotArm} stroke="#A52443" strokeWidth="1.2" pointerEvents="none"/>
                          <circle cx={pl.cx} cy={pl.y - rotArm} r={hSize*0.7} fill="#A52443" stroke="#0e0e11" strokeWidth="1.5"
                            onPointerDown={(e)=>onRotateHandlePointerDown(e, l)}
                            style={{cursor:'grab'}}/>
                          {/* Corner resize handles */}
                          {[['tl',pl.x,pl.y],['tr',pl.x+pl.w,pl.y],['bl',pl.x,pl.y+pl.h],['br',pl.x+pl.w,pl.y+pl.h]].map(([k, hx, hy]) => (
                            <rect key={k} x={hx-hSize/2} y={hy-hSize/2} width={hSize} height={hSize} rx={hSize*0.2}
                              fill="#0e0e11" stroke="#A52443" strokeWidth="1.5"
                              onPointerDown={(e)=>onHandlePointerDown(e, l, k)}
                              style={{cursor: k==='tl'||k==='br' ? 'nwse-resize' : 'nesw-resize'}}/>
                          ))}
                        </>
                      )}
                    </g>
                  )
                })}
              </ProductMockup>

              {layers.length === 0 && (
                <button onClick={() => fileRef.current?.click()} className="absolute inset-x-6 md:inset-x-16 bottom-6 nz-glass rounded-2xl px-5 py-4 flex items-center justify-between hover:bg-white/10 transition">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{background:'linear-gradient(135deg,#7A1028,#A52443)'}}><Upload className="w-5 h-5 text-black"/></div>
                    <div className="text-left">
                      <div className="font-medium">Upload your artwork</div>
                      <div className="text-xs text-white/60">Drop PNG, JPG, SVG here — or click to browse</div>
                    </div>
                  </div>
                  <span className="nz-orange-btn px-4 py-2 rounded-full text-xs">Choose file</span>
                </button>
              )}
            </div>

            {layers.length > 0 && (
              <div className="mt-3 nz-glass rounded-2xl p-3 flex flex-wrap gap-2 items-center">
                <button className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1" onClick={()=>fileRef.current?.click()}><Plus className="w-3.5 h-3.5"/>Add design</button>
                <div className="h-5 w-px bg-white/10 mx-1"/>
                <button disabled={layers.length === 0} className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1 disabled:opacity-40" onClick={()=>updateActive(l=>({scale: Math.min(1.4, l.scale + 0.08)}))}><ZoomIn className="w-3.5 h-3.5"/>Bigger</button>
                <button disabled={layers.length === 0} className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1 disabled:opacity-40" onClick={()=>updateActive(l=>({scale: Math.max(0.08, l.scale - 0.08)}))}><ZoomOut className="w-3.5 h-3.5"/>Smaller</button>
                <button disabled={layers.length === 0} className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1 disabled:opacity-40" onClick={()=>updateActive(l=>({rotation:(l.rotation+15)%360}))}><RotateCw className="w-3.5 h-3.5"/>Rotate</button>
                <button disabled={layers.length === 0} className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs disabled:opacity-40" onClick={()=>updateActive(()=>({x:0.5,y:0.5}))}>Center</button>
                <button disabled={layers.length === 0} className="text-red-400/80 hover:text-red-400 px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1 disabled:opacity-40" onClick={removeActive}><Trash2 className="w-3.5 h-3.5"/>Delete</button>
                <div className="h-5 w-px bg-white/10 mx-1"/>
                <button
                  disabled={!active}
                  onClick={() => updateActive(l => ({ applied: !l.applied }))}
                  title="Toggle the fabric-print effect on this design"
                  className={`px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1 disabled:opacity-40 transition ${active?.applied ? 'bg-gradient-to-r from-[#7A1028] to-[#A52443] text-white shadow-lg' : 'nz-ghost-btn text-[#A52443]'}`}
                >
                  <Sparkles className="w-3.5 h-3.5"/> {active?.applied ? 'Applied to Shirt ✓' : 'Apply to Shirt'}
                </button>
                <button disabled={!active} onClick={toggleActiveVisible} title="Show/hide this layer" className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1 disabled:opacity-40">
                  {active?.visible === false ? <><EyeOff className="w-3.5 h-3.5"/>Show</> : <><Eye className="w-3.5 h-3.5"/>Hide</>}
                </button>
                <button disabled={!active} onClick={duplicateActive} title="Duplicate this layer" className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1 disabled:opacity-40">
                  <Copy className="w-3.5 h-3.5"/>Duplicate
                </button>
                <button disabled={!active} onClick={() => moveActive(+1)} title="Bring forward (render on top)" className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1 disabled:opacity-40">
                  <ChevronUp className="w-3.5 h-3.5"/>Forward
                </button>
                <button disabled={!active} onClick={() => moveActive(-1)} title="Send backward (render behind)" className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1 disabled:opacity-40">
                  <ChevronDown className="w-3.5 h-3.5"/>Back
                </button>
                <div className="h-5 w-px bg-white/10 mx-1"/>
                <button disabled={!active || aiChecking} onClick={runAiQualityCheck} className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1 disabled:opacity-40 text-[#A52443]">
                  {aiChecking ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <ScanEye className="w-3.5 h-3.5"/>} AI Quality Check
                </button>
                <button onClick={()=>setTryOnOpen(true)} className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1 text-[#A52443]">
                  <UserCircle2 className="w-3.5 h-3.5"/> Try on Model
                </button>
                <button className="ml-auto nz-ghost-btn px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1 text-orange-300" onClick={resetAll}><RefreshCw className="w-3.5 h-3.5"/>Reset all</button>
              </div>
            )}

            {aiResult && (
              <div className={`mt-3 nz-glass rounded-2xl p-4 border ${aiResult.verdict==='excellent'||aiResult.verdict==='good' ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-yellow-500/30 bg-yellow-500/5'}`}>
                <div className="flex items-center justify-between">
                  <div className="text-xs uppercase tracking-widest flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-[#A52443]"/>
                    <span className={aiResult.verdict==='excellent'||aiResult.verdict==='good' ? 'text-emerald-300' : 'text-yellow-300'}>AI Print Check · {aiResult.verdict}</span>
                  </div>
                  <button onClick={()=>setAiResult(null)} className="text-white/40 hover:text-white text-xs">×</button>
                </div>
                <div className="text-sm text-white/80 mt-2">{aiResult.resolution_note}</div>
                {aiResult.issues?.length > 0 && (
                  <div className="mt-2">
                    <div className="text-[11px] uppercase tracking-widest text-white/50">Issues</div>
                    <ul className="text-xs text-yellow-200/85 mt-1 list-disc pl-4">{aiResult.issues.map((s,i)=>(<li key={i}>{s}</li>))}</ul>
                  </div>
                )}
                {aiResult.recommendations?.length > 0 && (
                  <div className="mt-2">
                    <div className="text-[11px] uppercase tracking-widest text-white/50">Suggestions</div>
                    <ul className="text-xs text-white/70 mt-1 list-disc pl-4">{aiResult.recommendations.map((s,i)=>(<li key={i}>{s}</li>))}</ul>
                  </div>
                )}
                {aiResult.max_print_inches && (
                  <div className="text-[11px] text-white/50 mt-2">Recommended max print: {aiResult.max_print_inches}" × {aiResult.max_print_inches}"</div>
                )}
              </div>
            )}
            {aiError && (
              <div className="mt-3 nz-glass rounded-2xl p-3 border border-red-500/30 bg-red-500/5 text-xs text-red-300 inline-flex items-center gap-2"><AlertTriangle className="w-3.5 h-3.5"/>{aiError}</div>
            )}

            {layers.length > 0 && (
              <div className="mt-3 nz-glass rounded-2xl p-3">
                <div className="flex items-center gap-2 text-xs text-white/60 mb-2"><Layers className="w-3.5 h-3.5"/> {layers.length} <span className="uppercase text-[#A52443] font-semibold">{view}</span> design layer{layers.length!==1?'s':''} · tap to select</div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {layers.map((l,i) => (
                    <button key={l.id} onClick={()=>setActiveId(l.id)} className={`flex-shrink-0 w-16 h-16 rounded-lg border-2 overflow-hidden ${l.id===activeId?'border-[#A52443]':'border-white/10'} bg-white/5 relative`}>
                      <img src={l.dataUrl} alt={l.name} className={`w-full h-full object-contain transition ${l.visible === false ? 'opacity-30 grayscale' : ''}`}/>
                      {l.visible === false && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <EyeOff className="w-5 h-5 text-white/80 drop-shadow"/>
                        </div>
                      )}
                      <div className="absolute bottom-0 inset-x-0 text-[9px] bg-black/50 text-white/70 truncate px-1">{i+1}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {warnings.length > 0 && (
              <div className="mt-3 nz-glass rounded-2xl p-3 border border-yellow-500/30 bg-yellow-500/5">
                <div className="text-xs text-yellow-300 font-medium">Print Quality Check</div>
                <ul className="text-xs text-yellow-200/80 mt-1 list-disc pl-4">{warnings.map((w,i)=>(<li key={i}>{w}</li>))}</ul>
              </div>
            )}
            <input type="file" ref={fileRef} accept="image/png,image/jpeg,image/svg+xml,image/webp" className="hidden" onChange={e=>{onFile(e.target.files?.[0]); e.target.value=''}}/>
          </div>

          {/* Right column: options + price */}
          <div className="lg:col-span-5 space-y-4">
            <div className="nz-card p-5">
              <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Product</div>
              <div className="grid grid-cols-3 gap-2">
                {Object.values(mergePricing(livePricing || {})).filter(p => p.status !== 'inactive').map(p => (
                  <button key={p.id} onClick={()=>setProductId(p.id)} className={`rounded-xl px-2 py-3 text-sm transition border ${productId===p.id ? 'border-[#A52443] bg-[#7A1028]/10 text-white' : 'border-white/10 bg-white/5 text-white/70 hover:bg-white/8'}`}>
                    <div className="font-medium">{p.name.split(' ').slice(-1)[0]}</div>
                    <div className="text-[10px] text-white/50">from ${Number(p.basePrice).toFixed(2)}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="nz-card p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="text-xs uppercase tracking-widest text-white/50">Garment Color</div>
                <div className="text-xs text-white/70 font-medium">{color.name}</div>
              </div>
              <div className="grid grid-cols-9 gap-2">
                {product.colors.map(c => {
                  const active = colorId===c.id
                  return (
                    <button key={c.id} onClick={()=>setColorId(c.id)} className={`aspect-square rounded-full border-2 transition ${active ? 'border-[#A52443] scale-110 shadow-[0_0_0_3px_rgba(255,107,26,0.15)]' : 'border-white/25 hover:border-white/50'}`} style={{background:c.hex}} title={c.name}/>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="nz-card p-4">
                <div className="text-xs uppercase tracking-widest text-white/50 mb-2">Size</div>
                <select value={size} onChange={e=>setSize(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]">
                  {product.sizes.map(s => (<option key={s} value={s}>{s}</option>))}
                </select>
              </div>
              <div className="nz-card p-4">
                <div className="text-xs uppercase tracking-widest text-white/50 mb-2">Print Location</div>
                <select value={location} onChange={e=>setLocation(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]">
                  {product.printLocations.map(s => (<option key={s} value={s}>{s}</option>))}
                </select>
              </div>
              <div className="nz-card p-4">
                <div className="text-xs uppercase tracking-widest text-white/50 mb-2">Print Size</div>
                <select value={printSize} onChange={e=>setPrintSize(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]">
                  {PRINT_SIZES.map(s => (<option key={s.id} value={s.id}>{s.label}</option>))}
                </select>
              </div>
              <div className="nz-card p-4">
                <div className="text-xs uppercase tracking-widest text-white/50 mb-2">Quantity</div>
                <input
                  type="number" min="1"
                  value={quantity}
                  onChange={e=>setQuantity(e.target.value)}
                  onBlur={e => {
                    const n = parseInt(e.target.value, 10)
                    if (!Number.isFinite(n) || n < 1) setQuantity(1)
                    else setQuantity(n)
                  }}
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"
                />
              </div>
            </div>

            <div className="nz-card p-5 space-y-3">
              <label className="flex items-center justify-between cursor-pointer">
                <div><div className="text-sm font-medium inline-flex items-center gap-2"><Layers className="w-4 h-4 text-[#A52443]"/>Print locations</div><div className="text-xs text-white/50">Auto-syncs with your designs · Each extra design +${product.extraLocationFee ?? 3}</div></div>
                <div className="flex items-center gap-2">
                  <button onClick={()=>setLocations(l=>Math.max(1, l-1))} className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/15 text-sm">−</button>
                  <span className="w-6 text-center font-semibold">{locations}</span>
                  <button onClick={()=>setLocations(l=>Math.min(5, l+1))} className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/15 text-sm">+</button>
                </div>
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <div><div className="text-sm font-medium inline-flex items-center gap-2"><Zap className="w-4 h-4 text-[#A52443]"/>Rush order</div><div className="text-xs text-white/50">2–3 business days · +30%</div></div>
                <input type="checkbox" checked={rush} onChange={e=>setRush(e.target.checked)} className="w-9 h-5 accent-[#7A1028]"/>
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <div><div className="text-sm font-medium inline-flex items-center gap-2"><Truck className="w-4 h-4 text-[#A52443]"/>Local pickup</div><div className="text-xs text-white/50">Free · St. Louis, MO</div></div>
                <input type="checkbox" checked={pickup} onChange={e=>setPickup(e.target.checked)} className="w-9 h-5 accent-[#7A1028]"/>
              </label>
            </div>

            <motion.div layout className="nz-card p-5 relative overflow-hidden">
              <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full" style={{background:'radial-gradient(circle,#7A102855,transparent 70%)'}}/>
              <div className="flex items-center gap-2 text-xs text-white/60"><Sparkles className="w-3.5 h-3.5 text-[#A52443]"/> AI Price Calculator · live</div>
              <div className="mt-3 flex items-end justify-between">
                <div>
                  <div className="text-4xl md:text-5xl font-semibold nz-orange-text">${quote.total.toFixed(2)}</div>
                  <div className="text-xs text-white/50 mt-1">${quote.unitPrice.toFixed(2)} each · {quote.turnaround}</div>
                </div>
                <div className="text-right text-xs text-white/60">
                  <div>Subtotal ${quote.subtotal.toFixed(2)}</div>
                  <div>Shipping ${quote.shipping.toFixed(2)}</div>
                  {quote.discountPct > 0 && <div className="text-[#A52443]">-{Math.round(quote.discountPct*100)}% qty discount</div>}
                </div>
              </div>
              {/* Design Counter — live breakdown of designs + additional design cost */}
              <div className="mt-3 pt-3 border-t border-white/5">
                <div className="text-[10px] uppercase tracking-widest text-white/40 mb-2 inline-flex items-center gap-1.5"><Layers className="w-3 h-3 text-[#A52443]"/>Design counter</div>
                <div className="grid grid-cols-2 gap-y-1 gap-x-3 text-[11px]">
                  <div className="text-white/60">Total designs</div><div className="text-right font-semibold text-white">{quote.designCount || 0}</div>
                  <div className="text-white/60">Included in base</div><div className="text-right text-white/70">{quote.includedDesigns}</div>
                  <div className="text-white/60">Extra designs</div><div className="text-right text-white/70">{quote.extraDesigns}</div>
                  <div className="text-white/60">Additional cost</div><div className="text-right text-[#A52443] font-semibold">+${(quote.extraDesigns * quote.additionalDesignFee).toFixed(2)}</div>
                  <div className="text-white/85 pt-1 border-t border-white/5 col-span-2 flex items-center justify-between"><span className="uppercase tracking-widest text-[10px] text-white/60">Updated total</span><span className="text-sm font-semibold nz-orange-text">${quote.total.toFixed(2)}</span></div>
                </div>
              </div>
              {/* Price breakdown */}
              <div className="mt-3 pt-3 border-t border-white/5 text-[11px] text-white/50 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                <div>{product.name} base — includes {quote.includedDesigns} design{quote.includedDesigns === 1 ? '' : 's'}</div><div className="text-right">${quote.basePrice.toFixed(2)}</div>
                {quote.printFee > 0 && (<><div>{quote.printSize.split(' (')[0]} print size</div><div className="text-right">+${quote.printFee.toFixed(2)}</div></>)}
                {quote.extraDesigns > 0 && (<><div>{quote.extraDesigns} additional design{quote.extraDesigns === 1 ? '' : 's'} × ${quote.additionalDesignFee.toFixed(2)}</div><div className="text-right">+${(quote.extraDesigns * quote.additionalDesignFee).toFixed(2)}</div></>)}
                {rush && (<><div>Rush upcharge</div><div className="text-right">×1.30</div></>)}
                {quote.discountPct > 0 && (<><div>Quantity discount</div><div className="text-right text-[#A52443]">−{Math.round(quote.discountPct*100)}%</div></>)}
              </div>
              <div className="mt-5 flex gap-2">
                <button onClick={handleAddToCart} disabled={saving || ((frontLayers.length + backLayers.length) === 0 && uploadedMockups.length === 0) || (uploadedMockups.length > 0 && !uploadConfirmed)} className="flex-1 nz-orange-btn py-3 rounded-full inline-flex items-center justify-center gap-2 disabled:opacity-50">
                  {addedToCart ? (<><Check className="w-4 h-4"/> Added</>) : saving ? (<><Loader2 className="w-4 h-4 animate-spin"/> Adding…</>) : (<><ShoppingBag className="w-4 h-4"/> Add to Cart</>)}
                </button>
                <button onClick={saveQuote} disabled={saving} className="nz-ghost-btn px-4 py-3 rounded-full inline-flex items-center gap-2" title="Save as quote">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin"/> : <PackageCheck className="w-4 h-4"/>}
                </button>
              </div>
              {addedToCart && <Link href="/checkout" className="block text-center mt-2 text-xs text-[#A52443] hover:underline">Go to checkout →</Link>}

              {/* Upload Your Own Mockup — alternative to designing in the studio */}
              <div className="mt-5 pt-5 border-t border-white/10">
                <div className="inline-flex items-center gap-1 p-1 rounded-full bg-black/40 border border-white/10 mb-3">
                  {[['studio','Design Studio'],['upload','Upload My Mockup']].map(([v, label]) => (
                    <button key={v} onClick={() => setMockupMethod(v)} className={`px-3 py-1.5 rounded-full text-[10px] tracking-[0.16em] font-semibold uppercase transition ${mockupMethod === v ? 'bg-gradient-to-r from-[#7A1028] to-[#A52443] text-white' : 'text-white/60 hover:text-white'}`}>{label}</button>
                  ))}
                </div>
                {mockupMethod === 'upload' && (
                  <div className="space-y-2">
                    {/* Social Media Order flag — tells the admin the design was pre-approved via Instagram/DM etc. */}
                    <label className="flex items-start gap-2 p-2.5 rounded-lg border border-white/10 bg-black/30 cursor-pointer text-[11px] text-white/80 hover:bg-black/40">
                      <input type="checkbox" checked={socialMediaOrder} onChange={e => setSocialMediaOrder(e.target.checked)} className="mt-0.5 accent-[#A52443]"/>
                      <span>
                        <span className="text-[#A52443] font-semibold">Social Media Order</span> — my design was already approved via Instagram, Facebook or DM. Skip the studio and use my uploaded files as-is.
                      </span>
                    </label>

                    {/* Multi-file upload dropzone */}
                    <label className="block relative rounded-xl border border-dashed border-white/20 bg-black/40 hover:border-[#A52443] p-4 text-center cursor-pointer transition">
                      {uploadingMockup ? (
                        <div className="inline-flex items-center gap-2 text-sm text-white/70"><Loader2 className="w-4 h-4 animate-spin"/> Uploading…</div>
                      ) : (
                        <div className="text-xs text-white/70">
                          <div className="text-[#A52443] font-semibold text-sm">Click to upload {uploadedMockups.length > 0 ? 'more files' : 'your finished mockup(s)'}</div>
                          <div className="mt-1 text-[10px] text-white/40">PNG, JPG, WEBP, PDF · max 100MB each · multiple files allowed</div>
                        </div>
                      )}
                      <input type="file" multiple accept="image/*,application/pdf" className="absolute inset-0 opacity-0 cursor-pointer" disabled={uploadingMockup} onChange={async (e) => {
                        const files = Array.from(e.target.files || []); e.target.value = ''
                        if (!files.length) return
                        setUploadError(''); setUploadingMockup(true)
                        try {
                          for (const f of files) {
                            if (f.size > 100 * 1024 * 1024) { setUploadError(`${f.name}: file too large (max 100MB)`); continue }
                            const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f) })
                            const rsp = await fetch('/api/upload-mockup', { method: 'POST', headers: { 'Content-Type':'application/json' }, body: JSON.stringify({ dataUrl }) })
                            const j = await rsp.json()
                            if (!rsp.ok) { setUploadError(j.error || 'Upload failed'); continue }
                            setUploadedMockups(prev => [...prev, { url: j.url, publicId: j.publicId, filename: f.name, mime: f.type, bytes: f.size }])
                          }
                        } finally { setUploadingMockup(false) }
                      }}/>
                    </label>

                    {/* Uploaded file list */}
                    {uploadedMockups.length > 0 && (
                      <div className="space-y-2 max-h-64 overflow-y-auto">
                        {uploadedMockups.map((m, idx) => (
                          <div key={idx} className="rounded-xl border border-white/10 bg-black/30 p-2.5 flex items-center gap-3">
                            {m.mime?.startsWith('image/') ? (
                              <img src={m.url} alt="" className="w-12 h-12 rounded object-cover bg-black/50 flex-shrink-0"/>
                            ) : (
                              <div className="w-12 h-12 rounded bg-[#7A1028]/20 flex items-center justify-center text-[#A52443] text-[10px] font-semibold flex-shrink-0">PDF</div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium truncate">{m.filename}</div>
                              <div className="text-[10px] text-white/40">{(m.bytes/1024).toFixed(0)} KB</div>
                            </div>
                            <button onClick={() => setUploadedMockups(prev => prev.filter((_, i) => i !== idx))} className="text-red-400 hover:text-red-300 text-xs p-1" aria-label="Remove file">×</button>
                          </div>
                        ))}
                      </div>
                    )}

                    {uploadError && <div className="text-[11px] text-red-400">{uploadError}</div>}
                    <textarea value={uploadNotes} onChange={e => setUploadNotes(e.target.value)} placeholder={socialMediaOrder ? 'Order notes: reference the DM thread, placement, deadline…' : 'Notes (placement, size, colors)…'} rows={2} className="w-full bg-black/50 border border-white/15 rounded-lg px-3 py-2 text-xs outline-none focus:border-[#A52443]"/>
                    {uploadedMockups.length > 0 && (
                      <label className="flex items-start gap-2 text-[11px] text-white/70 cursor-pointer">
                        <input type="checkbox" checked={uploadConfirmed} onChange={e => setUploadConfirmed(e.target.checked)} className="mt-0.5 accent-[#A52443]"/>
                        <span>I confirm that the uploaded mockup(s) represent the placement, size and design I want for my order.</span>
                      </label>
                    )}
                  </div>
                )}
              </div>

            </motion.div>

            <div className="mt-4">
              <CustomMockupUpload/>
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {uploadProgress.total > 0 && (
          <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 bg-black/70 backdrop-blur-md z-[70] flex items-center justify-center p-5">
            <motion.div initial={{scale:0.9, y:20, opacity:0}} animate={{scale:1, y:0, opacity:1}} exit={{scale:0.95, opacity:0}} className="nz-card max-w-sm w-full p-6 relative overflow-hidden">
              <div className="nz-orb" style={{width:180,height:180,background:'#7A1028',opacity:0.3,top:-60,right:-60}}/>
              <div className="relative">
                <div className="w-12 h-12 rounded-2xl flex items-center justify-center mb-4" style={{background:'linear-gradient(135deg,#7A1028,#A52443)'}}>
                  <Loader2 className="w-6 h-6 text-white animate-spin"/>
                </div>
                <div className="text-lg font-semibold text-white">Uploading HD design files…</div>
                <div className="text-xs text-white/50 mt-1">Your production-ready artwork is being securely uploaded so the printing team gets pixel-perfect files.</div>
                <div className="mt-4">
                  <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-[#7A1028] to-[#A52443] transition-all" style={{ width: `${Math.min(100, (uploadProgress.current / Math.max(1, uploadProgress.total)) * 100)}%` }}/>
                  </div>
                  <div className="text-[11px] text-white/60 mt-2">{uploadProgress.label || `${uploadProgress.current} / ${uploadProgress.total}`}</div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
        {savedQuote && (
          <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 bg-black/70 backdrop-blur-md z-[60] flex items-center justify-center p-5" onClick={()=>setSavedQuote(null)}>
            <motion.div initial={{scale:0.9, y:20, opacity:0}} animate={{scale:1, y:0, opacity:1}} exit={{scale:0.95, opacity:0}} className="nz-card max-w-md w-full p-8 relative overflow-hidden" onClick={e=>e.stopPropagation()}>
              <div className="nz-orb" style={{width:200,height:200,background:'#7A1028',opacity:0.35,top:-60,right:-60}}/>
              <div className="relative">
                <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4" style={{background:'linear-gradient(135deg,#7A1028,#A52443)'}}><Check className="w-7 h-7 text-black"/></div>
                <div className="text-2xl font-semibold nz-text-gradient">Quote saved!</div>
                <div className="text-white/60 text-sm mt-1">Your design is locked in. Share this code with our team.</div>
                <div className="mt-5 nz-glass rounded-xl p-4 text-center"><div className="text-xs uppercase tracking-widest text-white/50">Quote code</div><div className="text-3xl font-semibold nz-orange-text mt-1">{savedQuote.code}</div></div>
                <div className="mt-5 grid grid-cols-2 gap-3 text-sm"><div className="nz-glass rounded-xl p-3"><div className="text-white/50 text-xs">Total</div><div className="font-semibold">${savedQuote.quote?.total?.toFixed(2)}</div></div><div className="nz-glass rounded-xl p-3"><div className="text-white/50 text-xs">Turnaround</div><div className="font-semibold">{savedQuote.quote?.turnaround}</div></div></div>
                <div className="mt-6 flex gap-2">
                  <button className="nz-orange-btn flex-1 py-2.5 rounded-full text-sm" onClick={()=>setSavedQuote(null)}>Keep designing</button>
                  <Link href="/checkout" className="nz-ghost-btn flex-1 py-2.5 rounded-full text-sm text-center">View cart</Link>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <TryOnModal open={tryOnOpen} onClose={()=>setTryOnOpen(false)} layers={layers} garmentDark={isDarkGarment}/>
    </div>
  )
}
