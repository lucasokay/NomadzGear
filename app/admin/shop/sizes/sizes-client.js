'use client'
import { useEffect, useState } from 'react'
import { Loader2, Plus, Trash2, ChevronUp, ChevronDown } from 'lucide-react'
import ShopSubNav from '@/components/nz/shop-subnav'

export default function SizesClient() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [flash, setFlash] = useState(null)
  const [newSize, setNewSize] = useState({ code: '', label: '', group: 'Adult' })
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const r = await fetch('/api/admin/shop/sizes', { credentials: 'include', cache: 'no-store' })
      const j = await r.json()
      setRows(j.sizes || [])
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const add = async () => {
    if (!newSize.code || !newSize.label) { setFlash({ ok: false, msg: 'Code and label required.' }); return }
    setBusy(true)
    try {
      const r = await fetch('/api/admin/shop/sizes', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...newSize, sortOrder: (rows.length + 1) * 10 }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      setFlash({ ok: true, msg: 'Size added.' })
      setNewSize({ code: '', label: '', group: 'Adult' })
      await load()
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setBusy(false); setTimeout(() => setFlash(null), 3000)
  }
  const patch = async (id, updates) => {
    try {
      const r = await fetch(`/api/admin/shop/sizes/${id}`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updates) })
      if (!r.ok) throw new Error((await r.json()).error || 'Failed')
      await load()
    } catch (e) { setFlash({ ok: false, msg: e.message }); setTimeout(() => setFlash(null), 3000) }
  }
  const remove = async (id) => {
    if (!confirm('Delete this size? Products already using it will still reference it until removed.')) return
    try {
      const r = await fetch(`/api/admin/shop/sizes/${id}`, { method: 'DELETE', credentials: 'include' })
      if (!r.ok) throw new Error((await r.json()).error || 'Failed')
      await load()
    } catch (e) { setFlash({ ok: false, msg: e.message }); setTimeout(() => setFlash(null), 3000) }
  }
  const move = async (idx, dir) => {
    const next = [...rows]; const j = idx + dir; if (j < 0 || j >= next.length) return
    ;[next[idx], next[j]] = [next[j], next[idx]]
    setRows(next)
    try { await fetch('/api/admin/shop/sizes/reorder', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: next.map(x => x.id) }) }) } catch (_e) { /* silent */ }
  }

  const groups = ['Youth', 'Adult', ...new Set(rows.map(r => r.group).filter(g => g !== 'Youth' && g !== 'Adult'))]

  return (
    <div className="space-y-5">
      <ShopSubNav/>
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Products · Sizes</div>
          <h1 className="mt-1 text-3xl font-semibold">Global Sizes</h1>
          <p className="text-sm text-white/60 mt-1">Manage sizes offered across all pre-designed products.</p>
        </div>
      </div>

      {flash && <div className={`rounded-lg border px-4 py-2.5 text-sm ${flash.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/10 border-red-500/30 text-red-300'}`}>{flash.msg}</div>}

      <div className="nz-card p-4">
        <div className="text-[10px] uppercase tracking-widest text-white/60 mb-3">Add Size</div>
        <div className="flex items-end gap-2 flex-wrap">
          <label className="block">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Code</div>
            <input value={newSize.code} onChange={e => setNewSize({ ...newSize, code: e.target.value.toUpperCase() })} placeholder="6XL" className="w-24 bg-black/50 border border-white/15 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443] font-mono uppercase"/>
          </label>
          <label className="block">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Label</div>
            <input value={newSize.label} onChange={e => setNewSize({ ...newSize, label: e.target.value })} placeholder="Adult 6XL" className="w-48 bg-black/50 border border-white/15 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
          </label>
          <label className="block">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Group</div>
            <select value={newSize.group} onChange={e => setNewSize({ ...newSize, group: e.target.value })} className="bg-black/50 border border-white/15 rounded-lg px-3 py-2 text-sm outline-none">
              <option>Youth</option><option>Adult</option>
            </select>
          </label>
          <button onClick={add} disabled={busy || !newSize.code || !newSize.label} className="nz-primary-btn rounded-lg px-4 py-2 text-xs inline-flex items-center gap-1.5">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Plus className="w-3.5 h-3.5"/>} Add
          </button>
        </div>
      </div>

      {loading ? (
        <div className="nz-card p-14 text-center text-white/50 text-sm inline-flex items-center gap-2 w-full justify-center"><Loader2 className="w-4 h-4 animate-spin"/> Loading…</div>
      ) : (
        groups.map(group => {
          const items = rows.filter(r => r.group === group)
          if (items.length === 0) return null
          return (
            <div key={group} className="nz-card overflow-hidden">
              <div className="px-4 py-3 border-b border-white/5 text-[10px] uppercase tracking-widest text-white/60">{group}</div>
              <table className="w-full text-sm">
                <thead className="text-[10px] uppercase tracking-widest text-white/40 border-b border-white/5">
                  <tr>
                    <th className="w-10"/>
                    <th className="text-left px-3 py-2">Code</th>
                    <th className="text-left px-3 py-2">Label</th>
                    <th className="text-left px-3 py-2">Sort</th>
                    <th className="text-left px-3 py-2">Active</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((s) => {
                    const globalIdx = rows.findIndex(r => r.id === s.id)
                    return (
                      <tr key={s.id} className="border-b border-white/5 last:border-none hover:bg-white/5">
                        <td className="pl-3">
                          <div className="flex flex-col">
                            <button onClick={() => move(globalIdx, -1)} disabled={globalIdx === 0} className="w-6 h-4 flex items-center justify-center text-white/40 hover:text-white disabled:opacity-20"><ChevronUp className="w-3 h-3"/></button>
                            <button onClick={() => move(globalIdx, +1)} disabled={globalIdx === rows.length - 1} className="w-6 h-4 flex items-center justify-center text-white/40 hover:text-white disabled:opacity-20"><ChevronDown className="w-3 h-3"/></button>
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-xs text-white/85">{s.code}</td>
                        <td className="px-3 py-2 text-white/85">{s.label}</td>
                        <td className="px-3 py-2 text-white/60 text-xs">{s.sortOrder}</td>
                        <td className="px-3 py-2">
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input type="checkbox" checked={s.active !== false} onChange={e => patch(s.id, { active: e.target.checked })} className="accent-[#A52443]"/>
                            <span className="text-xs text-white/70">{s.active !== false ? 'Active' : 'Inactive'}</span>
                          </label>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button onClick={() => remove(s.id)} className="w-7 h-7 inline-flex items-center justify-center rounded hover:bg-red-500/15 text-red-400 hover:text-red-300"><Trash2 className="w-3.5 h-3.5"/></button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )
        })
      )}
    </div>
  )
}
