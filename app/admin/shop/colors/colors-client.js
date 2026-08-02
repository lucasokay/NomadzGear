'use client'
import { useEffect, useState } from 'react'
import { Loader2, Plus, Save, Trash2, X, ChevronUp, ChevronDown, Search } from 'lucide-react'
import ShopSubNav from '@/components/nz/shop-subnav'

const DEFAULT_PRESETS = [
  { name: 'Black', hex: '#0e0e11' }, { name: 'White', hex: '#f6f6f4' },
  { name: 'Sport Gray', hex: '#c9cbcc' }, { name: 'Sand', hex: '#e0cfa8' },
  { name: 'Natural', hex: '#e5d9b8' }, { name: 'Military Green', hex: '#4a5031' },
  { name: 'Forest Green', hex: '#2b4a2f' }, { name: 'Sage', hex: '#a3b58e' },
  { name: 'Cherry Red', hex: '#a4212b' }, { name: 'Maroon', hex: '#5b1a1a' },
  { name: 'Navy', hex: '#161f3d' }, { name: 'Royal Blue', hex: '#2440a8' },
  { name: 'Light Blue', hex: '#a9c9e2' }, { name: 'Pink', hex: '#f4b5cb' },
  { name: 'Hot Pink', hex: '#e63a89' }, { name: 'Yellow', hex: '#f2d040' },
  { name: 'Orange', hex: '#e88530' }, { name: 'Purple', hex: '#6d3fa0' },
  { name: 'Brown', hex: '#6b4a2b' },
]

