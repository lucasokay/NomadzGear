'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Save, Send, Eye, Loader2, X, Plus, Trash2, Image as ImageIcon, Upload, Copy as CopyIcon, Archive, Lock, ExternalLink, Check, ChevronDown, DollarSign, Info, FileText, Tag as TagIcon, Palette, Settings2 } from 'lucide-react'
import ShopSubNav from '@/components/nz/shop-subnav'

// Fallback constants — used ONLY if the global taxonomy collections are empty
// (which will never happen in practice because sizes auto-seed and admin manages the rest).
const FALLBACK_SIZES = [
  { code: 'YXS',  label: 'Youth XS',  group: 'Youth' },
  { code: 'YS',   label: 'Youth S',   group: 'Youth' },
  { code: 'YM',   label: 'Youth M',   group: 'Youth' },
  { code: 'YL',   label: 'Youth L',   group: 'Youth' },
  { code: 'YXL',  label: 'Youth XL',  group: 'Youth' },
  { code: 'S',    label: 'Adult S',   group: 'Adult' },
  { code: 'M',    label: 'Adult M',   group: 'Adult' },
  { code: 'L',    label: 'Adult L',   group: 'Adult' },
  { code: 'XL',   label: 'Adult XL',  group: 'Adult' },
  { code: '2XL',  label: 'Adult 2XL', group: 'Adult' },
  { code: '3XL',  label: 'Adult 3XL', group: 'Adult' },
  { code: '4XL',  label: 'Adult 4XL', group: 'Adult' },
  { code: '5XL',  label: 'Adult 5XL', group: 'Adult' },
]
const STATUS_OPTIONS = [
  { value: 'draft',     label: 'Draft' },
  { value: 'published', label: 'Published' },
  { value: 'hidden',    label: 'Hidden' },
  { value: 'sold_out',  label: 'Sold Out' },
  { value: 'archived',  label: 'Archived' },
]

function slugify(s) {
  return String(s || '').toLowerCase().trim().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 80)
}

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = reject
    r.readAsDataURL(file)
  })
}

const emptyDraft = () => ({
  title: '', slug: '', shortDescription: '', fullDescription: '',
  categoryId: null, categoryName: '', tags: [],
  status: 'draft', featured: false, bestSeller: false, newArrival: true, onSale: false,
  mainImageUrl: '', mainImagePublicId: '',
  mockupImages: [], designFile: null,
  basePrice: '', compareAtPrice: '', salePrice: '', cost: '',
  sizeUpcharges: { '2XL': 0, '3XL': 0, '4XL': 0, '5XL': 0 },
  taxable: true,
  colors: [], sizes: ['S', 'M', 'L', 'XL', '2XL'],
  material: '', brand: '', fit: '', neckStyle: '', sleeveLength: '',
  printMethod: 'DTF', careInstructions: '',
  processingTime: '1–3 business days', shippingTime: '2–5 business days',
  localPickupAvailable: true, returnPolicy: '',
  printWidth: '', printHeight: '', printLocation: 'Front',
  frontPrintFile: null, backPrintFile: null, sleevePrintFile: null,
  productionNotes: '', internalNotes: '',
})

