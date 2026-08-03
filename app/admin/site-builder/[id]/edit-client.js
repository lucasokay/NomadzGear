'use client'
import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import Link from 'next/link'
import {
  ArrowLeft, Save, Send, Eye, Loader2, Layout, History, Check, AlertCircle, RefreshCw,
  Plus, Trash2, ChevronUp, ChevronDown, Copy, EyeOff,
  Rows, Box, Heading, Type, MousePointerClick, Image as ImageIcon, ArrowUpDown, Minus,
  Monitor, Tablet, Smartphone,
} from 'lucide-react'

// Block icon map — keys match the type ids in /lib/site-builder/blocks.js.
const ICONS = { section: Rows, container: Box, heading: Heading, text: Type, button: MousePointerClick, image: ImageIcon, spacer: ArrowUpDown, divider: Minus }

// Small helper — deep-clone a tree without pulling in a util lib.
const clone = (x) => JSON.parse(JSON.stringify(x))
const uid = () => 'blk_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

// Walk the tree and return the node with matching id (plus parent + index).
function findNode(root, id, parent = null, index = -1) {
  if (!root) return null
  if (root.id === id) return { node: root, parent, index }
  const kids = root.children || []
  for (let i = 0; i < kids.length; i++) {
    const r = findNode(kids[i], id, root, i)
    if (r) return r
  }
  return null
}
function findParentOf(root, id, parent = null) {
  if (!root) return null
  const kids = root.children || []
  for (let i = 0; i < kids.length; i++) {
    if (kids[i].id === id) return { parent: root, index: i }
    const r = findParentOf(kids[i], id, root)
    if (r) return r
  }
  return null
}

// Default props per block type — mirror /lib/site-builder/blocks.js defaults.
const DEFAULTS = {
  section:   { paddingY: '80px', paddingX: '24px', maxWidth: '1200px', background: 'transparent', textAlign: 'left' },
  container: { padding: '16px', gap: '16px', direction: 'column', align: 'stretch', background: 'transparent', radius: '0px' },
  heading:   { text: 'New heading', level: 2, align: 'left', color: '', size: '' },
  text:      { text: 'New paragraph text.', align: 'left', color: '', size: '' },
  button:    { text: 'Click me', href: '/shop', variant: 'primary', size: 'md', align: 'left', newTab: false },
  image:     { url: '', alt: '', width: '100%', height: 'auto', radius: '0px', align: 'center', href: '' },
  spacer:    { height: '32px' },
  divider:   { color: '#e5e5e5', thickness: '1px', marginY: '16px' },
}
const HAS_CHILDREN = new Set(['section', 'container'])

function makeNode(type) {
  return {
    id: uid(), type,
    props: { ...(DEFAULTS[type] || {}) },
    visibility: { desktop: true, tablet: true, mobile: true },
    children: HAS_CHILDREN.has(type) ? [] : [],
  }
}

