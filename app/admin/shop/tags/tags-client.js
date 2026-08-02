'use client'
import { useEffect, useState } from 'react'
import { Loader2, Plus, Trash2, Search, Save, X } from 'lucide-react'
import ShopSubNav from '@/components/nz/shop-subnav'

function slugify(s) {
  return String(s || '').toLowerCase().trim().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 80)
}

export default function TagsClient() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [flash, setFlash] = useState(null)
  const [q, setQ] = useState('')
  const [newTag, setNewTag] = useState({ name: '', color: '#A52443' })
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(null)

  const load = async () => {
    setLoading(true)
    try {
      const r = await fetch('/api/admin/shop/tags', { credentials: 'include', cache: 'no-store' })
      const j = await r.json()
      setRows(j.tags || [])
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const add = async () => {
    if (!newTag.name.trim()) return
    setBusy(true)
    try {
      const r = await fetch('/api/admin/shop/tags', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: newTag.name.trim(), color: newTag.color, status: 'active' }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      setNewTag({ name: '', color: '#A52443' })
      setFlash({ ok: true, msg: 'Tag added.' })
      await load()
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setBusy(false); setTimeout(() => setFlash(null), 3000)
  }
  const patch = async (id, updates) => {
    try {
      const r = await fetch(`/api/admin/shop/tags/${id}`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updates) })
      if (!r.ok) throw new Error((await r.json()).error || 'Failed')
      await load()
    } catch (e) { setFlash({ ok: false, msg: e.message }); setTimeout(() => setFlash(null), 3000) }
  }
  const remove = async (id) => {
    if (!confirm('Delete this tag?')) return
    try {
      const r = await fetch(`/api/admin/shop/tags/${id}`, { method: 'DELETE', credentials: 'include' })
      if (!r.ok) throw new Error((await r.json()).error || 'Failed')
      await load()
    } catch (e) { setFlash({ ok: false, msg: e.message }); setTimeout(() => setFlash(null), 3000) }
  }

  const filtered = rows.filter(t => !q || t.name.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="space-y-5">
      <ShopSubNav/>
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Products · Tags</div>
          <h1 className="mt-1 text-3xl font-semibold">Global Tags</h1>
          <p className="text-sm text-white/60 mt-1">Tags help customers filter products. They also appear on product cards.</p>
        </div>
      </div>

      {flash && <div className={`rounded-lg border px-4 py-2.5 text-sm ${flash.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/10 border-red-500/30 text-red-300'}`}>{flash.msg}</div>}

      {/* Add form */}
      <div className="nz-card p-4">
        <div className="text-[10px] uppercase tracking-widest text-white/60 mb-3">Add Tag</div>
        <div className="flex items-end gap-2 flex-wrap">
          <label className="block">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Name</div>
            <input value={newTag.name} onChange={e => setNewTag({ ...newTag, name: e.target.value })} placeholder="e.g. camping" className="w-56 bg-black/50 border border-white/15 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
          </label>
          <label className="block">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Color</div>
            <div className="inline-flex items-center gap-2 bg-black/50 border border-white/15 rounded-lg px-2 py-1.5">
              <input type="color" value={newTag.color} onChange={e => setNewTag({ ...newTag, color: e.target.value })} className="w-8 h-7 cursor-pointer bg-transparent border-none"/>
              <input value={newTag.color} onChange={e => setNewTag({ ...newTag, color: e.target.value })} className="w-24 bg-transparent text-sm outline-none font-mono"/>
            </div>
          </label>
          <button onClick={add} disabled={busy || !newTag.name.trim()} className="nz-primary-btn rounded-lg px-4 py-2 text-xs inline-flex items-center gap-1.5">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Plus className="w-3.5 h-3.5"/>} Add
          </button>
        </div>
      </div>

      <div className="nz-card p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search tags…" className="pl-9 pr-3 py-2.5 w-full bg-white/5 border border-white/10 rounded-lg text-sm outline-none focus:border-[#A52443]"/>
        </div>
      </div>

      <div className="nz-card overflow-hidden">
        {loading ? (
          <div className="p-14 text-center text-white/50 text-sm inline-flex items-center gap-2 w-full justify-center"><Loader2 className="w-4 h-4 animate-spin"/> Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="p-14 text-center text-white/60 text-sm">No tags yet. Add tags above.</div>
        ) : (
          <div className="p-5 flex items-center flex-wrap gap-2">
            {filtered.map(t => (
              <div key={t.id} className={`group inline-flex items-center gap-2 rounded-full pl-2.5 pr-1 py-1 text-xs border ${t.status === 'active' ? 'bg-white/5 border-white/15' : 'bg-white/[0.02] border-white/10 opacity-60'}`}>
                <span className="w-2.5 h-2.5 rounded-full border border-white/20" style={{ background: t.color || '#A52443' }}/>
                <button onClick={() => setEditing(t)} className="hover:text-[#A52443]">{t.name}</button>
                <span className="text-white/30 font-mono text-[10px]">/{t.slug}</span>
                <button onClick={() => patch(t.id, { status: t.status === 'active' ? 'inactive' : 'active' })} className="text-white/40 hover:text-white text-[10px] px-1">
                  {t.status === 'active' ? '●' : '○'}
                </button>
                <button onClick={() => remove(t.id)} className="w-5 h-5 inline-flex items-center justify-center rounded-full hover:bg-red-500/15 text-red-400 hover:text-red-300 opacity-0 group-hover:opacity-100 transition"><X className="w-3 h-3"/></button>
              </div>
            ))}
          </div>
        )}
      </div>

      {editing && (
        <TagEditor tag={editing} onClose={() => setEditing(null)} onSave={async (updates) => { await patch(editing.id, updates); setEditing(null) }}/>
      )}
    </div>
  )
}

