'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Plus, Edit3, Trash2, ExternalLink, Loader2, Copy, Layout, Globe, ClipboardList } from 'lucide-react'

export default function BuilderListClient() {
  const [pages, setPages] = useState([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newSlug, setNewSlug] = useState('')

  const load = async () => {
    setLoading(true)
    try { const r = await fetch('/api/admin/builder/pages'); if (r.ok) { const j = await r.json(); setPages(j.pages || []) } }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  const create = async () => {
    if (!newTitle) return
    setCreating(true)
    try {
      const r = await fetch('/api/admin/builder/pages', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ title: newTitle, slug: newSlug || newTitle }) })
      const j = await r.json()
      if (j.id) { setShowNew(false); setNewTitle(''); setNewSlug(''); await load(); window.location.href = `/admin/site-builder/${j.id}` }
      else alert(j.error || 'Failed to create')
    } finally { setCreating(false) }
  }

  const del = async (id) => {
    if (!confirm('Delete this page and all its revisions? This cannot be undone.')) return
    const r = await fetch(`/api/admin/builder/pages/${id}`, { method: 'DELETE' })
    if (r.ok) await load()
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Site Builder</div>
          <h1 className="text-3xl font-semibold">Pages</h1>
          <div className="text-sm text-white/60 mt-1">Visual pages served under <code className="font-mono text-white/80">/site/&lt;slug&gt;</code>. Existing routes (<code>/</code>, <code>/shop</code>, <code>/checkout</code>) are untouched until you explicitly migrate them.</div>
        </div>
        <button onClick={() => setShowNew(true)} className="nz-orange-btn px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2"><Plus className="w-4 h-4"/>New page</button>
      </div>

      <div className="nz-card p-4 flex items-center gap-4 text-sm">
        <div className="w-10 h-10 rounded-lg bg-[#A52443]/20 text-[#A52443] flex items-center justify-center flex-shrink-0"><Layout className="w-5 h-5"/></div>
        <div className="flex-1 min-w-0">
          <div className="font-semibold">Global Design System</div>
          <div className="text-xs text-white/60">Colors, typography, spacing, radius, shadows &amp; button styles — a single theme powers every published Builder page.</div>
        </div>
        <Link href="/admin/site-builder/themes" className="nz-orange-btn px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2 flex-shrink-0">Manage themes</Link>
      </div>

      {showNew && (
        <div className="nz-card p-5 space-y-3 max-w-xl">
          <h2 className="font-semibold">Create a new page</h2>
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Title</div>
            <input value={newTitle} onChange={e=>setNewTitle(e.target.value)} placeholder="Adventure 2026 Campaign" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm"/>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Slug (URL under /site/)</div>
            <input value={newSlug} onChange={e=>setNewSlug(e.target.value)} placeholder="adventure-2026" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm font-mono"/>
            <div className="text-[10px] text-white/40 mt-1">Leave blank to auto-slug from the title.</div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={create} disabled={creating || !newTitle} className="nz-orange-btn px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2">{creating ? <><Loader2 className="w-4 h-4 animate-spin"/>Creating…</> : <><Plus className="w-4 h-4"/>Create</>}</button>
            <button onClick={()=>setShowNew(false)} className="nz-ghost-btn px-3 py-2 rounded-lg text-sm">Cancel</button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="nz-card p-8 text-center text-white/50"><Loader2 className="w-5 h-5 animate-spin inline mr-2"/>Loading pages…</div>
      ) : pages.length === 0 ? (
        <div className="nz-card p-10 text-center">
          <Layout className="w-10 h-10 text-white/40 mx-auto mb-3"/>
          <div className="font-semibold">No Builder pages yet</div>
          <div className="text-sm text-white/60 mt-1">Click <b>New page</b> to create your first visually-editable page. It won’t affect any existing route on your live site.</div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {pages.map(p => (
            <div key={p.id} className="nz-card p-4 flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-widest text-white/50">{p.status}</div>
                  <div className="font-semibold truncate">{p.title}</div>
                  <div className="text-xs text-white/50 font-mono truncate">/site/{p.slug}</div>
                </div>
                <span className={`text-[10px] px-1.5 py-0.5 rounded ${p.status==='published'?'bg-emerald-500/20 text-emerald-300':'bg-white/10 text-white/60'}`}>{p.status}</span>
              </div>
              <div className="text-[10px] text-white/40 mt-2">Updated {new Date(p.updatedAt).toLocaleString()}</div>
              <div className="flex items-center gap-1 mt-3 pt-3 border-t border-white/10">
                <Link href={`/admin/site-builder/${p.id}`} className="nz-orange-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1"><Edit3 className="w-3 h-3"/>Edit</Link>
                {p.status === 'published' && (
                  <Link href={`/site/${p.slug}`} target="_blank" className="nz-ghost-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1"><ExternalLink className="w-3 h-3"/>View</Link>
                )}
                <button onClick={()=>del(p.id)} className="px-2 py-1.5 rounded text-xs text-red-300 hover:bg-red-500/10 ml-auto inline-flex items-center gap-1"><Trash2 className="w-3 h-3"/>Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="nz-card p-4 flex items-center gap-4 text-xs text-white/60">
        <ClipboardList className="w-4 h-4 text-[#A52443]"/>
        <div>
          <b>Phase 1</b> · Foundation is live. Coming next: full block palette, click-to-edit inspector, drag &amp; drop, responsive breakpoints, header/footer builder, product blocks. Existing site is untouched.
        </div>
      </div>
    </div>
  )
}
