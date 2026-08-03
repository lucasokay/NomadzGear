'use client'
import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import Link from 'next/link'
import {
  ArrowLeft, Save, Send, Eye, Loader2, Layout, History, Check, AlertCircle, RefreshCw,
  Plus, Trash2, ChevronUp, ChevronDown, Copy, EyeOff,
  Rows, Box, Heading, Type, MousePointerClick, Image as ImageIcon, ArrowUpDown, Minus,
  Monitor, Tablet, Smartphone, Undo2, Redo2, Keyboard,
} from 'lucide-react'
import { canNest } from '@/lib/site-builder/blocks-client'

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

// Detach a subtree by id and return { detached, tree } — pure, does not
// mutate the input.  Used before re-inserting the same subtree elsewhere
// during a drag operation.  The detached subtree keeps its original id
// (stable IDs are a Phase 3 requirement).
function detachNode(root, id) {
  const next = clone(root)
  if (next.id === id) return { detached: null, tree: next }
  const info = findParentOf(next, id)
  if (!info) return { detached: null, tree: next }
  const [d] = info.parent.children.splice(info.index, 1)
  return { detached: d, tree: next }
}

// Insert `node` relative to `targetId`.
// position = 'before' | 'after' | 'inside'
// Returns the new tree, or null if the operation is invalid (e.g. dropping a
// container INSIDE its own descendant, or a nesting rule violation).
function insertRelative(root, node, targetId, position) {
  // Guard against dropping a subtree into itself.
  if (findNode(node, targetId)) return null
  const next = clone(root)
  const targetInfo = findNode(next, targetId)
  if (!targetInfo) return null
  if (position === 'inside') {
    if (!canNest(targetInfo.node.type, node.type)) return null
    targetInfo.node.children = targetInfo.node.children || []
    targetInfo.node.children.push(node)
    return next
  }
  // before / after → insert as sibling of target
  const parentInfo = findParentOf(next, targetId)
  if (!parentInfo) return null
  if (!canNest(parentInfo.parent.type, node.type)) return null
  const at = position === 'before' ? parentInfo.index : parentInfo.index + 1
  parentInfo.parent.children.splice(at, 0, node)
  return next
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
  const [tree, setTreeRaw] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [autoSaved, setAutoSaved] = useState(null)
  const [banner, setBanner] = useState(null)
  const [previewTs, setPreviewTs] = useState(0)
  const [revisions, setRevisions] = useState([])
  const [blockCatalog, setBlockCatalog] = useState([])
  const [device, setDevice] = useState('desktop')
  const [showShortcuts, setShowShortcuts] = useState(false)
  const iframeRef = useRef(null)
  const saveTimerRef = useRef(null)
  const dirtyRef = useRef(false)

  // ── Phase 10-ready undo/redo history — bounded to 200 states.
  // Every mutation calls `setTree(next)` which pushes the *previous* tree onto
  // the undo stack.  Redo stack is reset on any new mutation (branch history).
  const undoStackRef = useRef([])
  const redoStackRef = useRef([])
  const HISTORY_MAX = 200

  const setTree = useCallback((next, opts = {}) => {
    setTreeRaw(prev => {
      if (prev && !opts.skipHistory) {
        undoStackRef.current.push(prev)
        if (undoStackRef.current.length > HISTORY_MAX) undoStackRef.current.shift()
        redoStackRef.current = []
      }
      return typeof next === 'function' ? next(prev) : next
    })
  }, [])

  const undo = useCallback(() => {
    const prev = undoStackRef.current.pop()
    if (!prev) return false
    setTreeRaw(cur => { if (cur) redoStackRef.current.push(cur); return prev })
    dirtyRef.current = true
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => triggerAutoSave(), 400)
    return true
  }, [])
  const redo = useCallback(() => {
    const nxt = redoStackRef.current.pop()
    if (!nxt) return false
    setTreeRaw(cur => { if (cur) undoStackRef.current.push(cur); return nxt })
    dirtyRef.current = true
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => triggerAutoSave(), 400)
    return true
  }, [])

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
    setTreeRaw((j.draftRevision || j.publishedRevision)?.tree || null)
    // Fresh load clears undo/redo history.
    undoStackRef.current = []
    redoStackRef.current = []
    setBlockCatalog(jb.blocks || [])
    setPreviewTs(Date.now())
    const rh = await fetch(`/api/admin/builder/pages/${pageId}/revisions`)
    if (rh.ok) { const jr = await rh.json(); setRevisions(jr.revisions || []) }
  }, [pageId])

  useEffect(() => { load() }, [load])

  // ── Auto-save with 900 ms debounce ───────────────────────────────────────
  const triggerAutoSave = useCallback(async () => {
    if (!dirtyRef.current) return
    setSaving(true)
    try {
      const r = await fetch(`/api/admin/builder/pages/${pageId}/draft`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tree, note: 'Auto-save' }),
      })
      const j = await r.json()
      if (j.ok) {
        dirtyRef.current = false; setAutoSaved(Date.now())
        // Do NOT reload the iframe while the user is actively editing text inline —
        // it would blow away their cursor. The iframe already reflects the latest
        // text via contenteditable, so a reload is redundant.
        if (!suppressReloadRef.current) setPreviewTs(Date.now())
      }
      else show(false, j.error || 'Save failed')
    } catch (e) { show(false, 'Save error: ' + e.message) }
    finally { setSaving(false) }
  }, [pageId, tree])

  const scheduleAutoSave = useCallback(() => {
    dirtyRef.current = true
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(triggerAutoSave, 900)
  }, [triggerAutoSave])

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
  // Protocol:
  //   { source:'nz-builder', type:'select',         blockId, blockType }
  //   { source:'nz-builder', type:'dragstart',      blockId }
  //   { source:'nz-builder', type:'move',           sourceId, targetId, position }
  //   { source:'nz-builder', type:'insert-new',     blockType, targetId, position }
  //   { source:'nz-builder', type:'editing-start',  blockId }
  //   { source:'nz-builder', type:'editing-end',    blockId, saved }
  //   { source:'nz-builder', type:'text-change',    blockId, text }
  //   { source:'nz-builder', type:'canvas-ready' }
  const [editingId, setEditingId] = useState(null)
  const suppressReloadRef = useRef(false)
  useEffect(() => {
    function onMsg(ev) {
      const m = ev.data
      if (!m || m.source !== 'nz-builder') return
      if (m.type === 'select') setSelectedId(m.blockId)
      else if (m.type === 'move') applyMove(m.sourceId, m.targetId, m.position)
      else if (m.type === 'insert-new') applyInsertNew(m.blockType, m.targetId, m.position)
      else if (m.type === 'editing-start') { setEditingId(m.blockId); setSelectedId(m.blockId); suppressReloadRef.current = true }
      else if (m.type === 'editing-end')   { setEditingId(null); suppressReloadRef.current = false }
      else if (m.type === 'text-change')   applyTextChange(m.blockId, m.text)
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree])

  // ── Drag & Drop tree operations ─────────────────────────────────────────
  const applyMove = useCallback((sourceId, targetId, position) => {
    if (!tree || !sourceId || !targetId || sourceId === targetId) return
    // Detach the source subtree first (keeps stable id + children).
    const { detached, tree: afterDetach } = detachNode(tree, sourceId)
    if (!detached) { show(false, 'Cannot move that block'); return }
    const inserted = insertRelative(afterDetach, detached, targetId, position)
    if (!inserted) { show(false, 'Invalid drop target — nesting rule blocked it'); return }
    setTree(inserted)
    setSelectedId(sourceId)   // stable ID preserved
    scheduleAutoSave()
  }, [tree, setTree, scheduleAutoSave])

  const applyInsertNew = useCallback((blockType, targetId, position) => {
    if (!tree || !blockType) return
    const newNode = makeNode(blockType)
    const inserted = insertRelative(tree, newNode, targetId, position)
    if (!inserted) { show(false, `${blockType} cannot be dropped there`); return }
    setTree(inserted)
    setSelectedId(newNode.id)
    scheduleAutoSave()
  }, [tree, setTree, scheduleAutoSave])

  // ── Phase 4 · Inline text edit ──────────────────────────────────────────
  // Updates a heading or text block's `text` prop from the canvas' inline
  // contenteditable field.  Text is plain-text only (see iframe script), so
  // there is no XSS surface — but we also cap length as belt-and-braces.
  const applyTextChange = useCallback((blockId, newText) => {
    if (!tree || !blockId) return
    const info = findNode(tree, blockId)
    if (!info) return
    const t = info.node.type
    if (t !== 'heading' && t !== 'text') return   // never accept text updates on other types
    const cap = t === 'heading' ? 500 : 5000
    const clean = String(newText || '').slice(0, cap)
    if (clean === (info.node.props?.text || '')) return
    const next = clone(tree)
    const found = findNode(next, blockId)
    if (!found) return
    found.node.props = { ...found.node.props, text: clean }
    setTree(next)             // undo/redo history push happens here
    scheduleAutoSave()
  }, [tree, setTree, scheduleAutoSave])

  // Phase 5 · Update a prop at the CURRENT breakpoint.
  // Desktop → writes to node.props (base)
  // Tablet/Mobile → writes to node.responsive[bp][key]
  const updateSelectedProps = (patch) => {
    if (!selectedId || !tree) return
    const next = clone(tree)
    const found = findNode(next, selectedId)
    if (!found) return
    if (device === 'desktop') {
      found.node.props = { ...found.node.props, ...patch }
    } else {
      found.node.responsive = found.node.responsive || {}
      found.node.responsive[device] = { ...(found.node.responsive[device] || {}), ...patch }
    }
    setTree(next)
    scheduleAutoSave()
  }
  // Reset a property at the current breakpoint (removes it from responsive.bp)
  const resetSelectedProp = (key) => {
    if (!selectedId || !tree || device === 'desktop') return
    const next = clone(tree)
    const found = findNode(next, selectedId)
    if (!found || !found.node.responsive?.[device]) return
    const bp = { ...found.node.responsive[device] }
    delete bp[key]
    if (Object.keys(bp).length) found.node.responsive[device] = bp
    else delete found.node.responsive[device]
    setTree(next)
    scheduleAutoSave()
  }
  // Reset ALL overrides at the current breakpoint
  const resetSelectedBreakpoint = () => {
    if (!selectedId || !tree || device === 'desktop') return
    if (!confirm(`Reset all ${device} overrides for this block?`)) return
    const next = clone(tree)
    const found = findNode(next, selectedId)
    if (!found || !found.node.responsive) return
    delete found.node.responsive[device]
    setTree(next)
    scheduleAutoSave()
  }
  // Copy from source breakpoint to target breakpoint on the selected block
  const copyBreakpointProps = (from, to) => {
    if (!selectedId || !tree) return
    const next = clone(tree)
    const found = findNode(next, selectedId)
    if (!found) return
    const src = from === 'desktop' ? found.node.props : (found.node.responsive?.[from] || {})
    if (!Object.keys(src).length) { show(false, `No ${from} overrides to copy`); return }
    if (to === 'desktop') { show(false, 'Copy TO desktop is not supported — edit desktop directly'); return }
    found.node.responsive = found.node.responsive || {}
    found.node.responsive[to] = { ...(found.node.responsive[to] || {}), ...src }
    setTree(next)
    scheduleAutoSave()
    show(true, `Copied ${from} → ${to}`)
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

  // ── Keyboard shortcuts ──────────────────────────────────────────────────
  useEffect(() => {
    function onKey(e) {
      // Skip when the user is typing in an input / textarea / contenteditable.
      const tgt = e.target
      const inField = tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.isContentEditable || tgt.tagName === 'SELECT')
      if (inField) return
      const meta = e.metaKey || e.ctrlKey
      // Undo / Redo
      if (meta && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); undo(); return }
      if (meta && ((e.shiftKey && (e.key === 'z' || e.key === 'Z')) || e.key === 'y' || e.key === 'Y')) { e.preventDefault(); redo(); return }
      // Save
      if (meta && (e.key === 's' || e.key === 'S')) { e.preventDefault(); saveNow(); return }
      // Duplicate
      if (meta && (e.key === 'd' || e.key === 'D') && selectedId) { e.preventDefault(); duplicateSelected(); return }
      // Delete
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && selectedId !== tree?.id) { e.preventDefault(); removeSelected(); return }
      // Move up / down within siblings
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && selectedId) {
        e.preventDefault(); moveSelected(e.key === 'ArrowUp' ? 'up' : 'down'); return
      }
      // Escape → deselect
      if (e.key === 'Escape') { setSelectedId(null); return }
      // Show shortcuts overlay
      if (e.key === '?' || (e.shiftKey && e.key === '/')) { e.preventDefault(); setShowShortcuts(true); return }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, tree, undo, redo])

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
            <button onClick={undo} className="p-1.5 rounded hover:bg-white/10 text-white/70 disabled:opacity-30" title="Undo (Cmd+Z)"><Undo2 className="w-3.5 h-3.5"/></button>
            <button onClick={redo} className="p-1.5 rounded hover:bg-white/10 text-white/70 disabled:opacity-30" title="Redo (Cmd+Shift+Z)"><Redo2 className="w-3.5 h-3.5"/></button>
          </div>
          <div className="flex items-center gap-0.5 border border-white/10 rounded-lg p-0.5 bg-white/5">
            {['desktop','tablet','mobile'].map(d => {
              const Ic = d==='desktop'?Monitor:d==='tablet'?Tablet:Smartphone
              return <button key={d} onClick={()=>setDevice(d)} className={`px-2 py-1 rounded ${device===d?'bg-[#7A1028]/40 text-white':'text-white/60'}`} title={d}><Ic className="w-3.5 h-3.5"/></button>
            })}
          </div>
          <button onClick={()=>setShowShortcuts(true)} className="p-1.5 rounded hover:bg-white/10 text-white/70 border border-white/10" title="Keyboard shortcuts (?)"><Keyboard className="w-3.5 h-3.5"/></button>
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

      {showShortcuts && (
        <div onClick={()=>setShowShortcuts(false)} className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div onClick={e=>e.stopPropagation()} className="nz-card p-6 max-w-md w-full">
            <div className="flex items-center justify-between mb-4">
              <div><div className="text-[10px] uppercase tracking-widest text-[#A52443]">Keyboard</div><h3 className="text-lg font-semibold">Shortcuts</h3></div>
              <button onClick={()=>setShowShortcuts(false)} className="text-white/50 hover:text-white">✕</button>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
              <div className="text-white/60">Undo</div><div className="font-mono text-right">Cmd/Ctrl + Z</div>
              <div className="text-white/60">Redo</div><div className="font-mono text-right">Cmd/Ctrl + Shift + Z</div>
              <div className="text-white/60">Save now</div><div className="font-mono text-right">Cmd/Ctrl + S</div>
              <div className="text-white/60">Duplicate</div><div className="font-mono text-right">Cmd/Ctrl + D</div>
              <div className="text-white/60">Delete block</div><div className="font-mono text-right">Delete · Backspace</div>
              <div className="text-white/60">Move up / down</div><div className="font-mono text-right">Alt + ↑ · Alt + ↓</div>
              <div className="text-white/60">Deselect</div><div className="font-mono text-right">Esc</div>
              <div className="text-white/60">This overlay</div><div className="font-mono text-right">?</div>
            </div>
          </div>
        </div>
      )}

      {banner && <div className={`px-3 py-1.5 rounded text-sm inline-flex items-center gap-2 ${banner.ok?'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300':'bg-amber-500/10 border border-amber-500/30 text-amber-300'}`}>{banner.ok?<Check className="w-4 h-4"/>:<AlertCircle className="w-4 h-4"/>}{banner.text}</div>}

      {/* 3-column editor */}
      <div className="grid grid-cols-12 gap-3 h-[calc(100vh-220px)] min-h-[560px]">
        {/* Palette */}
        <aside className="col-span-2 nz-card p-3 overflow-y-auto">
          <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Drag or click to add</div>
          <div className="grid grid-cols-2 gap-1.5">
            {blockCatalog.map(b => {
              const Ic = ICONS[b.type] || Box
              return (
                <button
                  key={b.type}
                  onClick={()=>addBlock(b.type)}
                  draggable
                  onDragStart={(e) => {
                    // Native HTML5 drag payload — the iframe canvas script reads
                    // both mime types to identify a palette-drop vs a move.
                    try {
                      e.dataTransfer.effectAllowed = 'copy'
                      e.dataTransfer.setData('text/nz-new-block', b.type)
                      e.dataTransfer.setData('text/plain', 'nz:new:' + b.type)
                    } catch(_) { /* noop */ }
                  }}
                  className="border border-white/10 rounded-lg py-2 px-2 hover:bg-white/[0.06] hover:border-[#A52443]/40 text-left group cursor-grab active:cursor-grabbing"
                  title={`Drag onto the canvas, or click to add after selected block`}
                >
                  <Ic className="w-4 h-4 text-white/70 group-hover:text-[#A52443]"/>
                  <div className="text-[10px] text-white/70 mt-1 truncate">{b.label}</div>
                </button>
              )
            })}
          </div>
          <div className="mt-4 pt-3 border-t border-white/10">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Layers</div>
            {tree && <Layer node={tree} depth={0} selectedId={selectedId} onSelect={setSelectedId} onDropLayer={(kind, args) => {
              if (kind === 'move')       applyMove(args.sourceId, args.targetId, args.position)
              else if (kind === 'insert-new') applyInsertNew(args.blockType, args.targetId, args.position)
            }}/>}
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
              <div className="mt-2 text-[10px] text-white/40">Double-click a Heading or Text on the canvas to edit inline.</div>
            </div>
          ) : (
            <>
              {editingId === selected.id && (
                <div className="mb-3 px-2 py-1.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[10px] inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"/>
                  Editing inline on canvas · text field disabled here until you exit
                </div>
              )}
              <Inspector node={selected} onChange={updateSelectedProps} onVisibility={updateSelectedVisibility} onRemove={removeSelected} onDuplicate={duplicateSelected} onMove={moveSelected} isRoot={selected.id === tree?.id} editingId={editingId} device={device} onResetProp={resetSelectedProp} onResetBreakpoint={resetSelectedBreakpoint} onCopyBp={copyBreakpointProps}/>
            </>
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
// Layers panel (mini-tree in the left sidebar) — with drag & drop reorder.
// Uses HTML5 native drag so it works on every browser without extra deps
// and provides keyboard access via Alt+↑/↓ on the selected block (see main
// component's keyboard handler).
// ────────────────────────────────────────────────────────────────────────────
function Layer({ node, depth, selectedId, onSelect, onDropLayer }) {
  const Ic = ICONS[node.type] || Box
  const active = selectedId === node.id
  const [dropPos, setDropPos] = useState(null)  // 'before' | 'after' | 'inside'
  return (
    <div>
      <button
        onClick={()=>onSelect(node.id)}
        draggable={depth > 0}       // root section itself is never draggable
        onDragStart={(e) => {
          if (depth === 0) return
          try {
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/nz-block-id', node.id)
            e.dataTransfer.setData('text/plain', 'nz:move:' + node.id)
          } catch(_) { /* noop */ }
        }}
        onDragOver={(e) => {
          const hasBlock = Array.from(e.dataTransfer.types || []).some(t => t === 'text/nz-block-id' || t === 'text/nz-new-block')
          if (!hasBlock) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          const rect = e.currentTarget.getBoundingClientRect()
          const relY = (e.clientY - rect.top) / rect.height
          const isContainer = node.type === 'section' || node.type === 'container'
          let pos = 'before'
          if (isContainer && relY > 0.30 && relY < 0.70) pos = 'inside'
          else if (relY > 0.5) pos = 'after'
          setDropPos(pos)
        }}
        onDragLeave={() => setDropPos(null)}
        onDrop={(e) => {
          e.preventDefault()
          const srcId = e.dataTransfer.getData('text/nz-block-id')
          const newType = e.dataTransfer.getData('text/nz-new-block')
          const pos = dropPos || 'after'
          setDropPos(null)
          if (newType)     onDropLayer('insert-new', { blockType: newType, targetId: node.id, position: pos })
          else if (srcId)  onDropLayer('move',       { sourceId: srcId,   targetId: node.id, position: pos })
        }}
        className={`w-full text-left flex items-center gap-1 py-0.5 text-[11px] rounded relative ${active?'bg-[#7A1028]/25 text-white':'text-white/70 hover:bg-white/[0.04]'} ${depth > 0 ? 'cursor-grab active:cursor-grabbing' : ''}`}
        style={{ paddingLeft: depth * 8 + 6 }}
      >
        {dropPos === 'before' && <span className="absolute -top-px left-0 right-0 h-0.5 bg-emerald-400 rounded-full pointer-events-none"/>}
        {dropPos === 'after'  && <span className="absolute -bottom-px left-0 right-0 h-0.5 bg-emerald-400 rounded-full pointer-events-none"/>}
        {dropPos === 'inside' && <span className="absolute inset-0 rounded ring-1 ring-emerald-400 bg-emerald-400/10 pointer-events-none"/>}
        <Ic className="w-3 h-3"/>{node.type}
      </button>
      {(node.children || []).map(c => <Layer key={c.id} node={c} depth={depth + 1} selectedId={selectedId} onSelect={onSelect} onDropLayer={onDropLayer}/>)}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Inspector — typed inputs per block type
// ────────────────────────────────────────────────────────────────────────────
function Inspector({ node, onChange, onVisibility, onRemove, onDuplicate, onMove, isRoot, editingId, device, onResetProp, onResetBreakpoint, onCopyBp }) {
  // Phase 5 · Resolve the EFFECTIVE value for each field at the current
  // breakpoint (base merged with tablet override merged with mobile override).
  // Also compute per-key overridden state so the UI can show an indicator.
  const base = node.props || {}
  const tabletOv = node.responsive?.tablet || {}
  const mobileOv = node.responsive?.mobile || {}
  const p = device === 'desktop' ? base
        : device === 'tablet'  ? { ...base, ...tabletOv }
        :                        { ...base, ...tabletOv, ...mobileOv }
  const overridesAtCurrentBp = device === 'desktop' ? {} : (device === 'tablet' ? tabletOv : mobileOv)
  const isOverridden = (key) => device !== 'desktop' && key in overridesAtCurrentBp
  const inheritedFrom = (key) => {
    if (device === 'desktop') return null
    if (device === 'tablet') return key in tabletOv ? null : 'desktop'
    if (key in mobileOv) return null
    if (key in tabletOv) return 'tablet'
    return 'desktop'
  }
  const isEditingInline = editingId === node.id
  const disableTextInput = isEditingInline && (node.type === 'heading' || node.type === 'text')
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

      {/* Phase 5 · Breakpoint band */}
      <div className={`rounded-lg border ${device==='desktop'?'border-white/10 bg-white/[0.02]':'border-emerald-500/30 bg-emerald-500/5'} p-2 text-[10px]`}>
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-1.5">
            {device==='desktop' ? <Monitor className="w-3 h-3"/> : device==='tablet' ? <Tablet className="w-3 h-3"/> : <Smartphone className="w-3 h-3"/>}
            <span className="uppercase tracking-widest font-semibold">{device}</span>
            {device !== 'desktop' && <span className="text-emerald-300">· overrides only</span>}
          </div>
          {device !== 'desktop' && (
            <div className="flex items-center gap-1">
              {device === 'tablet' && <button onClick={()=>onCopyBp('desktop','tablet')} className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10" title="Copy Desktop → Tablet">D→T</button>}
              {device === 'mobile' && <>
                <button onClick={()=>onCopyBp('desktop','mobile')} className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10" title="Copy Desktop → Mobile">D→M</button>
                <button onClick={()=>onCopyBp('tablet','mobile')} className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10" title="Copy Tablet → Mobile">T→M</button>
              </>}
              <button onClick={onResetBreakpoint} className="px-1.5 py-0.5 rounded text-red-300 hover:bg-red-500/10" title="Reset all overrides at this breakpoint">Reset all</button>
            </div>
          )}
        </div>
        {device !== 'desktop' && <div className="mt-1 text-white/50">{Object.keys(overridesAtCurrentBp).length} override{Object.keys(overridesAtCurrentBp).length===1?'':'s'}</div>}
      </div>

      {/* Per-type fields */}
      {node.type === 'section' && <>
        <TextField label="Padding Y" value={p.paddingY} onChange={v=>onChange({paddingY:v})} overridden={isOverridden('paddingY')} inheritedFrom={inheritedFrom('paddingY')} onReset={()=>onResetProp('paddingY')} placeholder="80px"/>
        <TextField label="Padding X" value={p.paddingX} onChange={v=>onChange({paddingX:v})} overridden={isOverridden('paddingX')} inheritedFrom={inheritedFrom('paddingX')} onReset={()=>onResetProp('paddingX')} placeholder="24px"/>
        <TextField label="Max width" value={p.maxWidth} onChange={v=>onChange({maxWidth:v})} overridden={isOverridden('maxWidth')} inheritedFrom={inheritedFrom('maxWidth')} onReset={()=>onResetProp('maxWidth')} placeholder="1200px"/>
        <TextField label="Background" value={p.background} onChange={v=>onChange({background:v})} overridden={isOverridden('background')} inheritedFrom={inheritedFrom('background')} onReset={()=>onResetProp('background')} placeholder="transparent · #fff · rgb(…)"/>
        <SelectField label="Text align" value={p.textAlign} onChange={v=>onChange({textAlign:v})} overridden={isOverridden('textAlign')} inheritedFrom={inheritedFrom('textAlign')} onReset={()=>onResetProp('textAlign')} options={['left','center','right']}/>
        <TextField label="Min height" value={p.minHeight} onChange={v=>onChange({minHeight:v})} overridden={isOverridden('minHeight')} inheritedFrom={inheritedFrom('minHeight')} onReset={()=>onResetProp('minHeight')} placeholder="e.g. 400px"/>
      </>}
      {node.type === 'container' && <>
        <SelectField label="Direction" value={p.direction} onChange={v=>onChange({direction:v})} overridden={isOverridden('direction')} inheritedFrom={inheritedFrom('direction')} onReset={()=>onResetProp('direction')} options={['column','row']}/>
        <SelectField label="Align" value={p.align} onChange={v=>onChange({align:v})} overridden={isOverridden('align')} inheritedFrom={inheritedFrom('align')} onReset={()=>onResetProp('align')} options={['start','center','end','stretch']}/>
        <TextField label="Gap" value={p.gap} onChange={v=>onChange({gap:v})} overridden={isOverridden('gap')} inheritedFrom={inheritedFrom('gap')} onReset={()=>onResetProp('gap')} placeholder="16px"/>
        <TextField label="Padding" value={p.padding} onChange={v=>onChange({padding:v})} overridden={isOverridden('padding')} inheritedFrom={inheritedFrom('padding')} onReset={()=>onResetProp('padding')} placeholder="16px"/>
        <TextField label="Background" value={p.background} onChange={v=>onChange({background:v})} overridden={isOverridden('background')} inheritedFrom={inheritedFrom('background')} onReset={()=>onResetProp('background')} placeholder="transparent"/>
        <TextField label="Radius" value={p.radius} onChange={v=>onChange({radius:v})} overridden={isOverridden('radius')} inheritedFrom={inheritedFrom('radius')} onReset={()=>onResetProp('radius')} placeholder="0px"/>
      </>}
      {node.type === 'heading' && <>
        <TextField label="Text" value={p.text} onChange={v=>onChange({text:v})} overridden={isOverridden('text')} inheritedFrom={inheritedFrom('text')} onReset={()=>onResetProp('text')} multiline disabled={disableTextInput}/>
        <SelectField label="Level" value={String(p.level)} onChange={v=>onChange({level:Number(v)})} overridden={isOverridden('level')} inheritedFrom={inheritedFrom('level')} onReset={()=>onResetProp('level')} options={['1','2','3','4','5','6']}/>
        <SelectField label="Align" value={p.align} onChange={v=>onChange({align:v})} overridden={isOverridden('align')} inheritedFrom={inheritedFrom('align')} onReset={()=>onResetProp('align')} options={['left','center','right']}/>
        <TextField label="Color" value={p.color} onChange={v=>onChange({color:v})} overridden={isOverridden('color')} inheritedFrom={inheritedFrom('color')} onReset={()=>onResetProp('color')} placeholder="e.g. #A52443"/>
        <TextField label="Font size" value={p.size} onChange={v=>onChange({size:v})} overridden={isOverridden('size')} inheritedFrom={inheritedFrom('size')} onReset={()=>onResetProp('size')} placeholder="e.g. 48px"/>
      </>}
      {node.type === 'text' && <>
        <TextField label="Text" value={p.text} onChange={v=>onChange({text:v})} overridden={isOverridden('text')} inheritedFrom={inheritedFrom('text')} onReset={()=>onResetProp('text')} multiline rows={5} disabled={disableTextInput}/>
        <SelectField label="Align" value={p.align} onChange={v=>onChange({align:v})} overridden={isOverridden('align')} inheritedFrom={inheritedFrom('align')} onReset={()=>onResetProp('align')} options={['left','center','right','justify']}/>
        <TextField label="Color" value={p.color} onChange={v=>onChange({color:v})} overridden={isOverridden('color')} inheritedFrom={inheritedFrom('color')} onReset={()=>onResetProp('color')}/>
        <TextField label="Font size" value={p.size} onChange={v=>onChange({size:v})} overridden={isOverridden('size')} inheritedFrom={inheritedFrom('size')} onReset={()=>onResetProp('size')}/>
      </>}
      {node.type === 'button' && <>
        <TextField label="Label" value={p.text} onChange={v=>onChange({text:v})} overridden={isOverridden('text')} inheritedFrom={inheritedFrom('text')} onReset={()=>onResetProp('text')}/>
        <TextField label="URL" value={p.href} onChange={v=>onChange({href:v})} overridden={isOverridden('href')} inheritedFrom={inheritedFrom('href')} onReset={()=>onResetProp('href')} placeholder="/shop or https://…"/>
        <SelectField label="Variant" value={p.variant} onChange={v=>onChange({variant:v})} overridden={isOverridden('variant')} inheritedFrom={inheritedFrom('variant')} onReset={()=>onResetProp('variant')} options={['primary','secondary','ghost','link']}/>
        <SelectField label="Size" value={p.size} onChange={v=>onChange({size:v})} overridden={isOverridden('size')} inheritedFrom={inheritedFrom('size')} onReset={()=>onResetProp('size')} options={['sm','md','lg']}/>
        <SelectField label="Align" value={p.align} onChange={v=>onChange({align:v})} overridden={isOverridden('align')} inheritedFrom={inheritedFrom('align')} onReset={()=>onResetProp('align')} options={['left','center','right']}/>
        <CheckField label="Open in new tab" value={p.newTab} onChange={v=>onChange({newTab:v})} overridden={isOverridden('newTab')} inheritedFrom={inheritedFrom('newTab')} onReset={()=>onResetProp('newTab')}/>
      </>}
      {node.type === 'image' && <>
        <TextField label="Image URL" value={p.url} onChange={v=>onChange({url:v})} overridden={isOverridden('url')} inheritedFrom={inheritedFrom('url')} onReset={()=>onResetProp('url')} placeholder="/uploads/…  or  https://…"/>
        <TextField label="Alt text" value={p.alt} onChange={v=>onChange({alt:v})} overridden={isOverridden('alt')} inheritedFrom={inheritedFrom('alt')} onReset={()=>onResetProp('alt')}/>
        <TextField label="Width" value={p.width} onChange={v=>onChange({width:v})} overridden={isOverridden('width')} inheritedFrom={inheritedFrom('width')} onReset={()=>onResetProp('width')} placeholder="100% or 400px"/>
        <TextField label="Height" value={p.height} onChange={v=>onChange({height:v})} overridden={isOverridden('height')} inheritedFrom={inheritedFrom('height')} onReset={()=>onResetProp('height')} placeholder="auto"/>
        <TextField label="Radius" value={p.radius} onChange={v=>onChange({radius:v})} overridden={isOverridden('radius')} inheritedFrom={inheritedFrom('radius')} onReset={()=>onResetProp('radius')}/>
        <SelectField label="Align" value={p.align} onChange={v=>onChange({align:v})} overridden={isOverridden('align')} inheritedFrom={inheritedFrom('align')} onReset={()=>onResetProp('align')} options={['left','center','right']}/>
        <TextField label="Link URL (optional)" value={p.href} onChange={v=>onChange({href:v})} overridden={isOverridden('href')} inheritedFrom={inheritedFrom('href')} onReset={()=>onResetProp('href')}/>
      </>}
      {node.type === 'spacer' && <>
        <TextField label="Height" value={p.height} onChange={v=>onChange({height:v})} overridden={isOverridden('height')} inheritedFrom={inheritedFrom('height')} onReset={()=>onResetProp('height')} placeholder="32px"/>
      </>}
      {node.type === 'divider' && <>
        <TextField label="Color" value={p.color} onChange={v=>onChange({color:v})} overridden={isOverridden('color')} inheritedFrom={inheritedFrom('color')} onReset={()=>onResetProp('color')}/>
        <TextField label="Thickness" value={p.thickness} onChange={v=>onChange({thickness:v})} overridden={isOverridden('thickness')} inheritedFrom={inheritedFrom('thickness')} onReset={()=>onResetProp('thickness')} placeholder="1px"/>
        <TextField label="Margin Y" value={p.marginY} onChange={v=>onChange({marginY:v})} overridden={isOverridden('marginY')} inheritedFrom={inheritedFrom('marginY')} onReset={()=>onResetProp('marginY')} placeholder="16px"/>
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

// Tiny form primitives — Phase 5-aware (per-key override indicator + reset).
function FieldRow({ label, overridden, inheritedFrom, onReset, children }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest mb-1 flex items-center gap-1">
        <span className={overridden ? 'text-emerald-300' : 'text-white/50'}>{label}</span>
        {overridden && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" title="Overridden at this breakpoint"/>}
        {inheritedFrom && <span className="text-white/30 normal-case tracking-normal">· inherits from {inheritedFrom}</span>}
        {overridden && onReset && <button onClick={onReset} className="ml-auto text-[9px] px-1 py-0.5 rounded text-red-300 hover:bg-red-500/10 uppercase tracking-widest" title="Reset to inherited value">Reset</button>}
      </div>
      {children}
    </div>
  )
}
function TextField({ label, value, onChange, multiline, rows = 2, placeholder, disabled, overridden, inheritedFrom, onReset }) {
  return (
    <FieldRow label={label} overridden={overridden} inheritedFrom={inheritedFrom} onReset={onReset}>
      {multiline
        ? <textarea value={value || ''} onChange={e=>onChange(e.target.value)} rows={rows} placeholder={placeholder} disabled={disabled} className={`w-full bg-white/5 border rounded-md px-2.5 py-1.5 text-xs outline-none focus:border-[#A52443] disabled:opacity-50 ${overridden?'border-emerald-500/40':'border-white/10'}`}/>
        : <input value={value || ''} onChange={e=>onChange(e.target.value)} placeholder={placeholder} disabled={disabled} className={`w-full bg-white/5 border rounded-md px-2.5 py-1.5 text-xs outline-none focus:border-[#A52443] disabled:opacity-50 ${overridden?'border-emerald-500/40':'border-white/10'}`}/>}
    </FieldRow>
  )
}
function SelectField({ label, value, onChange, options, overridden, inheritedFrom, onReset }) {
  return (
    <FieldRow label={label} overridden={overridden} inheritedFrom={inheritedFrom} onReset={onReset}>
      <select value={value || ''} onChange={e=>onChange(e.target.value)} className={`w-full bg-white/5 border rounded-md px-2 py-1.5 text-xs outline-none focus:border-[#A52443] ${overridden?'border-emerald-500/40':'border-white/10'}`}>
        {options.map(o => <option key={o} value={o} className="bg-neutral-900">{o}</option>)}
      </select>
    </FieldRow>
  )
}
function CheckField({ label, value, onChange, overridden, onReset }) {
  return (
    <label className="inline-flex items-center gap-2 cursor-pointer">
      <input type="checkbox" checked={!!value} onChange={e=>onChange(e.target.checked)} className="accent-[#A52443]"/>
      <span className={`text-xs ${overridden?'text-emerald-300':'text-white/80'}`}>{label}{overridden && ' •'}</span>
      {overridden && onReset && <button onClick={(e)=>{e.preventDefault();onReset()}} className="text-[9px] text-red-300 hover:underline">reset</button>}
    </label>
  )
}
function IconBtn({ children, onClick, title, danger }) {
  return <button onClick={onClick} title={title} className={`p-1 rounded hover:bg-white/10 ${danger?'text-red-300 hover:bg-red-500/10':'text-white/70'}`}>{children}</button>
}
