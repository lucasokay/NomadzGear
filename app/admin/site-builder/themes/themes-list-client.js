'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Plus, Edit3, Trash2, Loader2, Copy, Palette, CheckCircle2, Circle, ArrowLeft } from 'lucide-react'

export default function ThemesListClient() {
  const [themes, setThemes] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(null) // theme id currently being mutated
  const [showNew, setShowNew] = useState(false)
  const [newName, setNewName] = useState('')

  const load = async () => {
    setLoading(true)
    try { const r = await fetch('/api/admin/builder/themes'); if (r.ok) { const j = await r.json(); setThemes(j.themes || []) } }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  const create = async () => {
    if (!newName) return
    setBusy('new')
    try {
      const r = await fetch('/api/admin/builder/themes', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ name: newName }) })
      const j = await r.json()
      if (j.id) { setShowNew(false); setNewName(''); await load(); window.location.href = `/admin/site-builder/themes/${j.id}` }
      else alert(j.error || 'Failed to create')
    } finally { setBusy(null) }
  }

  const duplicate = async (id) => {
    setBusy(id)
    try {
      const r = await fetch(`/api/admin/builder/themes/${id}/duplicate`, { method: 'POST' })
      const j = await r.json()
      if (j.theme?.id) window.location.href = `/admin/site-builder/themes/${j.theme.id}`
      else alert(j.error || 'Duplicate failed')
    } finally { setBusy(null) }
  }

  const publish = async (id) => {
    if (!confirm('Publish this theme? Every published /site/<slug> page will instantly use these tokens.')) return
    setBusy(id)
    try {
      const r = await fetch(`/api/admin/builder/themes/${id}/publish`, { method: 'POST' })
      const j = await r.json()
      if (j.theme) await load()
      else alert(j.error || 'Publish failed')
    } finally { setBusy(null) }
  }

  const del = async (id) => {
    if (!confirm('Delete this theme? This cannot be undone.')) return
    setBusy(id)
    try {
      const r = await fetch(`/api/admin/builder/themes/${id}`, { method: 'DELETE' })
      const j = await r.json().catch(()=>({}))
      if (r.ok) await load()
      else alert(j.error || 'Delete failed')
    } finally { setBusy(null) }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443] flex items-center gap-2">
            <Link href="/admin/site-builder" className="inline-flex items-center gap-1 hover:text-white/80"><ArrowLeft className="w-3 h-3"/>Site Builder</Link>
            <span className="text-white/30">/</span>
            <span>Themes</span>
          </div>
          <h1 className="text-3xl font-semibold flex items-center gap-2"><Palette className="w-7 h-7 text-[#A52443]"/>Global Design System</h1>
          <div className="text-sm text-white/60 mt-1">Colors, typography, spacing, radius, shadows &amp; button styles that power every <code className="font-mono text-white/80">/site/&lt;slug&gt;</code> Builder page.</div>
        </div>
        <button onClick={() => setShowNew(true)} className="nz-orange-btn px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2 flex-shrink-0"><Plus className="w-4 h-4"/>New theme</button>
      </div>

      {showNew && (
        <div className="nz-card p-5 space-y-3 max-w-xl">
          <h2 className="font-semibold">Create a new theme</h2>
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Theme name</div>
            <input value={newName} onChange={e=>setNewName(e.target.value)} placeholder="Winter Adventure 2026" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm"/>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={create} disabled={busy === 'new' || !newName} className="nz-orange-btn px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2">{busy === 'new' ? <><Loader2 className="w-4 h-4 animate-spin"/>Creating…</> : <><Plus className="w-4 h-4"/>Create</>}</button>
            <button onClick={()=>setShowNew(false)} className="nz-ghost-btn px-3 py-2 rounded-lg text-sm">Cancel</button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="nz-card p-8 text-center text-white/50"><Loader2 className="w-5 h-5 animate-spin inline mr-2"/>Loading themes…</div>
      ) : themes.length === 0 ? (
        <div className="nz-card p-10 text-center">
          <Palette className="w-10 h-10 text-white/40 mx-auto mb-3"/>
          <div className="font-semibold">No themes yet</div>
          <div className="text-sm text-white/60 mt-1">Click <b>New theme</b> to create your first design system.</div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {themes.map(t => (
            <div key={t.id} className="nz-card p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-widest text-white/50">{t.status}</div>
                  <div className="font-semibold truncate">{t.name}</div>
                </div>
                {t.isActive ? (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 inline-flex items-center gap-1"><CheckCircle2 className="w-3 h-3"/>Active</span>
                ) : (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/60 inline-flex items-center gap-1"><Circle className="w-3 h-3"/>Draft</span>
                )}
              </div>
              {/* Color swatches */}
              <div className="flex items-center gap-1.5">
                {['primary','secondary','accent','background','foreground'].map(k => (
                  <div key={k} title={k} className="w-6 h-6 rounded border border-white/20" style={{ background: t.tokens?.colors?.[k] || '#333' }}/>
                ))}
              </div>
              <div className="text-[10px] text-white/40">Updated {new Date(t.updatedAt).toLocaleString()}</div>
              <div className="flex items-center gap-1 pt-2 border-t border-white/10">
                <Link href={`/admin/site-builder/themes/${t.id}`} className="nz-orange-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1"><Edit3 className="w-3 h-3"/>Edit</Link>
                <button onClick={()=>duplicate(t.id)} disabled={busy === t.id} className="nz-ghost-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1"><Copy className="w-3 h-3"/>Duplicate</button>
                {!t.isActive && (
                  <button onClick={()=>publish(t.id)} disabled={busy === t.id} className="px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30">{busy === t.id ? <Loader2 className="w-3 h-3 animate-spin"/> : <CheckCircle2 className="w-3 h-3"/>}Publish</button>
                )}
                <button onClick={()=>del(t.id)} disabled={busy === t.id || t.isActive} title={t.isActive ? 'Publish another theme first' : 'Delete'} className="px-2 py-1.5 rounded text-xs text-red-300 hover:bg-red-500/10 ml-auto inline-flex items-center gap-1 disabled:opacity-30 disabled:cursor-not-allowed"><Trash2 className="w-3 h-3"/></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
