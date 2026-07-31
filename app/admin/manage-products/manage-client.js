'use client'
import { useEffect, useMemo, useState } from 'react'
import { Plus, Trash2, Search, Loader2, X, Check, ImagePlus, ArrowUp, ArrowDown, RefreshCw, Shirt } from 'lucide-react'

const PRODUCT_OPTIONS = [
  { id: 'tshirt', label: 'T-Shirt' },
  { id: 'tote',   label: 'Canvas Tote Bag' },
  { id: 'wallet', label: 'Canvas Wallet' },
]

async function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = reject
    r.readAsDataURL(file)
  })
}

function slugify(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40)
}

export default function ManageClient() {
  const [colors, setColors] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [productFilter, setProductFilter] = useState('all')
  const [editing, setEditing] = useState(null) // null or the color object; {} for new
  const [saving, setSaving] = useState(false)
  const [flash, setFlash] = useState(null)

  async function load() {
    setLoading(true)
    try {
      const r = await fetch('/api/admin/product-colors', { credentials: 'include', cache: 'no-store' })
      const j = await r.json()
      setColors(Array.isArray(j.colors) ? j.colors : [])
    } catch (_) { setColors([]) }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const filtered = useMemo(() => {
    let out = colors
    if (productFilter !== 'all') out = out.filter(c => c.productId === productFilter)
    if (q.trim()) {
      const t = q.toLowerCase()
      out = out.filter(c => (c.name || '').toLowerCase().includes(t) || (c.slug || '').includes(t) || (c.hex || '').includes(t))
    }
    return out
  }, [colors, q, productFilter])

  function newColor(productId = 'tshirt') {
    setEditing({ productId, name: '', slug: '', hex: '#7A1028', frontImageUrl: '', backImageUrl: '', active: true, displayOrder: 100 })
  }

  async function save(payload) {
    setSaving(true)
    try {
      const isEdit = !!payload.id
      const url = isEdit ? `/api/admin/product-colors/${payload.id}` : '/api/admin/product-colors'
      const r = await fetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Save failed')
      setFlash({ ok: true, msg: isEdit ? 'Color updated.' : 'Color added.' })
      setEditing(null)
      await load()
    } catch (e) {
      setFlash({ ok: false, msg: e.message })
    }
    setSaving(false)
    setTimeout(() => setFlash(null), 3500)
  }

  async function archive(id) {
    if (!confirm('Archive this color? It will be removed from customer selections but preserved in order history.')) return
    await fetch(`/api/admin/product-colors/${id}`, { method: 'DELETE', credentials: 'include' })
    await load()
  }
  async function toggleActive(c) {
    await save({ id: c.id, active: !c.active })
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Products</div>
          <h1 className="mt-1 text-3xl font-semibold">Manage Products</h1>
          <p className="text-sm text-white/60 mt-1">Add, edit, or archive product colors. New colors appear automatically in Studio.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={load} className="nz-ghost-btn rounded-lg px-3 py-2 text-xs inline-flex items-center gap-1.5"><RefreshCw className="w-3.5 h-3.5"/> Refresh</button>
          <button onClick={() => newColor(productFilter === 'all' ? 'tshirt' : productFilter)} className="nz-primary-btn rounded-lg px-3 py-2 text-xs inline-flex items-center gap-1.5"><Plus className="w-3.5 h-3.5"/> Add New Color</button>
        </div>
      </div>

      {flash && (
        <div className={`rounded-lg border px-4 py-2.5 text-sm ${flash.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/10 border-red-500/30 text-red-300'}`}>{flash.msg}</div>
      )}

      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
          <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search color, slug or hex…" className="pl-9 pr-3 py-2.5 w-full bg-white/5 border border-white/10 rounded-lg text-sm outline-none focus:border-[#A52443]"/>
        </div>
        <select value={productFilter} onChange={e=>setProductFilter(e.target.value)} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none">
          <option value="all">All products</option>
          {PRODUCT_OPTIONS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </div>

      <div className="nz-card overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-white/50 text-sm">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <Shirt className="w-6 h-6 mx-auto text-white/30 mb-2"/>
            <div className="text-white/60 text-sm">No dynamic colors yet. Click “Add New Color” to add one. Hardcoded product colors continue to work as fallback.</div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-[10px] uppercase tracking-widest text-white/50 border-b border-white/5">
                <tr>
                  <th className="text-left px-3 py-3">Product</th>
                  <th className="text-left px-3 py-3">Color</th>
                  <th className="text-left px-3 py-3 hidden md:table-cell">Slug / Hex</th>
                  <th className="text-left px-3 py-3">Front</th>
                  <th className="text-left px-3 py-3 hidden md:table-cell">Back</th>
                  <th className="text-left px-3 py-3">Status</th>
                  <th className="text-left px-3 py-3 hidden lg:table-cell">Updated</th>
                  <th className="px-3 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(c => (
                  <tr key={c.id} className="border-b border-white/5 last:border-none hover:bg-white/5">
                    <td className="px-3 py-3 text-white/70 text-xs">{PRODUCT_OPTIONS.find(p=>p.id===c.productId)?.label || c.productId}</td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-5 h-5 rounded-full border border-white/25" style={{background:c.hex}}/>
                        <span className="font-medium">{c.name}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 hidden md:table-cell text-white/50 text-[11px] font-mono">{c.slug} · {c.hex}</td>
                    <td className="px-3 py-3">{c.frontImageUrl ? <img src={c.frontImageUrl} alt="" className="w-10 h-10 rounded object-contain bg-black/30"/> : <span className="text-white/30 text-xs">—</span>}</td>
                    <td className="px-3 py-3 hidden md:table-cell">{c.backImageUrl ? <img src={c.backImageUrl} alt="" className="w-10 h-10 rounded object-contain bg-black/30"/> : <span className="text-white/30 text-xs">—</span>}</td>
                    <td className="px-3 py-3">
                      <button onClick={()=>toggleActive(c)} className={`text-[11px] px-2 py-1 rounded-full font-semibold ${c.active ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' : 'bg-white/5 text-white/50 border border-white/10'}`}>
                        {c.active ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="px-3 py-3 hidden lg:table-cell text-white/40 text-[11px]">{c.updatedAt ? new Date(c.updatedAt).toLocaleDateString() : '—'}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <button onClick={()=>setEditing(c)} className="text-xs text-white/70 hover:text-white mr-3">Edit</button>
                      <button onClick={()=>archive(c.id)} className="text-xs text-red-400 hover:text-red-300 inline-flex items-center gap-1"><Trash2 className="w-3 h-3"/> Archive</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && <ColorForm initial={editing} onCancel={()=>setEditing(null)} onSave={save} saving={saving}/>}
    </div>
  )
}

function ColorForm({ initial, onCancel, onSave, saving }) {
  const [form, setForm] = useState({
    id: initial.id,
    productId: initial.productId || 'tshirt',
    name: initial.name || '',
    slug: initial.slug || '',
    hex: initial.hex || '#7A1028',
    frontImageUrl: initial.frontImageUrl || '',
    backImageUrl: initial.backImageUrl || '',
    active: initial.active !== false,
    displayOrder: Number.isFinite(initial.displayOrder) ? initial.displayOrder : 100,
  })
  const [autoSlug, setAutoSlug] = useState(!initial.id)
  const [uploading, setUploading] = useState({ front: false, back: false })
  const [err, setErr] = useState('')

  function update(k, v) { setForm(prev => ({ ...prev, [k]: v })) }

  async function handleUpload(kind, file) {
    if (!file) return
    if (!/^image\//.test(file.type)) { setErr('Please choose an image file.'); return }
    if (file.size > 100 * 1024 * 1024) { setErr('Image too large (max 100MB).'); return }
    setErr('')
    setUploading(u => ({ ...u, [kind]: true }))
    try {
      const dataUrl = await readFileAsDataURL(file)
      const r = await fetch('/api/admin/upload-image', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Upload failed')
      update(kind === 'front' ? 'frontImageUrl' : 'backImageUrl', j.url)
    } catch (e) {
      setErr(e.message)
    }
    setUploading(u => ({ ...u, [kind]: false }))
  }

  function handleSubmit(e) {
    e.preventDefault()
    setErr('')
    if (!form.name.trim()) { setErr('Color name is required.'); return }
    if (!/^#[0-9a-f]{6}$/i.test(form.hex.trim())) { setErr('Hex must be like #1a2b3c.'); return }
    if (!form.frontImageUrl) { setErr('Front image is required.'); return }
    const payload = { ...form, slug: form.slug || slugify(form.name) }
    onSave(payload)
  }

  const displayedSlug = autoSlug ? slugify(form.name) : form.slug

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto" onClick={onCancel}>
      <div className="bg-[#0D0D0D] border border-white/10 rounded-2xl w-full max-w-2xl my-8" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-white/5">
          <div>
            <div className="text-[10px] tracking-[0.28em] uppercase text-[#A52443] font-semibold">{form.id ? 'Edit' : 'New'}</div>
            <div className="text-lg font-semibold">{form.id ? 'Edit color' : 'Add product color'}</div>
          </div>
          <button onClick={onCancel} className="w-8 h-8 rounded-lg hover:bg-white/5 inline-flex items-center justify-center"><X className="w-4 h-4"/></button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid md:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-[10px] uppercase tracking-widest text-white/60">Product</span>
              <select value={form.productId} disabled={!!form.id} onChange={e=>update('productId', e.target.value)} className="mt-1 w-full bg-black/50 border border-white/15 rounded-lg px-3 py-2.5 text-sm outline-none disabled:opacity-50">
                {PRODUCT_OPTIONS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-[10px] uppercase tracking-widest text-white/60">Display order</span>
              <input type="number" value={form.displayOrder} onChange={e=>update('displayOrder', Number(e.target.value) || 0)} className="mt-1 w-full bg-black/50 border border-white/15 rounded-lg px-3 py-2.5 text-sm outline-none"/>
            </label>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-[10px] uppercase tracking-widest text-white/60">Color name *</span>
              <input value={form.name} onChange={e=>{ update('name', e.target.value); if (autoSlug) update('slug', slugify(e.target.value)) }} placeholder="e.g. Royal Blue" className="mt-1 w-full bg-black/50 border border-white/15 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
            </label>
            <label className="block">
              <span className="text-[10px] uppercase tracking-widest text-white/60">Slug</span>
              <input value={displayedSlug} onChange={e=>{ setAutoSlug(false); update('slug', slugify(e.target.value)) }} placeholder="royal_blue" className="mt-1 w-full bg-black/50 border border-white/15 rounded-lg px-3 py-2.5 text-sm outline-none font-mono"/>
            </label>
          </div>

          <label className="block">
            <span className="text-[10px] uppercase tracking-widest text-white/60">Hex color *</span>
            <div className="mt-1 flex items-center gap-2">
              <input type="color" value={form.hex} onChange={e=>update('hex', e.target.value)} className="h-11 w-14 bg-transparent border border-white/15 rounded-lg cursor-pointer"/>
              <input value={form.hex} onChange={e=>update('hex', e.target.value)} placeholder="#7A1028" className="flex-1 bg-black/50 border border-white/15 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443] font-mono"/>
              <div className="w-11 h-11 rounded-lg border border-white/20" style={{background:form.hex}}/>
            </div>
          </label>

          <div className="grid md:grid-cols-2 gap-4">
            <ImageUpload label="Front image *" url={form.frontImageUrl} uploading={uploading.front} onFile={f=>handleUpload('front', f)} onClear={()=>update('frontImageUrl','')}/>
            <ImageUpload label="Back image (optional)" url={form.backImageUrl} uploading={uploading.back} onFile={f=>handleUpload('back', f)} onClear={()=>update('backImageUrl','')}/>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.active} onChange={e=>update('active', e.target.checked)} className="accent-[#A52443]"/>
            Active (visible to customers)
          </label>

          {err && <div className="text-xs text-red-400">{err}</div>}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/5">
            <button type="button" onClick={onCancel} className="nz-ghost-btn px-4 py-2 rounded-full text-xs">Cancel</button>
            <button type="submit" disabled={saving} className="nz-primary-btn px-5 py-2 rounded-full text-xs inline-flex items-center gap-2">
              {saving ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/> Saving…</> : <><Check className="w-3.5 h-3.5"/> {form.id ? 'Save changes' : 'Add color'}</>}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function ImageUpload({ label, url, uploading, onFile, onClear }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-white/60 mb-1">{label}</div>
      <label className="relative aspect-square block rounded-xl border border-dashed border-white/15 bg-black/40 overflow-hidden cursor-pointer hover:border-[#A52443] transition">
        {url ? (
          <>
            <img src={url} alt="" className="absolute inset-0 w-full h-full object-contain"/>
            <button type="button" onClick={e => { e.preventDefault(); onClear() }} className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 border border-white/20 inline-flex items-center justify-center hover:bg-red-500/70"><X className="w-3.5 h-3.5"/></button>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-white/50 text-xs gap-2">
            {uploading ? <Loader2 className="w-6 h-6 animate-spin text-[#A52443]"/> : <ImagePlus className="w-6 h-6 text-[#A52443]"/>}
            <div>{uploading ? 'Uploading…' : 'Click to upload'}</div>
            <div className="text-[10px] text-white/30">PNG/WebP/JPG · max 100MB</div>
          </div>
        )}
        <input type="file" accept="image/*" onChange={e => onFile(e.target.files?.[0])} className="absolute inset-0 opacity-0 cursor-pointer" disabled={uploading}/>
      </label>
    </div>
  )
}