function TagEditor({ tag, onClose, onSave }) {
  const [name, setName] = useState(tag.name)
  const [color, setColor] = useState(tag.color || '#A52443')
  const [status, setStatus] = useState(tag.status || 'active')
  const [busy, setBusy] = useState(false)
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button onClick={onClose} className="absolute inset-0 bg-black/60 backdrop-blur-sm"/>
      <div className="relative w-full max-w-md h-full bg-[#0d0d10] border-l border-white/10 overflow-y-auto p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <div className="text-lg font-semibold">Edit Tag</div>
          <button onClick={onClose} className="w-8 h-8 inline-flex items-center justify-center rounded hover:bg-white/10"><X className="w-4 h-4"/></button>
        </div>
        <div className="space-y-4">
          <label className="block">
            <div className="text-[10px] uppercase tracking-widest text-white/60 mb-1">Name</div>
            <input value={name} onChange={e => setName(e.target.value)} className="w-full bg-black/50 border border-white/15 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
            <div className="text-[10px] text-white/40 mt-1 font-mono">Slug: /{slugify(name)}</div>
          </label>
          <label className="block">
            <div className="text-[10px] uppercase tracking-widest text-white/60 mb-1">Color</div>
            <div className="inline-flex items-center gap-2 bg-black/50 border border-white/15 rounded-lg px-2 py-1.5">
              <input type="color" value={color} onChange={e => setColor(e.target.value)} className="w-8 h-7 cursor-pointer bg-transparent border-none"/>
              <input value={color} onChange={e => setColor(e.target.value)} className="w-32 bg-transparent text-sm outline-none font-mono"/>
            </div>
          </label>
          <label className="block">
            <div className="text-[10px] uppercase tracking-widest text-white/60 mb-1">Status</div>
            <select value={status} onChange={e => setStatus(e.target.value)} className="w-full bg-black/50 border border-white/15 rounded-lg px-3 py-2.5 text-sm outline-none">
              <option value="active">Active</option><option value="inactive">Inactive</option>
            </select>
          </label>
        </div>
        <div className="pt-5 flex items-center gap-2 justify-end">
          <button onClick={onClose} className="nz-ghost-btn rounded-lg px-3 py-2 text-xs">Cancel</button>
          <button onClick={async () => { setBusy(true); await onSave({ name, slug: slugify(name), color, status }); setBusy(false) }} disabled={busy || !name.trim()} className="nz-primary-btn rounded-lg px-4 py-2 text-xs inline-flex items-center gap-1.5">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Save className="w-3.5 h-3.5"/>} Save
          </button>
        </div>
      </div>
    </div>
  )
}
