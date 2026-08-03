'use client'
import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { ArrowLeft, Save, Send, Eye, Loader2, Layout, History, Check, AlertCircle, RefreshCw } from 'lucide-react'

// Phase 1 editor — JSON-tree editor with live server-side preview via iframe.
// Full click-to-select inspector, drag & drop, and responsive controls arrive
// in Phase 2 & Phase 3.  This stub already exercises: sanitize → save draft
// → revision history → publish → view on /site/<slug>.
export default function EditClient({ pageId }) {
  const [page, setPage] = useState(null)
  const [rev, setRev] = useState(null)
  const [treeText, setTreeText] = useState('')
  const [busy, setBusy] = useState(false)
  const [banner, setBanner] = useState(null)
  const [previewTs, setPreviewTs] = useState(0)
  const [revisions, setRevisions] = useState([])

  const show = (ok, text) => { setBanner({ok,text}); setTimeout(()=>setBanner(null), 3500) }

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/builder/pages/${pageId}`)
    if (!r.ok) { show(false,'Load failed'); return }
    const j = await r.json()
    setPage(j.page)
    setRev(j.draftRevision || j.publishedRevision)
    setTreeText(JSON.stringify((j.draftRevision || j.publishedRevision)?.tree || {}, null, 2))
    setPreviewTs(Date.now())
    const rh = await fetch(`/api/admin/builder/pages/${pageId}/revisions`)
    if (rh.ok) { const jr = await rh.json(); setRevisions(jr.revisions || []) }
  }, [pageId])

  useEffect(() => { load() }, [load])

  const saveDraft = async () => {
    setBusy(true)
    try {
      let tree
      try { tree = JSON.parse(treeText) } catch { show(false, 'Invalid JSON'); return }
      const r = await fetch(`/api/admin/builder/pages/${pageId}/draft`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ tree }) })
      const j = await r.json()
      if (j.ok) { show(true, `Draft saved (v${j.version})`); await load() }
      else show(false, j.error || 'Save failed')
    } finally { setBusy(false) }
  }
  const publish = async () => {
    if (!confirm('Publish current draft? It will become the live version of this page.')) return
    setBusy(true)
    try {
      const r = await fetch(`/api/admin/builder/pages/${pageId}/publish`, { method: 'POST' })
      const j = await r.json()
      if (j.ok) { show(true, 'Published'); await load() }
      else show(false, j.error || 'Publish failed')
    } finally { setBusy(false) }
  }
  const unpublish = async () => {
    if (!confirm('Unpublish? Visitors will no longer see this page.')) return
    const r = await fetch(`/api/admin/builder/pages/${pageId}/unpublish`, { method: 'POST' })
    const j = await r.json(); if (j.ok) { show(true, 'Unpublished'); await load() } else show(false, j.error || 'Failed')
  }
  const restore = async (rid) => {
    if (!confirm('Restore this revision as new draft?')) return
    const r = await fetch(`/api/admin/builder/pages/${pageId}/restore`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ revisionId: rid }) })
    const j = await r.json(); if (j.ok) { show(true, 'Restored'); await load() } else show(false, j.error || 'Failed')
  }

  if (!page) return <div className="nz-card p-8 text-center text-white/50"><Loader2 className="w-5 h-5 animate-spin inline mr-2"/>Loading…</div>

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <Link href="/admin/site-builder" className="text-xs text-white/60 hover:text-white inline-flex items-center gap-1"><ArrowLeft className="w-3 h-3"/>Back to pages</Link>
          <h1 className="text-2xl font-semibold mt-1">{page.title}</h1>
          <div className="text-xs text-white/50 font-mono">/site/{page.slug} · {page.status}</div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={saveDraft} disabled={busy} className="nz-ghost-btn px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2">{busy ? <Loader2 className="w-4 h-4 animate-spin"/> : <Save className="w-4 h-4"/>}Save Draft</button>
          <Link href={`/site/${page.slug}?preview=1&pageId=${page.id}&t=${previewTs}`} target="_blank" className="nz-ghost-btn px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2"><Eye className="w-4 h-4"/>Preview</Link>
          {page.status === 'published'
            ? <button onClick={unpublish} className="nz-ghost-btn px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2">Unpublish</button>
            : <button onClick={publish} disabled={busy} className="nz-orange-btn px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2"><Send className="w-4 h-4"/>Publish</button>}
        </div>
      </div>

      {banner && <div className={`px-3 py-2 rounded-lg text-sm inline-flex items-center gap-2 ${banner.ok?'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300':'bg-amber-500/10 border border-amber-500/30 text-amber-300'}`}>{banner.ok?<Check className="w-4 h-4"/>:<AlertCircle className="w-4 h-4"/>}{banner.text}</div>}

      <div className="grid grid-cols-12 gap-4 h-[calc(100vh-260px)] min-h-[560px]">
        {/* Left: JSON tree editor (Phase 1 stub — Phase 2 replaces with block palette + inspector) */}
        <div className="col-span-5 nz-card p-3 flex flex-col">
          <div className="text-[10px] uppercase tracking-widest text-white/50 flex items-center justify-between pb-2 border-b border-white/10">
            <span className="inline-flex items-center gap-1"><Layout className="w-3 h-3"/>Tree · v{rev?.version || '—'}</span>
            <button onClick={load} className="hover:text-white inline-flex items-center gap-1"><RefreshCw className="w-3 h-3"/>Reload</button>
          </div>
          <textarea value={treeText} onChange={e=>setTreeText(e.target.value)} spellCheck={false} className="flex-1 mt-2 bg-black/40 border border-white/10 rounded-lg p-3 text-[11px] font-mono leading-relaxed resize-none outline-none focus:border-[#A52443]"/>
          <div className="text-[10px] text-white/40 mt-2">Phase 1: raw JSON edit · Phase 2: block palette + click-to-select inspector · Phase 3: full drag &amp; drop.</div>
        </div>
        {/* Right: live iframe preview */}
        <div className="col-span-7 nz-card overflow-hidden flex flex-col">
          <div className="text-[10px] uppercase tracking-widest text-white/50 flex items-center justify-between px-3 py-2 border-b border-white/10">
            <span>Preview</span>
            <button onClick={() => setPreviewTs(Date.now())} className="hover:text-white inline-flex items-center gap-1"><RefreshCw className="w-3 h-3"/>Refresh</button>
          </div>
          <iframe key={previewTs} src={`/site/${page.slug}?preview=1&pageId=${page.id}&t=${previewTs}`} className="flex-1 w-full bg-white"/>
        </div>
      </div>

      {revisions.length > 0 && (
        <div className="nz-card p-4">
          <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2 inline-flex items-center gap-1"><History className="w-3 h-3"/>Revision history</div>
          <div className="space-y-1">
            {revisions.slice(0, 15).map(r => (
              <div key={r.id} className="flex items-center justify-between text-xs py-1 border-b border-white/5">
                <div className="font-mono">v{r.version} · {new Date(r.createdAt).toLocaleString()}</div>
                <div className="text-white/50 truncate max-w-md">{r.note || '—'}</div>
                <button onClick={()=>restore(r.id)} className="nz-ghost-btn px-2 py-0.5 rounded text-[10px]">Restore</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
