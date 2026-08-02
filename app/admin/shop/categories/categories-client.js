'use client'
import { useEffect, useRef, useState } from 'react'
import { Loader2, Plus, X, Save, Trash2, GripVertical, Image as ImageIcon, Search, Upload, ChevronUp, ChevronDown } from 'lucide-react'
import ShopSubNav from '@/components/nz/shop-subnav'

function slugify(s) {
  return String(s || '').toLowerCase().trim().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 80)
}
function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file) })
}

const emptyCat = () => ({
  name: '', slug: '', description: '', imageUrl: '', imagePublicId: '',
  sortOrder: 100, active: true, seoTitle: '', seoDescription: '',
})

export default function CategoriesClient() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [flash, setFlash] = useState(null)
  const [q, setQ] = useState('')

  // Editor state
  const [editing, setEditing] = useState(null)      // category being edited (null = closed)
  const [creating, setCreating] = useState(false)   // adding new
  const [form, setForm] = useState(emptyCat())
  const [savingForm, setSavingForm] = useState(false)
  const [autoSlug, setAutoSlug] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const r = await fetch('/api/admin/shop/categories', { credentials: 'include', cache: 'no-store' })
      const j = await r.json()
      setRows(j.categories || [])
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const openCreate = () => { setForm(emptyCat()); setAutoSlug(true); setEditing(null); setCreating(true) }
  const openEdit = (c) => { setForm({ ...emptyCat(), ...c }); setAutoSlug(false); setEditing(c); setCreating(false) }
  const closeEditor = () => { setEditing(null); setCreating(false); setForm(emptyCat()) }

  useEffect(() => { if (creating && autoSlug && form.name) setForm(f => ({ ...f, slug: slugify(f.name) })) }, [form.name, autoSlug, creating])

  const uploadImage = async (file) => {
    if (!file) return
    if (!/^image\//.test(file.type)) { setFlash({ ok: false, msg: 'Please choose an image file.' }); return }
    if (file.size > 100 * 1024 * 1024) { setFlash({ ok: false, msg: 'Image too large (max 100MB).' }); return }
    try {
      const dataUrl = await readFileAsDataURL(file)
      const r = await fetch('/api/admin/upload-image', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dataUrl }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Upload failed')
      setForm(f => ({ ...f, imageUrl: j.url, imagePublicId: j.publicId }))
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
  }

  const save = async () => {
    setSavingForm(true)
    try {
      const payload = { ...form, sortOrder: Number(form.sortOrder) || 100, status: form.active ? 'active' : 'archived' }
      if (creating) {
        const r = await fetch('/api/admin/shop/categories', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        const j = await r.json()
        if (!r.ok) throw new Error(j.error || 'Save failed')
        setFlash({ ok: true, msg: 'Category created.' })
      } else {
        const r = await fetch(`/api/admin/shop/categories/${editing.id}`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        const j = await r.json()
        if (!r.ok) throw new Error(j.error || 'Save failed')
        setFlash({ ok: true, msg: 'Category updated.' })
      }
      closeEditor(); await load()
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setSavingForm(false); setTimeout(() => setFlash(null), 3500)
  }

  const remove = async (id) => {
    if (!confirm('Delete this category?')) return
    try {
      const r = await fetch(`/api/admin/shop/categories/${id}`, { method: 'DELETE', credentials: 'include' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Delete failed')
      setFlash({ ok: true, msg: 'Category deleted.' })
      await load()
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setTimeout(() => setFlash(null), 3500)
  }

  const move = async (idx, dir) => {
    const next = [...rows]
    const j = idx + dir
    if (j < 0 || j >= next.length) return
    ;[next[idx], next[j]] = [next[j], next[idx]]
    setRows(next)
    try {
      await fetch('/api/admin/shop/categories/reorder', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: next.map(x => x.id) }) })
    } catch (_e) { /* silent */ }
  }

  const filtered = rows.filter(c => !q || c.name.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="space-y-5">
      <ShopSubNav/>
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Products · Categories</div>
          <h1 className="mt-1 text-3xl font-semibold">Categories</h1>
          <p className="text-sm text-white/60 mt-1">Group products into browsable, filterable categories.</p>
        </div>
        <button onClick={openCreate} className="nz-primary-btn rounded-lg px-4 py-2 text-xs inline-flex items-center gap-1.5"><Plus className="w-3.5 h-3.5"/> Add Category</button>
      </div>

      {flash && <div className={`rounded-lg border px-4 py-2.5 text-sm ${flash.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/10 border-red-500/30 text-red-300'}`}>{flash.msg}</div>}

      <div className="nz-card p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search categories…" className="pl-9 pr-3 py-2.5 w-full bg-white/5 border border-white/10 rounded-lg text-sm outline-none focus:border-[#A52443]"/>
        </div>
      </div>

      <div className="nz-card overflow-hidden">
        {loading ? (
          <div className="p-14 text-center text-white/50 text-sm inline-flex items-center gap-2 w-full justify-center"><Loader2 className="w-4 h-4 animate-spin"/> Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="p-14 text-center text-white/60 text-sm">No categories yet. Click <span className="text-[#A52443] font-semibold">Add Category</span> to create your first.</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-[10px] uppercase tracking-widest text-white/50 border-b border-white/5">
              <tr>
                <th className="w-10"/>
                <th className="text-left px-3 py-3">Category</th>
                <th className="text-left px-3 py-3 hidden md:table-cell">Slug</th>
                <th className="text-left px-3 py-3">Sort</th>
                <th className="text-left px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c, i) => (
                <tr key={c.id} className="border-b border-white/5 last:border-none hover:bg-white/5">
                  <td className="pl-3">
                    <div className="flex flex-col">
                      <button onClick={() => move(i, -1)} disabled={i === 0} className="w-6 h-4 flex items-center justify-center text-white/40 hover:text-white disabled:opacity-20"><ChevronUp className="w-3 h-3"/></button>
                      <button onClick={() => move(i, +1)} disabled={i === filtered.length - 1} className="w-6 h-4 flex items-center justify-center text-white/40 hover:text-white disabled:opacity-20"><ChevronDown className="w-3 h-3"/></button>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-3">
                      {c.imageUrl ? <img src={c.imageUrl} alt="" className="w-10 h-10 rounded object-cover bg-black/30"/> : <div className="w-10 h-10 rounded bg-white/5 border border-white/10 flex items-center justify-center text-white/30"><ImageIcon className="w-4 h-4"/></div>}
                      <div>
                        <button onClick={() => openEdit(c)} className="font-medium hover:text-[#A52443] text-left">{c.name}</button>
                        {c.description && <div className="text-[11px] text-white/50 line-clamp-1 max-w-md">{c.description}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 hidden md:table-cell text-white/50 text-[11px] font-mono">/{c.slug}</td>
                  <td className="px-3 py-3 text-white/60 text-xs">{c.sortOrder}</td>
                  <td className="px-3 py-3">
                    {c.active !== false ? (
                      <span className="text-[10px] px-2 py-1 rounded-full font-semibold border bg-emerald-500/15 text-emerald-300 border-emerald-500/30">Active</span>
                    ) : (
                      <span className="text-[10px] px-2 py-1 rounded-full font-semibold border bg-white/5 text-white/50 border-white/10">Archived</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right whitespace-nowrap">
                    <button onClick={() => openEdit(c)} className="text-[11px] px-2 py-1 rounded hover:bg-white/10 text-white/70 hover:text-white mr-1">Edit</button>
                    <button onClick={() => remove(c.id)} className="w-7 h-7 inline-flex items-center justify-center rounded hover:bg-red-500/15 text-red-400 hover:text-red-300"><Trash2 className="w-3.5 h-3.5"/></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {(creating || editing) && (
        <Drawer onClose={closeEditor} title={creating ? 'New Category' : 'Edit Category'}>
          <div className="space-y-4">
            <Field label="Name *"><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Outdoor" className={inputCls}/></Field>
            <Field label="Slug" hint={<label className="text-[10px] text-white/40 inline-flex items-center gap-1"><input type="checkbox" checked={autoSlug} onChange={e => setAutoSlug(e.target.checked)} className="accent-[#A52443]"/> Auto</label>}>
              <input value={form.slug} onChange={e => { setAutoSlug(false); setForm({ ...form, slug: slugify(e.target.value) }) }} className={`${inputCls} font-mono`}/>
            </Field>
            <Field label="Description"><textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} rows={3} className={inputCls}/></Field>
            <Field label="Image">
              <label className="block relative aspect-[2/1] rounded-xl border border-dashed border-white/15 bg-black/40 overflow-hidden cursor-pointer hover:border-[#A52443] transition">
                {form.imageUrl ? (
                  <>
                    <img src={form.imageUrl} alt="" className="absolute inset-0 w-full h-full object-cover"/>
                    <button type="button" onClick={e => { e.preventDefault(); setForm({ ...form, imageUrl: '', imagePublicId: '' }) }} className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 border border-white/20 inline-flex items-center justify-center hover:bg-red-500/70"><X className="w-3.5 h-3.5"/></button>
                  </>
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center text-white/50 text-xs gap-2 flex-col">
                    <Upload className="w-6 h-6 text-[#A52443]"/> Click to upload
                    <div className="text-[10px] text-white/30">PNG · JPG · WebP · max 100MB</div>
                  </div>
                )}
                <input type="file" accept="image/*" className="absolute inset-0 opacity-0 cursor-pointer" onChange={e => e.target.files?.[0] && uploadImage(e.target.files[0])}/>
              </label>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Sort Order"><input type="number" value={form.sortOrder} onChange={e => setForm({ ...form, sortOrder: e.target.value })} className={inputCls}/></Field>
              <div className="flex items-end pb-2.5">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.active !== false} onChange={e => setForm({ ...form, active: e.target.checked })} className="accent-[#A52443]"/> Active</label>
              </div>
            </div>
            <div className="pt-4 border-t border-white/5">
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-3">SEO</div>
              <Field label="SEO Title" hint={<span className="text-[10px] text-white/40">{(form.seoTitle || '').length}/60</span>}>
                <input value={form.seoTitle} onChange={e => setForm({ ...form, seoTitle: e.target.value.slice(0, 60) })} placeholder="Outdoor T-shirts | Nomadz Gear" className={inputCls}/>
              </Field>
              <Field label="SEO Description" hint={<span className="text-[10px] text-white/40">{(form.seoDescription || '').length}/160</span>}>
                <textarea value={form.seoDescription} onChange={e => setForm({ ...form, seoDescription: e.target.value.slice(0, 160) })} rows={3} placeholder="Shop outdoor-themed pre-designed shirts from Nomadz Gear…" className={inputCls}/>
              </Field>
            </div>
          </div>
          <div className="pt-5 flex items-center gap-2 justify-end">
            <button onClick={closeEditor} className="nz-ghost-btn rounded-lg px-3 py-2 text-xs">Cancel</button>
            <button onClick={save} disabled={savingForm || !form.name} className="nz-primary-btn rounded-lg px-4 py-2 text-xs inline-flex items-center gap-1.5">
              {savingForm ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Save className="w-3.5 h-3.5"/>} Save
            </button>
          </div>
        </Drawer>
      )}
    </div>
  )
}

/* ---- Shared bits ---- */
const inputCls = 'w-full bg-black/50 border border-white/15 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443] transition'
function Field({ label, hint, children }) {
  return (
    <label className="block">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] uppercase tracking-widest text-white/60">{label}</span>
        {hint}
      </div>
      {children}
    </label>
  )
}
function Drawer({ children, onClose, title }) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button onClick={onClose} className="absolute inset-0 bg-black/60 backdrop-blur-sm"/>
      <div className="relative w-full max-w-md h-full bg-[#0d0d10] border-l border-white/10 overflow-y-auto p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <div className="text-lg font-semibold">{title}</div>
          <button onClick={onClose} className="w-8 h-8 inline-flex items-center justify-center rounded hover:bg-white/10"><X className="w-4 h-4"/></button>
        </div>
        {children}
      </div>
    </div>
  )
}