export default function ColorsClient() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [flash, setFlash] = useState(null)
  const [q, setQ] = useState('')
  const [newColor, setNewColor] = useState({ name: '', hex: '#A52443' })
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const r = await fetch('/api/admin/shop/colors', { credentials: 'include', cache: 'no-store' })
      const j = await r.json()
      setRows(j.colors || [])
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const addColor = async (name, hex) => {
    const cleanHex = String(hex).trim()
    if (!name?.trim()) { setFlash({ ok: false, msg: 'Name required.' }); return }
    if (!/^#[0-9a-f]{6}$/i.test(cleanHex)) { setFlash({ ok: false, msg: 'Invalid hex.' }); return }
    setBusy(true)
    try {
      const r = await fetch('/api/admin/shop/colors', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim(), hex: cleanHex, sortOrder: (rows.length + 1) * 10 }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      setFlash({ ok: true, msg: 'Color added.' })
      setNewColor({ name: '', hex: '#A52443' })
      await load()
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setBusy(false)
    setTimeout(() => setFlash(null), 3000)
  }

  const patch = async (id, updates) => {
    try {
      const r = await fetch(`/api/admin/shop/colors/${id}`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updates) })
      if (!r.ok) throw new Error((await r.json()).error || 'Failed')
      await load()
    } catch (e) { setFlash({ ok: false, msg: e.message }); setTimeout(() => setFlash(null), 3000) }
  }
  const remove = async (id) => {
    if (!confirm('Delete this color?')) return
    try {
      const r = await fetch(`/api/admin/shop/colors/${id}`, { method: 'DELETE', credentials: 'include' })
      if (!r.ok) throw new Error((await r.json()).error || 'Failed')
      await load()
    } catch (e) { setFlash({ ok: false, msg: e.message }); setTimeout(() => setFlash(null), 3000) }
  }
  const move = async (idx, dir) => {
    const next = [...rows]
    const j = idx + dir; if (j < 0 || j >= next.length) return
    ;[next[idx], next[j]] = [next[j], next[idx]]
    setRows(next)
    try { await fetch('/api/admin/shop/colors/reorder', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: next.map(x => x.id) }) }) } catch (_e) { /* silent */ }
  }

  const filtered = rows.filter(c => !q || c.name.toLowerCase().includes(q.toLowerCase()) || c.hex.includes(q.toLowerCase()))

  const missingPresets = DEFAULT_PRESETS.filter(p => !rows.find(c => c.hex.toLowerCase() === p.hex.toLowerCase()))

  return (
    <div className="space-y-5">
      <ShopSubNav/>
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Products · Colors</div>
          <h1 className="mt-1 text-3xl font-semibold">Global Colors</h1>
          <p className="text-sm text-white/60 mt-1">Manage the color palette used across all pre-designed products.</p>
        </div>
      </div>

      {flash && <div className={`rounded-lg border px-4 py-2.5 text-sm ${flash.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/10 border-red-500/30 text-red-300'}`}>{flash.msg}</div>}

      {/* Add form */}
      <div className="nz-card p-4">
        <div className="text-[10px] uppercase tracking-widest text-white/60 mb-3">Add Color</div>
        <div className="flex items-end gap-2 flex-wrap">
          <label className="block">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Name</div>
            <input value={newColor.name} onChange={e => setNewColor({ ...newColor, name: e.target.value })} placeholder="e.g. Vintage Blue" className="w-48 bg-black/50 border border-white/15 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
          </label>
          <label className="block">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Hex</div>
            <div className="inline-flex items-center gap-2 bg-black/50 border border-white/15 rounded-lg px-2 py-1.5">
              <input type="color" value={newColor.hex} onChange={e => setNewColor({ ...newColor, hex: e.target.value })} className="w-8 h-7 cursor-pointer bg-transparent border-none"/>
              <input value={newColor.hex} onChange={e => setNewColor({ ...newColor, hex: e.target.value })} className="w-24 bg-transparent text-sm outline-none font-mono"/>
            </div>
          </label>
          <button onClick={() => addColor(newColor.name, newColor.hex)} disabled={busy || !newColor.name} className="nz-primary-btn rounded-lg px-4 py-2 text-xs inline-flex items-center gap-1.5">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Plus className="w-3.5 h-3.5"/>} Add
          </button>
        </div>
        {missingPresets.length > 0 && (
          <div className="mt-3 pt-3 border-t border-white/5">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Quick add from presets</div>
            <div className="flex items-center flex-wrap gap-2">
              {missingPresets.map(p => (
                <button key={p.hex} onClick={() => addColor(p.name, p.hex)} className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] border border-white/15 bg-white/5 hover:bg-white/10">
                  <span className="w-3 h-3 rounded-full border border-white/25" style={{ background: p.hex }}/>
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Search */}
      <div className="nz-card p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search colors…" className="pl-9 pr-3 py-2.5 w-full bg-white/5 border border-white/10 rounded-lg text-sm outline-none focus:border-[#A52443]"/>
        </div>
      </div>

      <div className="nz-card overflow-hidden">
        {loading ? (
          <div className="p-14 text-center text-white/50 text-sm inline-flex items-center gap-2 w-full justify-center"><Loader2 className="w-4 h-4 animate-spin"/> Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="p-14 text-center text-white/60 text-sm">No colors yet. Add colors above.</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-[10px] uppercase tracking-widest text-white/50 border-b border-white/5">
              <tr>
                <th className="w-10"/>
                <th className="text-left px-3 py-3">Color</th>
                <th className="text-left px-3 py-3">Hex</th>
                <th className="text-left px-3 py-3">Sort</th>
                <th className="text-left px-3 py-3">Active</th>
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
                      <div className="w-9 h-9 rounded-lg border border-white/25 flex-shrink-0" style={{ background: c.hex }}/>
                      <InlineText value={c.name} onSave={v => patch(c.id, { name: v })}/>
                    </div>
                  </td>
                  <td className="px-3 py-3 font-mono text-xs text-white/70">
                    <div className="inline-flex items-center gap-2 bg-black/50 border border-white/10 rounded-md px-2 py-1">
                      <input type="color" value={c.hex} onChange={e => patch(c.id, { hex: e.target.value })} className="w-5 h-5 cursor-pointer bg-transparent border-none"/>
                      <span>{c.hex.toUpperCase()}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-white/60 text-xs">{c.sortOrder}</td>
                  <td className="px-3 py-3">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={c.active !== false} onChange={e => patch(c.id, { active: e.target.checked })} className="accent-[#A52443]"/>
                      <span className="text-xs text-white/70">{c.active !== false ? 'Active' : 'Inactive'}</span>
                    </label>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <button onClick={() => remove(c.id)} className="w-7 h-7 inline-flex items-center justify-center rounded hover:bg-red-500/15 text-red-400 hover:text-red-300"><Trash2 className="w-3.5 h-3.5"/></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function InlineText({ value, onSave }) {
  const [v, setV] = useState(value)
  const [editing, setEditing] = useState(false)
  useEffect(() => setV(value), [value])
  if (!editing) return <button onClick={() => setEditing(true)} className="text-left font-medium hover:text-[#A52443]">{value}</button>
  return (
    <div className="inline-flex items-center gap-1">
      <input autoFocus value={v} onChange={e => setV(e.target.value)} onBlur={() => { setEditing(false); if (v !== value) onSave(v) }} onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { setV(value); setEditing(false) } }} className="bg-black/50 border border-[#A52443] rounded px-2 py-0.5 text-sm outline-none"/>
    </div>
  )
}