// ────────────────────────────────────────────────────────────────────────────
// Main editor component
// ────────────────────────────────────────────────────────────────────────────
export default function EditClient({ pageId }) {
  const [page, setPage] = useState(null)
  const [tree, setTree] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [autoSaved, setAutoSaved] = useState(null)  // timestamp
  const [banner, setBanner] = useState(null)
  const [previewTs, setPreviewTs] = useState(0)
  const [revisions, setRevisions] = useState([])
  const [blockCatalog, setBlockCatalog] = useState([])
  const [device, setDevice] = useState('desktop')
  const iframeRef = useRef(null)
  const saveTimerRef = useRef(null)
  const dirtyRef = useRef(false)

  const show = (ok, text) => { setBanner({ ok, text }); setTimeout(() => setBanner(null), 3200) }

  // ── Load ─────────────────────────────────────────────────────────────────
  const load = useCallback(async () => {
    const [pageRes, blocksRes] = await Promise.all([
      fetch(`/api/admin/builder/pages/${pageId}`),
      fetch('/api/admin/builder/blocks'),
    ])
    if (!pageRes.ok) { show(false, 'Load failed'); return }
    const j = await pageRes.json()
    const jb = await blocksRes.json()
    setPage(j.page)
    setTree((j.draftRevision || j.publishedRevision)?.tree || null)
    setBlockCatalog(jb.blocks || [])
    setPreviewTs(Date.now())
    const rh = await fetch(`/api/admin/builder/pages/${pageId}/revisions`)
    if (rh.ok) { const jr = await rh.json(); setRevisions(jr.revisions || []) }
  }, [pageId])

  useEffect(() => { load() }, [load])

  // ── Auto-save with 900ms debounce ────────────────────────────────────────
  const scheduleAutoSave = useCallback(() => {
    dirtyRef.current = true
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(async () => {
      if (!dirtyRef.current || !tree) return
      setSaving(true)
      try {
        const r = await fetch(`/api/admin/builder/pages/${pageId}/draft`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tree, note: 'Auto-save' }),
        })
        const j = await r.json()
        if (j.ok) { dirtyRef.current = false; setAutoSaved(Date.now()); setPreviewTs(Date.now()) }
        else show(false, j.error || 'Save failed')
      } catch (e) { show(false, 'Save error: ' + e.message) }
      finally { setSaving(false) }
    }, 900)
  }, [pageId, tree])

  // Save immediately (for explicit button)
  const saveNow = async () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    if (!tree) return
    setSaving(true)
    try {
      const r = await fetch(`/api/admin/builder/pages/${pageId}/draft`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tree, note: 'Manual save' }) })
      const j = await r.json()
      if (j.ok) { dirtyRef.current = false; setAutoSaved(Date.now()); setPreviewTs(Date.now()); show(true, `Saved v${j.version}`); await refreshRevisions() }
      else show(false, j.error || 'Save failed')
    } finally { setSaving(false) }
  }

  const refreshRevisions = async () => {
    const rh = await fetch(`/api/admin/builder/pages/${pageId}/revisions`)
    if (rh.ok) { const jr = await rh.json(); setRevisions(jr.revisions || []) }
  }

  // ── postMessage from iframe canvas ───────────────────────────────────────
  useEffect(() => {
    function onMsg(ev) {
      const m = ev.data
      if (!m || m.source !== 'nz-builder') return
      if (m.type === 'select') setSelectedId(m.blockId)
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [])

  // ── Tree mutations ───────────────────────────────────────────────────────
  const updateSelectedProps = (patch) => {
    if (!selectedId || !tree) return
    const next = clone(tree)
    const found = findNode(next, selectedId)
    if (!found) return
    found.node.props = { ...found.node.props, ...patch }
    setTree(next)
    scheduleAutoSave()
  }
  const updateSelectedVisibility = (bp, val) => {
    if (!selectedId || !tree) return
    const next = clone(tree)
    const found = findNode(next, selectedId)
    if (!found) return
    found.node.visibility = { ...(found.node.visibility || {}), [bp]: !!val }
    setTree(next)
    scheduleAutoSave()
  }
  const addBlock = (type) => {
    if (!tree) return
    const newNode = makeNode(type)
    const next = clone(tree)
    if (!selectedId || selectedId === next.id) {
      next.children = next.children || []
      next.children.push(newNode)
    } else {
      const info = findParentOf(next, selectedId)
      if (info) info.parent.children.splice(info.index + 1, 0, newNode)
      else { next.children = next.children || []; next.children.push(newNode) }
    }
    setTree(next); setSelectedId(newNode.id); scheduleAutoSave()
  }
  const removeSelected = () => {
    if (!selectedId || !tree || selectedId === tree.id) { show(false, 'Cannot delete the root section'); return }
    if (!confirm('Delete this block?')) return
    const next = clone(tree)
    const info = findParentOf(next, selectedId)
    if (info) info.parent.children.splice(info.index, 1)
    setTree(next); setSelectedId(null); scheduleAutoSave()
  }
  const duplicateSelected = () => {
    if (!selectedId || !tree || selectedId === tree.id) return
    const next = clone(tree)
    const info = findParentOf(next, selectedId)
    if (!info) return
    const copy = clone(info.parent.children[info.index])
    const reassign = (n) => { n.id = uid(); (n.children || []).forEach(reassign) }
    reassign(copy)
    info.parent.children.splice(info.index + 1, 0, copy)
    setTree(next); setSelectedId(copy.id); scheduleAutoSave()
  }
  const moveSelected = (dir) => {
    if (!selectedId || !tree || selectedId === tree.id) return
    const next = clone(tree)
    const info = findParentOf(next, selectedId)
    if (!info) return
    const arr = info.parent.children
    const target = info.index + (dir === 'up' ? -1 : 1)
    if (target < 0 || target >= arr.length) return
    ;[arr[info.index], arr[target]] = [arr[target], arr[info.index]]
    setTree(next); scheduleAutoSave()
  }

  // ── Publish / Unpublish / Restore ────────────────────────────────────────
  const publish = async () => {
    if (dirtyRef.current) await saveNow()
    if (!confirm('Publish current draft to /site/' + page.slug + ' ?')) return
    setBusy(true)
    try {
      const r = await fetch(`/api/admin/builder/pages/${pageId}/publish`, { method: 'POST' })
      const j = await r.json()
      if (j.ok) { show(true, 'Published'); await load() } else show(false, j.error || 'Publish failed')
    } finally { setBusy(false) }
  }
  const unpublish = async () => {
    if (!confirm('Unpublish? Visitors will no longer see this page.')) return
    const r = await fetch(`/api/admin/builder/pages/${pageId}/unpublish`, { method: 'POST' })
    const j = await r.json(); if (j.ok) { show(true, 'Unpublished'); await load() } else show(false, j.error || 'Failed')
  }
  const restore = async (rid) => {
    if (!confirm('Restore this revision as new draft?')) return
    const r = await fetch(`/api/admin/builder/pages/${pageId}/restore`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revisionId: rid }) })
    const j = await r.json(); if (j.ok) { show(true, 'Restored'); await load() } else show(false, j.error || 'Failed')
  }

  const selected = useMemo(() => selectedId && tree ? findNode(tree, selectedId)?.node : null, [tree, selectedId])
  const deviceWidth = { desktop: '100%', tablet: '768px', mobile: '390px' }[device]

  if (!page) return <div className="nz-card p-8 text-center text-white/50"><Loader2 className="w-5 h-5 animate-spin inline mr-2"/>Loading…</div>

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="min-w-0">
          <Link href="/admin/site-builder" className="text-xs text-white/60 hover:text-white inline-flex items-center gap-1"><ArrowLeft className="w-3 h-3"/>All pages</Link>
          <h1 className="text-xl font-semibold mt-1 truncate">{page.title}</h1>
          <div className="text-xs text-white/50 font-mono">/site/{page.slug} · {page.status}</div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-0.5 border border-white/10 rounded-lg p-0.5 bg-white/5">
            {['desktop','tablet','mobile'].map(d => {
              const Ic = d==='desktop'?Monitor:d==='tablet'?Tablet:Smartphone
              return <button key={d} onClick={()=>setDevice(d)} className={`px-2 py-1 rounded ${device===d?'bg-[#7A1028]/40 text-white':'text-white/60'}`} title={d}><Ic className="w-3.5 h-3.5"/></button>
            })}
          </div>
          <div className="text-[10px] text-white/50 min-w-[120px] text-right">
            {saving ? <span className="inline-flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin"/>Saving…</span>
              : autoSaved ? <span className="text-emerald-300">Saved · {new Date(autoSaved).toLocaleTimeString()}</span>
              : <span>Auto-save enabled</span>}
          </div>
          <button onClick={saveNow} disabled={saving} className="nz-ghost-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1"><Save className="w-3.5 h-3.5"/>Save</button>
          <Link href={`/site/${page.slug}?preview=1&pageId=${page.id}&t=${previewTs}`} target="_blank" className="nz-ghost-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1"><Eye className="w-3.5 h-3.5"/>Preview</Link>
          {page.status === 'published'
            ? <button onClick={unpublish} className="nz-ghost-btn px-3 py-1.5 rounded-lg text-xs">Unpublish</button>
            : <button onClick={publish} disabled={busy} className="nz-orange-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1"><Send className="w-3.5 h-3.5"/>Publish</button>}
        </div>
      </div>

      {banner && <div className={`px-3 py-1.5 rounded text-sm inline-flex items-center gap-2 ${banner.ok?'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300':'bg-amber-500/10 border border-amber-500/30 text-amber-300'}`}>{banner.ok?<Check className="w-4 h-4"/>:<AlertCircle className="w-4 h-4"/>}{banner.text}</div>}

      {/* 3-column editor */}
      <div className="grid grid-cols-12 gap-3 h-[calc(100vh-220px)] min-h-[560px]">
        {/* Palette */}
        <aside className="col-span-2 nz-card p-3 overflow-y-auto">
          <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Add block</div>
          <div className="grid grid-cols-2 gap-1.5">
            {blockCatalog.map(b => {
              const Ic = ICONS[b.type] || Box
              return (
                <button key={b.type} onClick={()=>addBlock(b.type)} className="border border-white/10 rounded-lg py-2 px-2 hover:bg-white/[0.06] hover:border-[#A52443]/40 text-left group" title={`Add ${b.label} after selected block`}>
                  <Ic className="w-4 h-4 text-white/70 group-hover:text-[#A52443]"/>
                  <div className="text-[10px] text-white/70 mt-1 truncate">{b.label}</div>
                </button>
              )
            })}
          </div>
          <div className="mt-4 pt-3 border-t border-white/10">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Layers</div>
            {tree && <Layer node={tree} depth={0} selectedId={selectedId} onSelect={setSelectedId}/>}
          </div>
        </aside>

        {/* Canvas */}
        <div className="col-span-7 nz-card overflow-hidden flex flex-col">
          <div className="px-3 py-1.5 border-b border-white/10 flex items-center justify-between text-[10px] text-white/50">
            <span>Click any block to select · outlines appear on hover</span>
            <button onClick={()=>setPreviewTs(Date.now())} className="hover:text-white inline-flex items-center gap-1"><RefreshCw className="w-3 h-3"/>Refresh</button>
          </div>
          <div className="flex-1 overflow-auto bg-neutral-100 flex justify-center">
            <div style={{ width: deviceWidth, maxWidth: '100%', background: '#fff', minHeight: '100%', transition: 'width 200ms' }}>
              <iframe ref={iframeRef} key={previewTs} src={`/site/${page.slug}?preview=1&pageId=${page.id}&t=${previewTs}`} className="w-full h-full min-h-[600px] border-0"/>
            </div>
          </div>
        </div>

        {/* Inspector */}
        <aside className="col-span-3 nz-card p-3 overflow-y-auto">
          {!selected ? (
            <div className="text-white/50 text-xs text-center py-10">
              <Layout className="w-6 h-6 mx-auto mb-2 opacity-40"/>
              Click any block in the canvas to edit its properties.
            </div>
          ) : (
            <Inspector node={selected} onChange={updateSelectedProps} onVisibility={updateSelectedVisibility} onRemove={removeSelected} onDuplicate={duplicateSelected} onMove={moveSelected} isRoot={selected.id === tree?.id}/>
          )}
        </aside>
      </div>

      {revisions.length > 0 && (
        <details className="nz-card p-3">
          <summary className="text-[10px] uppercase tracking-widest text-white/50 cursor-pointer inline-flex items-center gap-1"><History className="w-3 h-3"/>Revision history ({revisions.length})</summary>
          <div className="mt-2 max-h-40 overflow-y-auto space-y-0.5">
            {revisions.slice(0, 30).map(r => (
              <div key={r.id} className="flex items-center justify-between text-xs py-1 border-b border-white/5">
                <div className="font-mono">v{r.version}</div>
                <div className="text-white/50">{new Date(r.createdAt).toLocaleString()}</div>
                <div className="text-white/50 truncate max-w-[180px]">{r.note || '—'}</div>
                <button onClick={()=>restore(r.id)} className="nz-ghost-btn px-2 py-0.5 rounded text-[10px]">Restore</button>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Layers panel (mini-tree in the left sidebar)
// ────────────────────────────────────────────────────────────────────────────
function Layer({ node, depth, selectedId, onSelect }) {
  const Ic = ICONS[node.type] || Box
  const active = selectedId === node.id
  return (
    <div>
      <button onClick={()=>onSelect(node.id)} className={`w-full text-left flex items-center gap-1 py-0.5 pl-${Math.min(depth*2, 8)} text-[11px] rounded ${active?'bg-[#7A1028]/25 text-white':'text-white/70 hover:bg-white/[0.04]'}`} style={{ paddingLeft: depth * 8 + 6 }}>
        <Ic className="w-3 h-3"/>{node.type}
      </button>
      {(node.children || []).map(c => <Layer key={c.id} node={c} depth={depth + 1} selectedId={selectedId} onSelect={onSelect}/>)}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Inspector — typed inputs per block type
// ────────────────────────────────────────────────────────────────────────────
function Inspector({ node, onChange, onVisibility, onRemove, onDuplicate, onMove, isRoot }) {
  const p = node.props || {}
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between pb-2 border-b border-white/10">
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-widest text-white/50">Selected</div>
          <div className="font-semibold text-sm capitalize">{node.type}</div>
        </div>
        <div className="flex items-center gap-0.5">
          {!isRoot && <>
            <IconBtn onClick={()=>onMove('up')} title="Move up"><ChevronUp className="w-3.5 h-3.5"/></IconBtn>
            <IconBtn onClick={()=>onMove('down')} title="Move down"><ChevronDown className="w-3.5 h-3.5"/></IconBtn>
            <IconBtn onClick={onDuplicate} title="Duplicate"><Copy className="w-3.5 h-3.5"/></IconBtn>
            <IconBtn onClick={onRemove} title="Delete" danger><Trash2 className="w-3.5 h-3.5"/></IconBtn>
          </>}
        </div>
      </div>

      {/* Per-type fields */}
      {node.type === 'section' && <>
        <TextField label="Padding Y" value={p.paddingY} onChange={v=>onChange({paddingY:v})} placeholder="80px"/>
        <TextField label="Padding X" value={p.paddingX} onChange={v=>onChange({paddingX:v})} placeholder="24px"/>
        <TextField label="Max width" value={p.maxWidth} onChange={v=>onChange({maxWidth:v})} placeholder="1200px"/>
        <TextField label="Background" value={p.background} onChange={v=>onChange({background:v})} placeholder="transparent · #fff · rgb(…)"/>
        <SelectField label="Text align" value={p.textAlign} onChange={v=>onChange({textAlign:v})} options={['left','center','right']}/>
        <TextField label="Min height" value={p.minHeight} onChange={v=>onChange({minHeight:v})} placeholder="e.g. 400px"/>
      </>}
      {node.type === 'container' && <>
        <SelectField label="Direction" value={p.direction} onChange={v=>onChange({direction:v})} options={['column','row']}/>
        <SelectField label="Align" value={p.align} onChange={v=>onChange({align:v})} options={['start','center','end','stretch']}/>
        <TextField label="Gap" value={p.gap} onChange={v=>onChange({gap:v})} placeholder="16px"/>
        <TextField label="Padding" value={p.padding} onChange={v=>onChange({padding:v})} placeholder="16px"/>
        <TextField label="Background" value={p.background} onChange={v=>onChange({background:v})} placeholder="transparent"/>
        <TextField label="Radius" value={p.radius} onChange={v=>onChange({radius:v})} placeholder="0px"/>
      </>}
      {node.type === 'heading' && <>
        <TextField label="Text" value={p.text} onChange={v=>onChange({text:v})} multiline/>
        <SelectField label="Level" value={String(p.level)} onChange={v=>onChange({level: Number(v)})} options={['1','2','3','4','5','6']}/>
        <SelectField label="Align" value={p.align} onChange={v=>onChange({align:v})} options={['left','center','right']}/>
        <TextField label="Color" value={p.color} onChange={v=>onChange({color:v})} placeholder="e.g. #A52443"/>
        <TextField label="Font size" value={p.size} onChange={v=>onChange({size:v})} placeholder="e.g. 48px"/>
      </>}
      {node.type === 'text' && <>
        <TextField label="Text" value={p.text} onChange={v=>onChange({text:v})} multiline rows={5}/>
        <SelectField label="Align" value={p.align} onChange={v=>onChange({align:v})} options={['left','center','right','justify']}/>
        <TextField label="Color" value={p.color} onChange={v=>onChange({color:v})}/>
        <TextField label="Font size" value={p.size} onChange={v=>onChange({size:v})}/>
      </>}
      {node.type === 'button' && <>
        <TextField label="Label" value={p.text} onChange={v=>onChange({text:v})}/>
        <TextField label="URL" value={p.href} onChange={v=>onChange({href:v})} placeholder="/shop or https://…"/>
        <SelectField label="Variant" value={p.variant} onChange={v=>onChange({variant:v})} options={['primary','secondary','ghost','link']}/>
        <SelectField label="Size" value={p.size} onChange={v=>onChange({size:v})} options={['sm','md','lg']}/>
        <SelectField label="Align" value={p.align} onChange={v=>onChange({align:v})} options={['left','center','right']}/>
        <CheckField label="Open in new tab" value={p.newTab} onChange={v=>onChange({newTab:v})}/>
      </>}
      {node.type === 'image' && <>
        <TextField label="Image URL" value={p.url} onChange={v=>onChange({url:v})} placeholder="/uploads/…  or  https://…"/>
        <TextField label="Alt text" value={p.alt} onChange={v=>onChange({alt:v})}/>
        <TextField label="Width" value={p.width} onChange={v=>onChange({width:v})} placeholder="100% or 400px"/>
        <TextField label="Height" value={p.height} onChange={v=>onChange({height:v})} placeholder="auto"/>
        <TextField label="Radius" value={p.radius} onChange={v=>onChange({radius:v})}/>
        <SelectField label="Align" value={p.align} onChange={v=>onChange({align:v})} options={['left','center','right']}/>
        <TextField label="Link URL (optional)" value={p.href} onChange={v=>onChange({href:v})}/>
      </>}
      {node.type === 'spacer' && <>
        <TextField label="Height" value={p.height} onChange={v=>onChange({height:v})} placeholder="32px"/>
      </>}
      {node.type === 'divider' && <>
        <TextField label="Color" value={p.color} onChange={v=>onChange({color:v})}/>
        <TextField label="Thickness" value={p.thickness} onChange={v=>onChange({thickness:v})} placeholder="1px"/>
        <TextField label="Margin Y" value={p.marginY} onChange={v=>onChange({marginY:v})} placeholder="16px"/>
      </>}

      <div className="pt-3 border-t border-white/10">
        <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Visibility</div>
        <div className="grid grid-cols-3 gap-1">
          {['desktop','tablet','mobile'].map(bp => {
            const on = node.visibility?.[bp] !== false
            return (
              <button key={bp} onClick={()=>onVisibility(bp, !on)} className={`px-2 py-1.5 rounded text-[10px] border inline-flex items-center justify-center gap-1 ${on?'border-emerald-500/30 bg-emerald-500/10 text-emerald-300':'border-white/10 text-white/40 bg-white/[0.02]'}`}>
                {on ? <Eye className="w-3 h-3"/> : <EyeOff className="w-3 h-3"/>}{bp}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// Tiny form primitives
function TextField({ label, value, onChange, multiline, rows = 2, placeholder }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">{label}</div>
      {multiline
        ? <textarea value={value || ''} onChange={e=>onChange(e.target.value)} rows={rows} placeholder={placeholder} className="w-full bg-white/5 border border-white/10 rounded-md px-2.5 py-1.5 text-xs outline-none focus:border-[#A52443]"/>
        : <input value={value || ''} onChange={e=>onChange(e.target.value)} placeholder={placeholder} className="w-full bg-white/5 border border-white/10 rounded-md px-2.5 py-1.5 text-xs outline-none focus:border-[#A52443]"/>}
    </div>
  )
}
function SelectField({ label, value, onChange, options }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">{label}</div>
      <select value={value || ''} onChange={e=>onChange(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-md px-2 py-1.5 text-xs outline-none focus:border-[#A52443]">
        {options.map(o => <option key={o} value={o} className="bg-neutral-900">{o}</option>)}
      </select>
    </div>
  )
}
function CheckField({ label, value, onChange }) {
  return (
    <label className="inline-flex items-center gap-2 cursor-pointer">
      <input type="checkbox" checked={!!value} onChange={e=>onChange(e.target.checked)} className="accent-[#A52443]"/>
      <span className="text-xs text-white/80">{label}</span>
    </label>
  )
}
function IconBtn({ children, onClick, title, danger }) {
  return <button onClick={onClick} title={title} className={`p-1 rounded hover:bg-white/10 ${danger?'text-red-300 hover:bg-red-500/10':'text-white/70'}`}>{children}</button>
}
