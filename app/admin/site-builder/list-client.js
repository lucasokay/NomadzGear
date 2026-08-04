'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Plus, Edit3, Trash2, ExternalLink, Loader2, Layout, Star, StarOff, Home, RotateCcw, Zap, LayoutTemplate, PanelTop, PanelBottom, Palette, Eye } from 'lucide-react'

export default function BuilderListClient() {
  const [pages, setPages] = useState([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newSlug, setNewSlug] = useState('')

  const [site, setSite] = useState(null)
  const [homepageFlag, setHomepageFlag] = useState(false)
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState('')

  const [homepageAudit, setHomepageAudit] = useState(null)
  const load = async () => {
    setLoading(true)
    try {
      const [pagesR, siteR, auditR] = await Promise.all([
        fetch('/api/admin/builder/pages'),
        fetch('/api/admin/builder/site'),
        fetch('/api/admin/builder/audit/homepage'),
      ])
      if (pagesR.ok) { const j = await pagesR.json(); setPages(j.pages || []) }
      if (siteR.ok) { const j = await siteR.json(); setSite(j.site || null); setHomepageFlag(!!j.homepageBuilderEnabled) }
      if (auditR.ok) { const j = await auditR.json(); setHomepageAudit(j) }
    }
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

  const migrate = async () => {
    const useEditable = confirm('Migrate the current /home layout, header, and footer into the Visual Builder?\n\n• Click OK for the EDITABLE variant (hero copy + CTA become editable blocks — cinematic effects preserved via legacy slots)\n• Click Cancel to bail out\n\nSafe and idempotent — running it multiple times will NOT create duplicates.')
    if (!useEditable) return
    setBusy('migrate'); setMsg('')
    try {
      const r = await fetch('/api/admin/builder/homepage/migrate', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ variant: 'editable' }) })
      const raw = await r.text()
      let j
      try { j = JSON.parse(raw) } catch { j = null }
      if (r.ok && j?.ok) {
        setMsg(`Migrated (editable) · home=${j.created?.home ? 'created' : 'existing'} · header=${j.created?.header ? 'created' : 'existing'} · footer=${j.created?.footer ? 'created' : 'existing'}`)
        await load()
      } else {
        // Surface the REAL backend error text.  If it's HTML (e.g. a 500 page)
        // trim it to the first 300 chars so the UI stays readable.
        const err = j?.error || raw?.slice(0, 300) || `HTTP ${r.status}`
        setMsg(`Migration failed (HTTP ${r.status}): ${err}`)
        console.error('[migrate] backend response:', r.status, raw)
      }
    } catch (e) { setMsg(`Migration failed: ${e?.message || String(e)}`) }
    finally { setBusy(null) }
  }

  const migrateForce = async () => {
    if (!confirm('FORCE re-migrate homepage / header / footer using the EDITABLE variant?\n\nThis REPLACES the current Home, Header, and Footer trees with a fresh editable copy of the legacy design.  Custom edits to those pages will be lost — use "Restore Original Homepage" first if you want to keep them somewhere.')) return
    setBusy('migrate'); setMsg('')
    try {
      const r = await fetch('/api/admin/builder/homepage/migrate', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ variant: 'editable', force: true }) })
      const raw = await r.text()
      let j
      try { j = JSON.parse(raw) } catch { j = null }
      if (r.ok && j?.ok) { setMsg('Re-migrated (editable, forced)'); await load() }
      else {
        const err = j?.error || raw?.slice(0, 300) || `HTTP ${r.status}`
        setMsg(`Migration failed (HTTP ${r.status}): ${err}`)
        console.error('[migrateForce] backend response:', r.status, raw)
      }
    } catch (e) { setMsg(`Migration failed: ${e?.message || String(e)}`) }
    finally { setBusy(null) }
  }

  const restore = async () => {
    if (!confirm('Restore the ORIGINAL homepage/header/footer?\n\nThis clears the active Builder home/header/footer pointers — the Builder pages themselves are KEPT so you can re-activate later.  The public `/` route will immediately fall back to the legacy React homepage.')) return
    setBusy('restore'); setMsg('')
    try {
      const r = await fetch('/api/admin/builder/homepage/restore', { method: 'POST' })
      const j = await r.json()
      if (j.ok) { setMsg('Original homepage restored'); await load() }
      else setMsg(j.error || 'Restore failed')
    } catch (e) { setMsg('Restore failed') }
    finally { setBusy(null) }
  }

  const setAsHome = async (id) => {
    if (!confirm('Assign this page as the active homepage?  Only PUBLISHED pages can be assigned.')) return
    setBusy(id); setMsg('')
    try {
      const r = await fetch(`/api/admin/builder/pages/${id}/set-home`, { method: 'POST' })
      const j = await r.json()
      if (j.ok) { setMsg('Homepage updated'); await load() }
      else setMsg(j.error || 'Set-home failed')
    } catch (e) { setMsg('Set-home failed') }
    finally { setBusy(null) }
  }

  const unassignHome = async () => {
    if (!confirm('Clear the active homepage assignment?  The public / route will fall back to the legacy homepage.')) return
    setBusy('unassign'); setMsg('')
    try {
      const r = await fetch('/api/admin/builder/site', { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ activeHomePageId: null }) })
      if (r.ok) { setMsg('Homepage assignment cleared'); await load() }
    } finally { setBusy(null) }
  }

  const regularPages = pages.filter(p => (p.type || 'page') === 'page')
  const headerPage = pages.find(p => p.type === 'header') || null
  const footerPage = pages.find(p => p.type === 'footer') || null
  const activeHomeId = site?.activeHomePageId || null

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Site Builder</div>
          <h1 className="text-3xl font-semibold">Pages, Header &amp; Footer</h1>
          <div className="text-sm text-white/60 mt-1">Visual pages served under <code className="font-mono text-white/80">/site/&lt;slug&gt;</code>. When the Homepage Builder feature flag is ON and a page is marked as ⭐ Home, <code className="font-mono text-white/80">/</code> serves that page.  Otherwise the original React homepage renders exactly like before.</div>
        </div>
        <button onClick={() => setShowNew(true)} className="nz-orange-btn px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2 flex-shrink-0"><Plus className="w-4 h-4"/>New page</button>
      </div>

      {/* Homepage / Global slot control panel */}
      <div className="nz-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="text-[11px] uppercase tracking-widest text-white/60">Global Homepage Control</div>
            <div className="mt-1 text-sm">
              Feature flag <b>HOMEPAGE_BUILDER_ENABLED</b>:{' '}
              {homepageFlag
                ? <span className="text-emerald-300 font-semibold">ON — `/` reads from the Builder if a Home is assigned</span>
                : <span className="text-white/70">OFF — `/` always renders the legacy homepage</span>}
            </div>
            {!homepageFlag && (
              <div className="text-[11px] text-white/40 mt-1">Set <code className="font-mono">HOMEPAGE_BUILDER_ENABLED=true</code> in <code className="font-mono">/app/.env</code> and restart Next.js to activate.</div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={migrate} disabled={busy === 'migrate'} className="nz-orange-btn px-3 py-2 rounded-lg text-xs inline-flex items-center gap-2">
              {busy === 'migrate' ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Zap className="w-3.5 h-3.5"/>}
              Migrate Homepage (Editable)
            </button>
            <Link href="/admin/site-builder/live-home" className="nz-orange-btn px-3 py-2 rounded-lg text-xs inline-flex items-center gap-2" title="Open the REAL homepage inside the editor with on-page click-to-edit controls">
              <Eye className="w-3.5 h-3.5"/>Edit Live Layout
            </Link>
            <button onClick={migrateForce} disabled={busy === 'migrate'} className="nz-ghost-btn px-3 py-2 rounded-lg text-xs inline-flex items-center gap-2" title="Overwrite existing home/header/footer with a fresh editable copy">
              {busy === 'migrate' ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <RotateCcw className="w-3.5 h-3.5"/>}
              Re-migrate (Force)
            </button>
            <button onClick={restore} disabled={busy === 'restore'} className="nz-ghost-btn px-3 py-2 rounded-lg text-xs inline-flex items-center gap-2">
              {busy === 'restore' ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <RotateCcw className="w-3.5 h-3.5"/>}
              Restore Original Homepage
            </button>
          </div>
        </div>
        {msg && <div className="text-[11px] text-[#7A1028]">{msg}</div>}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Header slot */}
          <SlotCard
            icon={<PanelTop className="w-5 h-5"/>}
            label="Global Header"
            page={headerPage}
            assignedId={site?.headerPageId}
            emptyHint="Migrate the homepage to auto-create a header, or create a new page with type=header."
          />
          {/* Footer slot */}
          <SlotCard
            icon={<PanelBottom className="w-5 h-5"/>}
            label="Global Footer"
            page={footerPage}
            assignedId={site?.footerPageId}
            emptyHint="Migrate the homepage to auto-create a footer, or create a new page with type=footer."
          />
          {/* Home slot */}
          <div className="rounded-xl border border-white/10 bg-white/5 p-3 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-white/80"><Home className="w-5 h-5"/> Active Homepage</div>
            {activeHomeId ? (() => {
              const p = pages.find(x => x.id === activeHomeId)
              if (!p) return <div className="text-xs text-white/50">Pointing to a page that no longer exists.</div>
              return (
                <>
                  <div className="text-sm font-semibold flex items-center gap-1"><Star className="w-3.5 h-3.5 text-yellow-300"/>{p.title}</div>
                  <div className="text-[11px] text-white/50 font-mono">/site/{p.slug}</div>
                  <div className="flex items-center gap-1 mt-1">
                    <Link href={`/admin/site-builder/${p.id}`} className="nz-orange-btn px-2 py-1 rounded text-[11px] inline-flex items-center gap-1"><Edit3 className="w-3 h-3"/>Edit</Link>
                    <button onClick={unassignHome} disabled={busy === 'unassign'} className="px-2 py-1 rounded text-[11px] text-red-300 hover:bg-red-500/10 inline-flex items-center gap-1"><StarOff className="w-3 h-3"/>Unassign</button>
                  </div>
                </>
              )
            })() : (
              <div className="text-xs text-white/50">No Builder page is assigned as the homepage — `/` serves the legacy React homepage.</div>
            )}
          </div>
        </div>
      </div>

      {/* Theme link */}
      <div className="nz-card p-4 flex items-center gap-4 text-sm">
        <div className="w-10 h-10 rounded-lg bg-[#A52443]/20 text-[#A52443] flex items-center justify-center flex-shrink-0"><Palette className="w-5 h-5"/></div>
        <div className="flex-1 min-w-0">
          <div className="font-semibold">Global Design System</div>
          <div className="text-xs text-white/60">Colors, typography, spacing, radius, shadows &amp; button styles — a single theme powers every published Builder page.</div>
        </div>
        <Link href="/admin/site-builder/themes" className="nz-orange-btn px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2 flex-shrink-0">Manage themes</Link>
      </div>

      {/* Phase 9 · Homepage Editability Audit summary */}
      {homepageAudit?.audit && (
        <div className="nz-card p-4">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-lg bg-[#A52443]/20 text-[#A52443] flex items-center justify-center flex-shrink-0"><LayoutTemplate className="w-5 h-5"/></div>
            <div className="flex-1">
              <div className="font-semibold">Editability Audit · Home + Header + Footer</div>
              <div className="text-xs text-white/60">Which visible elements you can already edit visually, and what still relies on legacy components.</div>
            </div>
            {(() => {
              const a = homepageAudit.audit.counts
              const total = Math.max(1, a.total)
              const score = Math.round(100 * (a.fully + a.partial * 0.5) / total)
              return <div className="text-3xl font-semibold tabular-nums">{score}%</div>
            })()}
          </div>
          <div className="grid grid-cols-3 gap-2 text-[11px]">
            <AuditSummaryCard color="emerald" label="Fully editable"    count={homepageAudit.audit.counts.fully}/>
            <AuditSummaryCard color="yellow"  label="Partially editable" count={homepageAudit.audit.counts.partial}/>
            <AuditSummaryCard color="red"     label="Legacy · limited"   count={homepageAudit.audit.counts.legacy}/>
          </div>
          {homepageAudit.audit.legacy_only?.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer text-[11px] text-white/60 hover:text-white">Show legacy-only items ({homepageAudit.audit.legacy_only.length})</summary>
              <div className="mt-2 space-y-0.5 max-h-40 overflow-y-auto pl-2 text-[11px]">
                {homepageAudit.audit.legacy_only.map(e => (
                  <div key={e.id} className="flex items-center gap-2 text-white/70">
                    <span className="text-[9px] px-1 py-0.5 rounded bg-red-500/10 text-red-300 border border-red-500/30">{e.scope}</span>
                    <span className="truncate">{e.label}</span>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}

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
      ) : regularPages.length === 0 ? (
        <div className="nz-card p-10 text-center">
          <Layout className="w-10 h-10 text-white/40 mx-auto mb-3"/>
          <div className="font-semibold">No Builder pages yet</div>
          <div className="text-sm text-white/60 mt-1">Click <b>New page</b> to create your first visually-editable page, or <b>Migrate Homepage</b> to import the current live homepage.</div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {regularPages.map(p => {
            const isHome = activeHomeId === p.id
            return (
              <div key={p.id} className="nz-card p-4 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-widest text-white/50 flex items-center gap-1">
                      {isHome && <Star className="w-3 h-3 text-yellow-300 fill-yellow-300"/>}
                      {p.status}
                    </div>
                    <div className="font-semibold truncate">{isHome ? '⭐ ' : ''}{p.title}</div>
                    <div className="text-xs text-white/50 font-mono truncate">/site/{p.slug}</div>
                  </div>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded ${p.status==='published'?'bg-emerald-500/20 text-emerald-300':'bg-white/10 text-white/60'}`}>{p.status}</span>
                </div>
                <div className="text-[10px] text-white/40 mt-2">Updated {new Date(p.updatedAt).toLocaleString()}</div>
                <div className="flex items-center gap-1 mt-3 pt-3 border-t border-white/10 flex-wrap">
                  <Link href={`/admin/site-builder/${p.id}`} className="nz-orange-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1"><Edit3 className="w-3 h-3"/>Edit</Link>
                  {p.status === 'published' && (
                    <Link href={`/site/${p.slug}`} target="_blank" className="nz-ghost-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1"><ExternalLink className="w-3 h-3"/>View</Link>
                  )}
                  {!isHome ? (
                    <button onClick={()=>setAsHome(p.id)} disabled={p.status !== 'published' || busy === p.id} title={p.status === 'published' ? 'Set as home' : 'Publish first'} className="px-2 py-1.5 rounded text-xs text-yellow-300 hover:bg-yellow-500/10 inline-flex items-center gap-1 disabled:opacity-30 disabled:cursor-not-allowed">
                      {busy === p.id ? <Loader2 className="w-3 h-3 animate-spin"/> : <Star className="w-3 h-3"/>}Set as Home
                    </button>
                  ) : null}
                  <button onClick={()=>del(p.id)} disabled={isHome} title={isHome ? 'Unassign homepage first' : 'Delete'} className="px-2 py-1.5 rounded text-xs text-red-300 hover:bg-red-500/10 ml-auto inline-flex items-center gap-1 disabled:opacity-30 disabled:cursor-not-allowed"><Trash2 className="w-3 h-3"/></button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function SlotCard({ icon, label, page, assignedId, emptyHint }) {
  const wired = page && assignedId === page.id
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-3 flex flex-col gap-2">
      <div className="flex items-center gap-2 text-white/80">{icon}<span>{label}</span>{wired && <span className="text-[10px] bg-emerald-500/20 text-emerald-300 rounded px-1.5 py-0.5">wired</span>}</div>
      {page ? (
        <>
          <div className="text-sm font-semibold flex items-center gap-1">{page.title}</div>
          <div className="text-[11px] text-white/50 font-mono">{page.status} · /site/{page.slug}</div>
          <div className="flex items-center gap-1 mt-1">
            <Link href={`/admin/site-builder/${page.id}`} className="nz-orange-btn px-2 py-1 rounded text-[11px] inline-flex items-center gap-1"><Edit3 className="w-3 h-3"/>Edit</Link>
          </div>
        </>
      ) : (
        <div className="text-xs text-white/50">Not created yet. {emptyHint}</div>
      )}
    </div>
  )
}

// Phase 9 · Small pill card used in the homepage audit summary.
function AuditSummaryCard({ color, label, count }) {
  const cls = color === 'emerald' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
            : color === 'yellow'  ? 'border-yellow-500/30 bg-yellow-500/10 text-yellow-300'
            :                       'border-red-500/30 bg-red-500/10 text-red-300'
  return (
    <div className={`rounded-lg border p-2 ${cls}`}>
      <div className="text-2xl font-semibold tabular-nums">{count}</div>
      <div className="opacity-80">{label}</div>
    </div>
  )
}