export default function ProductForm({ mode = 'create', productId = null }) {
  const router = useRouter()
  const [form, setForm] = useState(emptyDraft())
  const [initial, setInitial] = useState(null)   // for edit: original snapshot
  const [loading, setLoading] = useState(mode === 'edit')
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [flash, setFlash] = useState(null)
  const [tab, setTab] = useState('basic')
  const [categories, setCategories] = useState([])
  const [autoSlug, setAutoSlug] = useState(mode === 'create')
  const [tagInput, setTagInput] = useState('')
  const [errors, setErrors] = useState({})
  // Dynamic taxonomy from Phase 2 collections
  const [globalColors, setGlobalColors] = useState([])
  const [globalSizes, setGlobalSizes] = useState(FALLBACK_SIZES.map((s, i) => ({ ...s, id: s.code, active: true, sortOrder: (i + 1) * 10 })))
  const [globalTags, setGlobalTags] = useState([])
  const [tagSuggestions, setTagSuggestions] = useState([])

  // load categories + colors + sizes + tags + product (edit)
  useEffect(() => {
    (async () => {
      try {
        const [cats, cols, szs, tgs] = await Promise.all([
          fetch('/api/admin/shop/categories', { credentials: 'include', cache: 'no-store' }).then(r => r.json()).catch(() => ({})),
          fetch('/api/admin/shop/colors',     { credentials: 'include', cache: 'no-store' }).then(r => r.json()).catch(() => ({})),
          fetch('/api/admin/shop/sizes',      { credentials: 'include', cache: 'no-store' }).then(r => r.json()).catch(() => ({})),
          fetch('/api/admin/shop/tags',       { credentials: 'include', cache: 'no-store' }).then(r => r.json()).catch(() => ({})),
        ])
        setCategories(cats.categories || [])
        if (Array.isArray(cols.colors)) setGlobalColors(cols.colors.filter(c => c.active !== false))
        if (Array.isArray(szs.sizes) && szs.sizes.length) setGlobalSizes(szs.sizes.filter(s => s.active !== false))
        if (Array.isArray(tgs.tags)) setGlobalTags(tgs.tags.filter(t => t.status !== 'inactive'))
      } catch (_e) { /* silent */ }
      if (mode === 'edit' && productId) {
        try {
          const p = await fetch(`/api/admin/shop/products/${productId}`, { credentials: 'include', cache: 'no-store' }).then(r => r.json())
          if (p?.id) {
            const merged = { ...emptyDraft(), ...p }
            // Normalize numeric fields to strings for inputs
            merged.basePrice = p.basePrice ?? ''
            merged.compareAtPrice = p.compareAtPrice ?? ''
            merged.salePrice = p.salePrice ?? ''
            merged.cost = p.cost ?? ''
            merged.sizeUpcharges = { '2XL': 0, '3XL': 0, '4XL': 0, '5XL': 0, ...(p.sizeUpcharges || {}) }
            setForm(merged)
            setInitial(merged)
            setAutoSlug(false)
          } else {
            setFlash({ ok: false, msg: 'Product not found.' })
          }
        } catch (_err) { setFlash({ ok: false, msg: 'Failed to load product.' }) }
      }
      setLoading(false)
    })()
  }, [])

  const update = (k, v) => setForm(prev => ({ ...prev, [k]: v }))

  // Auto-slug from title when creating
  useEffect(() => {
    if (autoSlug && form.title) update('slug', slugify(form.title))
  }, [form.title, autoSlug])

  // ---------- Upload helpers ----------
  const uploadImage = async (file) => {
    if (!file) return null
    if (!/^image\//.test(file.type)) throw new Error('Please choose an image file.')
    if (file.size > 100 * 1024 * 1024) throw new Error('Image too large (max 100MB).')
    const dataUrl = await readFileAsDataURL(file)
    const r = await fetch('/api/admin/upload-image', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl }),
    })
    const j = await r.json()
    if (!r.ok) throw new Error(j.error || 'Upload failed')
    return { url: j.url, publicId: j.publicId }
  }

  const uploadPrintFile = async (file) => {
    if (!file) return null
    if (file.size > 100 * 1024 * 1024) throw new Error('File too large (max 100MB).')
    const dataUrl = await readFileAsDataURL(file)
    const r = await fetch('/api/admin/upload-print-file', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl, originalName: file.name }),
    })
    const j = await r.json()
    if (!r.ok) throw new Error(j.error || 'Upload failed')
    return j.file
  }

  // ---------- Tags ----------
  const addTag = async (t) => {
    const clean = String(t || '').trim().toLowerCase()
    if (!clean) return
    if (form.tags.includes(clean)) return
    update('tags', [...form.tags, clean])
    // Best-effort: ensure tag exists in global taxonomy (idempotent — server returns existing on dup)
    try {
      const r = await fetch('/api/admin/shop/tags', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: clean }) })
      if (r.ok) {
        const j = await r.json()
        setGlobalTags(prev => prev.find(x => x.slug === j.slug) ? prev : [...prev, j])
      }
    } catch (_e) { /* silent */ }
  }
  const removeTag = (t) => update('tags', form.tags.filter(x => x !== t))
  const onTagKey = (e) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(tagInput); setTagInput(''); setTagSuggestions([]) }
    if (e.key === 'Backspace' && !tagInput && form.tags.length > 0) update('tags', form.tags.slice(0, -1))
  }
  useEffect(() => {
    const q = tagInput.trim().toLowerCase()
    if (!q) { setTagSuggestions([]); return }
    const sugg = globalTags.filter(t => !form.tags.includes(t.name) && (t.name.toLowerCase().includes(q) || t.slug.includes(q))).slice(0, 6)
    setTagSuggestions(sugg)
  }, [tagInput, globalTags, form.tags])

  // ---------- Category ----------
  const addCategoryInline = async () => {
    const name = prompt('New category name?')
    if (!name?.trim()) return
    try {
      const r = await fetch('/api/admin/shop/categories', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      setCategories(prev => [...prev, j])
      update('categoryId', j.id)
      update('categoryName', j.name)
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
  }

  // ---------- Colors ----------
  const addColorPreset = (preset) => {
    if (form.colors.find(c => c.hex.toLowerCase() === preset.hex.toLowerCase())) return
    update('colors', [...form.colors, { id: slugify(preset.name), name: preset.name, hex: preset.hex, mockupUrl: '' }])
  }
  const addCustomColor = async () => {
    const name = prompt('Color name?')
    if (!name) return
    const hex = prompt('Hex color (e.g. #1a2b3c)?', '#7A1028')
    if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) { setFlash({ ok: false, msg: 'Invalid hex.' }); return }
    // Also persist to global palette so this color is reusable in future products.
    try {
      const r = await fetch('/api/admin/shop/colors', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, hex, sortOrder: (globalColors.length + 1) * 10 }) })
      if (r.ok) {
        const j = await r.json()
        setGlobalColors(prev => prev.find(x => x.hex.toLowerCase() === j.hex.toLowerCase()) ? prev : [...prev, j])
      }
    } catch (_e) { /* silent — still add to this product below */ }
    update('colors', [...form.colors, { id: slugify(name), name, hex: hex.toLowerCase(), mockupUrl: '' }])
  }
  const removeColor = (idx) => update('colors', form.colors.filter((_, i) => i !== idx))
  const setColorMockup = async (idx, file) => {
    try {
      const res = await uploadImage(file)
      const next = [...form.colors]
      next[idx] = { ...next[idx], mockupUrl: res.url, mockupPublicId: res.publicId }
      update('colors', next)
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
  }

  // ---------- Save ----------
  const buildPayload = () => {
    const num = (v) => (v === '' || v == null ? null : Number(v))
    return {
      ...form,
      slug: form.slug || slugify(form.title),
      basePrice: num(form.basePrice) ?? 0,
      compareAtPrice: num(form.compareAtPrice),
      salePrice: num(form.salePrice),
      cost: num(form.cost),
      sizeUpcharges: Object.fromEntries(Object.entries(form.sizeUpcharges).map(([k, v]) => [k, Number(v) || 0])),
      printWidth: num(form.printWidth),
      printHeight: num(form.printHeight),
    }
  }

  const save = async ({ publish = false, silent = false } = {}) => {
    if (publish) setPublishing(true); else setSaving(true)
    setErrors({})
    try {
      const payload = buildPayload()
      if (publish) payload.status = 'published'

      let saved
      if (mode === 'create' || (mode === 'edit' && !initial)) {
        const r = await fetch('/api/admin/shop/products', {
          method: 'POST', credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        const j = await r.json()
        if (!r.ok) { setErrors(j.errors || {}); throw new Error(j.error || 'Save failed') }
        saved = j
        if (!silent) setFlash({ ok: true, msg: publish ? 'Product published successfully.' : 'Draft saved.' })
        // Move to edit mode
        router.replace(`/admin/shop/${saved.id}`)
      } else {
        const r = await fetch(`/api/admin/shop/products/${productId}`, {
          method: 'PATCH', credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        const j = await r.json()
        if (!r.ok) { setErrors(j.errors || {}); throw new Error(j.error || 'Save failed') }
        saved = j
        setInitial({ ...form, ...j })
        if (!silent) setFlash({ ok: true, msg: publish ? 'Product published.' : 'Changes saved.' })
      }
      return saved
    } catch (e) {
      setFlash({ ok: false, msg: e.message })
      return null
    } finally {
      setSaving(false); setPublishing(false)
      setTimeout(() => setFlash(null), 3500)
    }
  }

  const openPreview = async () => {
    // Auto-save first, then open the preview page
    const saved = await save({ silent: true })
    const id = saved?.id || productId
    if (id) window.open(`/admin/shop/preview/${id}`, '_blank', 'noopener')
  }

  const doAction = async (action) => {
    if (!productId) { setFlash({ ok: false, msg: 'Save the product first.' }); return }
    if (action === 'delete' && !confirm('Archive this product?')) return
    try {
      const url = action === 'delete' ? `/api/admin/shop/products/${productId}` : `/api/admin/shop/products/${productId}/${action}`
      const method = action === 'delete' ? 'DELETE' : 'POST'
      const r = await fetch(url, { method, credentials: 'include' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Action failed')
      if (action === 'duplicate' && j?.id) router.push(`/admin/shop/${j.id}`)
      else if (action === 'delete') router.push('/admin/shop')
      else setFlash({ ok: true, msg: `Product ${action}ed.` })
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setTimeout(() => setFlash(null), 3500)
  }

  if (loading) {
    return <div className="p-14 text-center text-white/50 text-sm inline-flex items-center gap-2 w-full justify-center"><Loader2 className="w-4 h-4 animate-spin"/> Loading product…</div>
  }

  return (
    <div className="space-y-5">
      <ShopSubNav/>
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div className="min-w-0">
          <Link href="/admin/shop" className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443] inline-flex items-center gap-1.5 hover:opacity-80"><ArrowLeft className="w-3 h-3"/> Products / {mode === 'create' ? 'New Product' : 'Edit Product'}</Link>
          <h1 className="mt-1 text-3xl font-semibold truncate">{mode === 'create' ? 'Add New Product' : (form.title || 'Untitled Product')}</h1>
          <p className="text-sm text-white/60 mt-1">
            {mode === 'create' ? 'Create a new pre-designed product for your store.' : (
              <span className="inline-flex items-center gap-2">
                <span className="font-mono text-white/70">{form.sku || '—'}</span>
                <span className="text-white/30">·</span>
                <span className="text-white/60">/shop/products/{form.slug}</span>
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={openPreview} disabled={saving || publishing} className="nz-ghost-btn rounded-lg px-3 py-2 text-xs inline-flex items-center gap-1.5"><Eye className="w-3.5 h-3.5"/> Preview</button>
          <button onClick={() => save({ publish: false })} disabled={saving || publishing} className="nz-ghost-btn rounded-lg px-3 py-2 text-xs inline-flex items-center gap-1.5">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Save className="w-3.5 h-3.5"/>} Save as Draft
          </button>
          <button onClick={() => save({ publish: true })} disabled={saving || publishing} className="nz-primary-btn rounded-lg px-4 py-2 text-xs inline-flex items-center gap-1.5">
            {publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Send className="w-3.5 h-3.5"/>} {form.status === 'published' ? 'Update & Republish' : 'Publish Product'}
          </button>
          {mode === 'edit' && (
            <div className="relative group">
              <button className="nz-ghost-btn rounded-lg px-3 py-2 text-xs inline-flex items-center gap-1.5"><ChevronDown className="w-3.5 h-3.5"/> More</button>
              <div className="absolute right-0 top-full mt-1 hidden group-hover:block z-20 w-52 bg-[#111] border border-white/10 rounded-lg shadow-xl p-1">
                <button onClick={() => doAction('duplicate')} className="w-full text-left px-3 py-2 text-xs rounded hover:bg-white/5 inline-flex items-center gap-2"><CopyIcon className="w-3.5 h-3.5"/> Duplicate</button>
                {form.status === 'published' ? (
                  <button onClick={() => doAction('unpublish')} className="w-full text-left px-3 py-2 text-xs rounded hover:bg-white/5 inline-flex items-center gap-2 text-amber-300"><Archive className="w-3.5 h-3.5"/> Unpublish</button>
                ) : null}
                <button onClick={() => doAction('archive')} className="w-full text-left px-3 py-2 text-xs rounded hover:bg-white/5 inline-flex items-center gap-2 text-white/70"><Archive className="w-3.5 h-3.5"/> Archive</button>
                <button onClick={() => doAction('delete')} className="w-full text-left px-3 py-2 text-xs rounded hover:bg-red-500/10 inline-flex items-center gap-2 text-red-300"><Trash2 className="w-3.5 h-3.5"/> Delete (Archive)</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {flash && (
        <div className={`rounded-lg border px-4 py-2.5 text-sm ${flash.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/10 border-red-500/30 text-red-300'}`}>{flash.msg}</div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-white/5 overflow-x-auto">
        {[
          { id: 'basic',    label: 'Basic Info',    icon: FileText },
          { id: 'images',   label: 'Images & Design', icon: ImageIcon },
          { id: 'pricing',  label: 'Pricing',       icon: DollarSign },
          { id: 'variants', label: 'Colors & Sizes', icon: Palette },
          { id: 'details',  label: 'Product Details', icon: Info },
          { id: 'internal', label: 'Internal Production', icon: Lock },
        ].map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`px-4 py-2.5 text-xs inline-flex items-center gap-1.5 border-b-2 -mb-px transition ${tab === t.id ? 'border-[#A52443] text-white' : 'border-transparent text-white/50 hover:text-white'}`}>
            <t.icon className="w-3.5 h-3.5"/> {t.label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="grid lg:grid-cols-[1fr_320px] gap-5">
        <div className="space-y-5 min-w-0">
          {tab === 'basic' && (
            <div className="nz-card p-5 space-y-4">
              <SectionTitle icon={FileText}>Basic Information</SectionTitle>
              <div className="grid md:grid-cols-2 gap-4">
                <Field label="Product Title *" error={errors.title}>
                  <input value={form.title} onChange={e => update('title', e.target.value)} placeholder="e.g. Camping Dad" className={inputCls}/>
                </Field>
                <Field label="Category" hint={<button onClick={addCategoryInline} className="text-[10px] text-[#A52443] hover:underline">+ Add new</button>}>
                  <select value={form.categoryId || ''} onChange={e => {
                    const id = e.target.value || null
                    const cat = categories.find(c => c.id === id)
                    update('categoryId', id)
                    update('categoryName', cat?.name || '')
                  }} className={inputCls}>
                    <option value="">— Select category —</option>
                    {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Field>
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                <Field label="URL Slug" error={errors.slug} hint={<label className="text-[10px] text-white/40 inline-flex items-center gap-1"><input type="checkbox" checked={autoSlug} onChange={e => setAutoSlug(e.target.checked)} className="accent-[#A52443]"/> Auto</label>}>
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-white/40 font-mono">/shop/products/</span>
                    <input value={form.slug} onChange={e => { setAutoSlug(false); update('slug', slugify(e.target.value)) }} placeholder="camping-dad" className={`${inputCls} font-mono`}/>
                  </div>
                </Field>
                <Field label="SKU" hint={<span className="text-[10px] text-white/40 inline-flex items-center gap-1"><Lock className="w-3 h-3"/> Auto-generated</span>}>
                  <input value={form.sku || (mode === 'create' ? '(assigned on save)' : '')} readOnly className={`${inputCls} font-mono text-white/60`}/>
                </Field>
              </div>
              <Field label="Short Description" hint={<span className="text-[10px] text-white/40">{(form.shortDescription || '').length}/280</span>}>
                <textarea value={form.shortDescription} onChange={e => update('shortDescription', e.target.value.slice(0, 280))} rows={2} placeholder="A short description that appears on product cards…" className={inputCls}/>
              </Field>
              <Field label="Full Description">
                <textarea value={form.fullDescription} onChange={e => update('fullDescription', e.target.value)} rows={8} placeholder="Write a detailed description about the product…" className={inputCls}/>
              </Field>
              <Field label="Tags" hint={<span className="text-[10px] text-white/40">Press Enter to add · <Link href="/admin/shop/tags" className="text-[#A52443] hover:underline">Manage</Link></span>}>
                <div className="relative">
                  <div className={`${inputCls} min-h-[44px] flex items-center flex-wrap gap-1.5 p-2`}>
                    {form.tags.map(t => {
                      const g = globalTags.find(x => x.name.toLowerCase() === t.toLowerCase() || x.slug === t)
                      return (
                        <span key={t} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] border" style={g?.color ? { background: g.color + '22', borderColor: g.color + '66', color: '#fff' } : { background: 'rgba(255,255,255,0.1)', borderColor: 'rgba(255,255,255,0.15)' }}>
                          {g?.color && <span className="w-1.5 h-1.5 rounded-full" style={{ background: g.color }}/>}
                          {t}
                          <button onClick={() => removeTag(t)} className="text-white/60 hover:text-red-300"><X className="w-3 h-3"/></button>
                        </span>
                      )
                    })}
                    <input value={tagInput} onChange={e => setTagInput(e.target.value)} onKeyDown={onTagKey} placeholder={form.tags.length ? '' : 'e.g. camping, dad, outdoor…'} className="flex-1 min-w-[140px] bg-transparent outline-none text-sm"/>
                  </div>
                  {tagSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 z-10 bg-[#111] border border-white/10 rounded-lg shadow-xl overflow-hidden">
                      {tagSuggestions.map(s => (
                        <button key={s.id} type="button" onMouseDown={e => { e.preventDefault(); addTag(s.name); setTagInput(''); setTagSuggestions([]) }} className="w-full text-left px-3 py-2 text-xs hover:bg-white/5 inline-flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full" style={{ background: s.color || '#A52443' }}/>
                          {s.name}
                          <span className="text-white/30 ml-auto font-mono">/{s.slug}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </Field>
            </div>
          )}

          {tab === 'images' && (
            <div className="nz-card p-5 space-y-6">
              <SectionTitle icon={ImageIcon}>Main Image</SectionTitle>
              <ImageBox
                label="Main product image *"
                value={form.mainImageUrl}
                onUpload={async (file) => {
                  try { const res = await uploadImage(file); update('mainImageUrl', res.url); update('mainImagePublicId', res.publicId) }
                  catch (e) { setFlash({ ok: false, msg: e.message }) }
                }}
                onClear={() => { update('mainImageUrl', ''); update('mainImagePublicId', '') }}
                large
              />
              <div>
                <SectionTitle icon={ImageIcon}>Mockup Images <span className="text-[10px] text-white/40 font-normal ml-2">({form.mockupImages.length} uploaded)</span></SectionTitle>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">
                  {form.mockupImages.map((m, i) => (
                    <div key={i} className="relative aspect-square rounded-xl border border-white/10 bg-black/40 overflow-hidden">
                      <img src={m.url} alt="" className="w-full h-full object-contain"/>
                      <button onClick={() => update('mockupImages', form.mockupImages.filter((_, j) => j !== i))} className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 border border-white/20 inline-flex items-center justify-center hover:bg-red-500/70"><X className="w-3.5 h-3.5"/></button>
                    </div>
                  ))}
                  <UploadBox
                    label="Add mockup"
                    onFile={async (file) => {
                      try { const res = await uploadImage(file); update('mockupImages', [...form.mockupImages, { url: res.url, publicId: res.publicId }]) }
                      catch (e) { setFlash({ ok: false, msg: e.message }) }
                    }}
                  />
                </div>
                <p className="text-[10px] text-white/40 mt-2">Upload 4–8 high quality mockup images. PNG/JPG/WebP up to 100MB each.</p>
              </div>
              <div>
                <SectionTitle icon={Lock}>Design File <span className="text-[10px] text-white/40 font-normal ml-2">Private — customers never see this</span></SectionTitle>
                <PrivateFileBox
                  label="Design file (PNG/SVG/AI/PSD)"
                  file={form.designFile}
                  onUpload={async (file) => {
                    try { const j = await uploadPrintFile(file); update('designFile', j) }
                    catch (e) { setFlash({ ok: false, msg: e.message }) }
                  }}
                  onClear={() => update('designFile', null)}
                />
              </div>
            </div>
          )}

          {tab === 'pricing' && (
            <div className="nz-card p-5 space-y-4">
              <SectionTitle icon={DollarSign}>Pricing</SectionTitle>
              <div className="grid md:grid-cols-3 gap-4">
                <Field label="Base Price ($) *" error={errors.basePrice}><input type="number" step="0.01" min="0" value={form.basePrice} onChange={e => update('basePrice', e.target.value)} placeholder="24.99" className={inputCls}/></Field>
                <Field label="Compare-At Price ($)" hint={<span className="text-[10px] text-white/40">was-price for strikethrough</span>}><input type="number" step="0.01" min="0" value={form.compareAtPrice} onChange={e => update('compareAtPrice', e.target.value)} placeholder="29.99" className={inputCls}/></Field>
                <Field label="Sale Price ($)" error={errors.salePrice} hint={<span className="text-[10px] text-white/40">optional — active if set</span>}><input type="number" step="0.01" min="0" value={form.salePrice} onChange={e => update('salePrice', e.target.value)} placeholder="19.99" className={inputCls}/></Field>
              </div>
              <div className="grid md:grid-cols-3 gap-4">
                <Field label="Cost ($)" hint={<span className="text-[10px] text-white/40">internal · not shown to customer</span>}><input type="number" step="0.01" min="0" value={form.cost} onChange={e => update('cost', e.target.value)} placeholder="12.00" className={inputCls}/></Field>
                <label className="flex items-center gap-2 text-sm self-end pb-2.5">
                  <input type="checkbox" checked={form.taxable} onChange={e => update('taxable', e.target.checked)} className="accent-[#A52443]"/>
                  Taxable product
                </label>
                <label className="flex items-center gap-2 text-sm self-end pb-2.5">
                  <input type="checkbox" checked={form.onSale} onChange={e => update('onSale', e.target.checked)} className="accent-[#A52443]"/>
                  Show &ldquo;Sale&rdquo; badge
                </label>
              </div>
              <div className="pt-2 border-t border-white/5">
                <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Size Upcharges</div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {['2XL', '3XL', '4XL', '5XL'].map(sz => (
                    <label key={sz} className="block">
                      <span className="text-xs text-white/60">{sz} Upcharge ($)</span>
                      <input type="number" step="0.01" min="0" value={form.sizeUpcharges[sz] ?? 0} onChange={e => update('sizeUpcharges', { ...form.sizeUpcharges, [sz]: e.target.value })} className={`${inputCls} mt-1`}/>
                    </label>
                  ))}
                </div>
                <p className="text-[10px] text-white/40 mt-2">Sizes S–XL charge Base Price. Bigger sizes add the upcharge amount on top.</p>
              </div>
            </div>
          )}

          {tab === 'variants' && (
            <div className="nz-card p-5 space-y-6">
              <SectionTitle icon={Palette}>Colors</SectionTitle>
              <div>
                <div className="text-xs text-white/60 mb-2 flex items-center justify-between">
                  <span>Quick-add from Global Palette{globalColors.length ? ` (${globalColors.length})` : ''}:</span>
                  <Link href="/admin/shop/colors" target="_blank" className="text-[10px] text-[#A52443] hover:underline inline-flex items-center gap-1"><ExternalLink className="w-3 h-3"/> Manage</Link>
                </div>
                {globalColors.length === 0 ? (
                  <div className="text-[11px] text-white/40 border border-dashed border-white/10 rounded-lg p-3">
                    No global colors defined yet. <Link href="/admin/shop/colors" className="text-[#A52443] hover:underline">Add colors →</Link> or use “Custom” below to add one directly to this product.
                  </div>
                ) : (
                  <div className="flex items-center flex-wrap gap-2">
                    {globalColors.map(p => {
                      const already = form.colors.find(c => c.hex.toLowerCase() === p.hex.toLowerCase())
                      return (
                        <button key={p.id || p.hex} onClick={() => addColorPreset(p)} disabled={!!already} title={p.name} className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] border ${already ? 'opacity-40 cursor-not-allowed border-white/10 bg-white/5' : 'border-white/15 bg-white/5 hover:bg-white/10'}`}>
                          <span className="w-3 h-3 rounded-full border border-white/25" style={{ background: p.hex }}/>
                          {p.name}
                        </button>
                      )
                    })}
                    <button onClick={addCustomColor} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] border border-[#A52443]/40 bg-[#A52443]/10 text-[#A52443] hover:bg-[#A52443]/20"><Plus className="w-3 h-3"/> Custom</button>
                  </div>
                )}
              </div>
              {form.colors.length > 0 ? (
                <div className="space-y-2">
                  {form.colors.map((c, i) => (
                    <div key={i} className="flex items-center gap-3 p-3 rounded-lg bg-white/5 border border-white/10">
                      <div className="w-9 h-9 rounded-lg border border-white/25 flex-shrink-0" style={{ background: c.hex }}/>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium">{c.name}</div>
                        <div className="text-[10px] text-white/40 font-mono">{c.hex}</div>
                      </div>
                      {c.mockupUrl ? (
                        <div className="relative w-12 h-12 rounded overflow-hidden bg-black/40 border border-white/10">
                          <img src={c.mockupUrl} alt="" className="w-full h-full object-contain"/>
                          <button onClick={() => update('colors', form.colors.map((x, j) => j === i ? { ...x, mockupUrl: '', mockupPublicId: '' } : x))} className="absolute inset-0 bg-black/60 opacity-0 hover:opacity-100 flex items-center justify-center text-white/80 text-[10px]">Remove</button>
                        </div>
                      ) : (
                        <label className="text-[10px] text-white/50 hover:text-white cursor-pointer border border-dashed border-white/15 rounded px-2 py-1">
                          <Upload className="w-3 h-3 inline mr-1"/> Mockup
                          <input type="file" accept="image/*" className="hidden" onChange={e => e.target.files?.[0] && setColorMockup(i, e.target.files[0])}/>
                        </label>
                      )}
                      <button onClick={() => removeColor(i)} className="w-8 h-8 rounded hover:bg-red-500/15 text-red-400 inline-flex items-center justify-center"><Trash2 className="w-3.5 h-3.5"/></button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 text-center text-white/40 text-xs border border-dashed border-white/10 rounded-lg">No colors added yet. Click a preset above to add one.</div>
              )}

              <SectionTitle icon={Settings2}>Sizes</SectionTitle>
              <div>
                <div className="text-xs text-white/60 mb-2 flex items-center justify-between">
                  <span>Toggle sizes offered for this product:</span>
                  <Link href="/admin/shop/sizes" target="_blank" className="text-[10px] text-[#A52443] hover:underline inline-flex items-center gap-1"><ExternalLink className="w-3 h-3"/> Manage</Link>
                </div>
                {(() => {
                  const groups = [...new Set(globalSizes.map(s => s.group))]
                  return groups.map(group => (
                    <div key={group} className="mb-3">
                      <div className="text-[10px] uppercase tracking-widest text-white/40 mb-1">{group}</div>
                      <div className="flex items-center flex-wrap gap-2">
                        {globalSizes.filter(s => s.group === group).map(s => {
                          const on = form.sizes.includes(s.code)
                          return (
                            <button key={s.code} onClick={() => update('sizes', on ? form.sizes.filter(x => x !== s.code) : [...form.sizes, s.code])} className={`px-3 py-1.5 rounded-md text-xs border ${on ? 'bg-[#A52443]/20 border-[#A52443]/40 text-white' : 'bg-white/5 border-white/10 text-white/50 hover:bg-white/10'}`}>
                              {s.code}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))
                })()}
              </div>
            </div>
          )}

          {tab === 'details' && (
            <div className="nz-card p-5 space-y-4">
              <SectionTitle icon={Info}>Product Details</SectionTitle>
              <div className="grid md:grid-cols-2 gap-4">
                <Field label="Material"><input value={form.material} onChange={e => update('material', e.target.value)} placeholder="100% cotton ring-spun" className={inputCls}/></Field>
                <Field label="Shirt Brand"><input value={form.brand} onChange={e => update('brand', e.target.value)} placeholder="Gildan / Bella+Canvas" className={inputCls}/></Field>
                <Field label="Fit"><input value={form.fit} onChange={e => update('fit', e.target.value)} placeholder="Unisex / Classic" className={inputCls}/></Field>
                <Field label="Neck Style"><input value={form.neckStyle} onChange={e => update('neckStyle', e.target.value)} placeholder="Crewneck" className={inputCls}/></Field>
                <Field label="Sleeve Length"><input value={form.sleeveLength} onChange={e => update('sleeveLength', e.target.value)} placeholder="Short Sleeve" className={inputCls}/></Field>
                <Field label="Print Method">
                  <select value={form.printMethod} onChange={e => update('printMethod', e.target.value)} className={inputCls}>
                    <option>DTF</option><option>DTG</option><option>Screen Print</option><option>Vinyl</option><option>Sublimation</option>
                  </select>
                </Field>
              </div>
              <Field label="Care Instructions">
                <textarea value={form.careInstructions} onChange={e => update('careInstructions', e.target.value)} rows={3} placeholder="Machine wash cold, inside out. Tumble dry low. Do not iron on print." className={inputCls}/>
              </Field>
              <div className="grid md:grid-cols-3 gap-4">
                <Field label="Processing Time"><input value={form.processingTime} onChange={e => update('processingTime', e.target.value)} className={inputCls}/></Field>
                <Field label="Shipping Time"><input value={form.shippingTime} onChange={e => update('shippingTime', e.target.value)} className={inputCls}/></Field>
                <label className="flex items-center gap-2 text-sm self-end pb-2.5">
                  <input type="checkbox" checked={form.localPickupAvailable} onChange={e => update('localPickupAvailable', e.target.checked)} className="accent-[#A52443]"/>
                  Local pickup available
                </label>
              </div>
              <Field label="Return Policy">
                <textarea value={form.returnPolicy} onChange={e => update('returnPolicy', e.target.value)} rows={3} placeholder="Custom items are non-returnable unless defective. Contact us within 7 days of delivery." className={inputCls}/>
              </Field>
            </div>
          )}

          {tab === 'internal' && (
            <div className="nz-card p-5 space-y-4">
              <SectionTitle icon={Lock}>Internal Production <span className="text-[10px] text-white/40 font-normal ml-2">Admin only</span></SectionTitle>
              <div className="grid md:grid-cols-3 gap-4">
                <Field label="Print Width (in)"><input type="number" step="0.1" min="0" value={form.printWidth} onChange={e => update('printWidth', e.target.value)} className={inputCls}/></Field>
                <Field label="Print Height (in)"><input type="number" step="0.1" min="0" value={form.printHeight} onChange={e => update('printHeight', e.target.value)} className={inputCls}/></Field>
                <Field label="Print Location">
                  <select value={form.printLocation} onChange={e => update('printLocation', e.target.value)} className={inputCls}>
                    <option>Front</option><option>Back</option><option>Left Chest</option><option>Right Chest</option><option>Sleeve</option><option>Front + Back</option>
                  </select>
                </Field>
              </div>
              <div className="grid md:grid-cols-3 gap-3">
                <PrivateFileBox label="Front print file" file={form.frontPrintFile} onUpload={async (f) => { try { update('frontPrintFile', await uploadPrintFile(f)) } catch (e) { setFlash({ ok: false, msg: e.message }) } }} onClear={() => update('frontPrintFile', null)} compact/>
                <PrivateFileBox label="Back print file"  file={form.backPrintFile}  onUpload={async (f) => { try { update('backPrintFile',  await uploadPrintFile(f)) } catch (e) { setFlash({ ok: false, msg: e.message }) } }} onClear={() => update('backPrintFile',  null)} compact/>
                <PrivateFileBox label="Sleeve print file" file={form.sleevePrintFile} onUpload={async (f) => { try { update('sleevePrintFile', await uploadPrintFile(f)) } catch (e) { setFlash({ ok: false, msg: e.message }) } }} onClear={() => update('sleevePrintFile', null)} compact/>
              </div>
              <Field label="Production Notes"><textarea value={form.productionNotes} onChange={e => update('productionNotes', e.target.value)} rows={4} placeholder="Placement, color adjustments, special instructions for print team…" className={inputCls}/></Field>
              <Field label="Internal Notes"><textarea value={form.internalNotes} onChange={e => update('internalNotes', e.target.value)} rows={3} placeholder="Any notes for the admin team." className={inputCls}/></Field>
            </div>
          )}
        </div>

        {/* Sidebar */}
        <aside className="space-y-5">
          <div className="nz-card p-5 space-y-4">
            <div className="text-[10px] uppercase tracking-widest text-white/50">Status & Visibility</div>
            <div>
              <div className="text-xs text-white/60 mb-1">Status</div>
              <select value={form.status} onChange={e => update('status', e.target.value)} className={inputCls}>
                {STATUS_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
            <div className="space-y-1 pt-2 border-t border-white/5">
              <div className="text-[10px] uppercase tracking-widest text-white/40">Flags</div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.featured} onChange={e => update('featured', e.target.checked)} className="accent-[#A52443]"/> Featured</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.bestSeller} onChange={e => update('bestSeller', e.target.checked)} className="accent-[#A52443]"/> Best Seller</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.newArrival} onChange={e => update('newArrival', e.target.checked)} className="accent-[#A52443]"/> New Arrival</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.onSale} onChange={e => update('onSale', e.target.checked)} className="accent-[#A52443]"/> On Sale</label>
            </div>
            {form.status === 'published' && (
              <div className="text-[11px] text-emerald-300 pt-3 border-t border-white/5 inline-flex items-center gap-1.5"><Check className="w-3.5 h-3.5"/> Live on the storefront</div>
            )}
          </div>

          {/* Live preview thumb */}
          <div className="nz-card p-5">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-3">Preview</div>
            <div className="aspect-square rounded-xl bg-black/40 border border-white/10 overflow-hidden flex items-center justify-center">
              {form.mainImageUrl ? <img src={form.mainImageUrl} alt="" className="w-full h-full object-contain"/> : <ImageIcon className="w-8 h-8 text-white/20"/>}
            </div>
            <div className="mt-3">
              <div className="text-sm font-medium truncate">{form.title || 'Untitled Product'}</div>
              <div className="text-sm mt-0.5">
                {form.salePrice ? <><span className="text-[#A52443] font-semibold">${Number(form.salePrice).toFixed(2)}</span> <span className="text-white/40 line-through text-xs">${Number(form.basePrice || 0).toFixed(2)}</span></> : <span className="font-semibold">${Number(form.basePrice || 0).toFixed(2)}</span>}
              </div>
              <div className="flex items-center gap-1 mt-2">
                {form.colors.slice(0, 5).map((c, i) => <span key={i} className="w-3 h-3 rounded-full border border-white/25" style={{ background: c.hex }}/>)}
                {form.colors.length > 5 && <span className="text-[10px] text-white/50">+{form.colors.length - 5}</span>}
              </div>
            </div>
          </div>

          {mode === 'edit' && form.slug && (
            <Link href={`/admin/shop/preview/${productId}`} target="_blank" className="nz-ghost-btn rounded-lg px-3 py-2 text-xs inline-flex items-center gap-1.5 w-full justify-center"><ExternalLink className="w-3.5 h-3.5"/> Open Preview</Link>
          )}
        </aside>
      </div>
    </div>
  )
}

/* ----- Small helpers ----- */

const inputCls = 'w-full bg-black/50 border border-white/15 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443] transition'

function SectionTitle({ icon: Icon, children }) {
  return (
    <div className="text-[13px] font-semibold text-white/85 inline-flex items-center gap-2">
      <Icon className="w-4 h-4 text-[#A52443]"/> {children}
    </div>
  )
}

function Field({ label, hint, error, children }) {
  return (
    <label className="block">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] uppercase tracking-widest text-white/60">{label}</span>
        {hint}
      </div>
      {children}
      {error && <div className="text-[11px] text-red-300 mt-1">{error}</div>}
    </label>
  )
}

function ImageBox({ label, value, onUpload, onClear, large = false }) {
  const [busy, setBusy] = useState(false)
  const inputRef = useRef(null)
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-white/60 mb-1">{label}</div>
      <label className={`relative block rounded-xl border border-dashed border-white/15 bg-black/40 overflow-hidden cursor-pointer hover:border-[#A52443] transition ${large ? 'aspect-[4/3]' : 'aspect-square'}`}>
        {value ? (
          <>
            <img src={value} alt="" className="absolute inset-0 w-full h-full object-contain"/>
            <button type="button" onClick={e => { e.preventDefault(); onClear() }} className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 border border-white/20 inline-flex items-center justify-center hover:bg-red-500/70"><X className="w-3.5 h-3.5"/></button>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-white/50 text-xs gap-2">
            {busy ? <Loader2 className="w-6 h-6 animate-spin text-[#A52443]"/> : <ImageIcon className="w-8 h-8 text-[#A52443]"/>}
            <div>{busy ? 'Uploading…' : 'Click to upload'}</div>
            <div className="text-[10px] text-white/30">PNG · JPG · WebP · max 100MB</div>
          </div>
        )}
        <input ref={inputRef} type="file" accept="image/*" className="absolute inset-0 opacity-0 cursor-pointer" disabled={busy} onChange={async e => {
          const f = e.target.files?.[0]; if (!f) return
          setBusy(true)
          try { await onUpload(f) } finally { setBusy(false); if (inputRef.current) inputRef.current.value = '' }
        }}/>
      </label>
    </div>
  )
}

function UploadBox({ label = 'Upload', onFile }) {
  const [busy, setBusy] = useState(false)
  const inputRef = useRef(null)
  return (
    <label className="relative aspect-square rounded-xl border border-dashed border-white/15 bg-black/30 cursor-pointer hover:border-[#A52443] flex items-center justify-center text-white/50 text-xs gap-2">
      {busy ? <Loader2 className="w-4 h-4 animate-spin"/> : <Plus className="w-5 h-5"/>}
      <span>{busy ? 'Uploading…' : label}</span>
      <input ref={inputRef} type="file" accept="image/*" className="absolute inset-0 opacity-0 cursor-pointer" disabled={busy} onChange={async e => {
        const f = e.target.files?.[0]; if (!f) return
        setBusy(true)
        try { await onFile(f) } finally { setBusy(false); if (inputRef.current) inputRef.current.value = '' }
      }}/>
    </label>
  )
}

function PrivateFileBox({ label, file, onUpload, onClear, compact = false }) {
  const [busy, setBusy] = useState(false)
  const [busyDl, setBusyDl] = useState(false)
  const inputRef = useRef(null)
  const download = async () => {
    if (!file?.publicId) return
    setBusyDl(true)
    try {
      const r = await fetch('/api/admin/shop/print-file-url', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ publicId: file.publicId, resourceType: file.resourceType, format: file.format }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      window.open(j.url, '_blank', 'noopener')
    } catch (e) { alert(e.message) }
    setBusyDl(false)
  }
  return (
    <div className={`rounded-xl border border-dashed ${file ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-white/15 bg-black/40'} p-4 ${compact ? '' : ''}`}>
      <div className="text-[10px] uppercase tracking-widest text-white/60 mb-2 inline-flex items-center gap-1"><Lock className="w-3 h-3"/> {label}</div>
      {file ? (
        <div>
          <div className="text-sm font-medium truncate">{file.originalName || file.publicId?.split('/').pop()}</div>
          <div className="text-[10px] text-white/50 mt-0.5">{(file.bytes / 1024 / 1024).toFixed(2)} MB · {file.format?.toUpperCase()} · authenticated</div>
          <div className="flex items-center gap-2 mt-2">
            <button onClick={download} disabled={busyDl} className="text-[11px] text-[#A52443] hover:underline inline-flex items-center gap-1">{busyDl ? <Loader2 className="w-3 h-3 animate-spin"/> : <ExternalLink className="w-3 h-3"/>} Download</button>
            <button onClick={onClear} className="text-[11px] text-red-300 hover:underline inline-flex items-center gap-1"><X className="w-3 h-3"/> Remove</button>
          </div>
        </div>
      ) : (
        <label className="block cursor-pointer text-center py-4">
          <input ref={inputRef} type="file" className="hidden" disabled={busy} onChange={async e => {
            const f = e.target.files?.[0]; if (!f) return
            setBusy(true)
            try { await onUpload(f) } finally { setBusy(false); if (inputRef.current) inputRef.current.value = '' }
          }}/>
          {busy ? <Loader2 className="w-5 h-5 mx-auto animate-spin text-[#A52443]"/> : <Upload className="w-5 h-5 mx-auto text-white/50"/>}
          <div className="text-xs text-white/60 mt-1">{busy ? 'Uploading…' : 'Click to upload'}</div>
          <div className="text-[10px] text-white/30 mt-0.5">Private — max 100MB</div>
        </label>
      )}
    </div>
  )
}
