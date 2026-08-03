'use client'
import { useEffect, useState, useRef, useCallback } from 'react'
import Link from 'next/link'
import { ArrowLeft, Save, Send, Eye, Monitor, Tablet, Smartphone, Loader2, Check, AlertCircle, RotateCcw, History, Upload } from 'lucide-react'

// ── Editable field types the Inspector renders. ─────────────────────────────
// The `editType` attribute on the DOM element (data-nz-edit-type) determines
// which form fields we show.  We keep this list small on purpose — every new
// type must map to something the overlay runtime already knows how to patch
// (text | image | link | html).  Anything unknown falls back to plain text.
const FIELD_TYPES = ['text', 'image', 'link', 'html']

export default function LiveHomeClient() {
  const iframeRef = useRef(null)
  const [device, setDevice] = useState('desktop')
  const [selected, setSelected] = useState(null)   // { editId, editType, currentValue }
  const [draft, setDraft] = useState({})           // pending unsaved patch
  const [overrides, setOverrides] = useState({})   // last saved draft overrides
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [banner, setBanner] = useState(null)       // {ok:boolean, text:string}
  const [reloadTick, setReloadTick] = useState(0)
  const [snapshots, setSnapshots] = useState([])
  const dirty = Object.keys(draft).length > 0

  const show = (ok, text) => { setBanner({ ok, text }); setTimeout(() => setBanner(null), 3200) }

  const loadOverrides = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/homepage/overrides?mode=draft')
      if (r.ok) { const j = await r.json(); setOverrides(j.overrides || {}) }
    } catch (_) { /* noop */ }
  }, [])
  const loadSnapshots = useCallback(async () => {
    try { const r = await fetch('/api/admin/homepage/overrides/snapshots'); if (r.ok) { const j = await r.json(); setSnapshots(j.snapshots || []) } } catch (_) { /* noop */ }
  }, [])
  useEffect(() => { loadOverrides(); loadSnapshots() }, [loadOverrides, loadSnapshots])

  // Listen for messages from the live-edit runtime running in the iframe.
  useEffect(() => {
    const onMsg = (ev) => {
      const d = ev.data || {}
      if (d.source !== 'nz-live-edit') return
      if (d.type === 'ready') { setBanner({ ok: true, text: 'Live editor ready · click any element to start' }); setTimeout(()=>setBanner(null), 2500) }
      else if (d.type === 'select') {
        setSelected({ editId: d.editId, editType: d.editType, currentValue: d.currentValue })
      }
      else if (d.type === 'clear') { setSelected(null) }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [])

  const post = (payload) => {
    try { iframeRef.current?.contentWindow?.postMessage({ source: 'nz-live-edit', ...payload }, '*') } catch (_) { /* noop */ }
  }

  // Apply a change to the local draft + optimistically update the iframe DOM.
  const applyChange = (editId, editType, value) => {
    // Store the override value in the right shape for the API.
    // text  → { type:'text',  value: string }
    // link  → { type:'json',  value: { text, href } } stored as two keys `${id}.text` `${id}.href`
    // image → { type:'json',  value: { src, alt } }  stored as two keys `${id}.src`  `${id}.alt`
    const next = { ...draft }
    if (editType === 'link') {
      if (value.text != null) next[`${editId}.text`] = { type: 'text', value: value.text }
      if (value.href != null) next[`${editId}.href`] = { type: 'url',  value: value.href }
    } else if (editType === 'image') {
      if (value.src != null) next[`${editId}.src`] = { type: 'image', value: value.src }
      if (value.alt != null) next[`${editId}.alt`] = { type: 'text',  value: value.alt }
    } else if (editType === 'html') {
      next[editId] = { type: 'html', value: value.html || '' }
    } else {
      next[editId] = { type: 'text', value: value.text || '' }
    }
    setDraft(next)
    // Live-update the iframe DOM so the admin sees instant feedback.
    post({ type: 'apply', editId, editType, value })
    setSelected(prev => prev && prev.editId === editId ? { ...prev, currentValue: { ...prev.currentValue, ...value } } : prev)
  }

  const saveDraft = async () => {
    if (!dirty) return
    setSaving(true)
    try {
      const r = await fetch('/api/admin/homepage/overrides', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patch: draft }),
      })
      const j = await r.json()
      if (j.ok !== false) { show(true, 'Draft saved'); setDraft({}); await loadOverrides() }
      else show(false, j.error || 'Save failed')
    } catch (e) { show(false, 'Save failed: ' + e.message) }
    finally { setSaving(false) }
  }

  const publishNow = async () => {
    if (dirty) await saveDraft()
    if (!confirm('Publish the current draft to the LIVE homepage?\n\nAll visitors will immediately see the changes.  The previous published state is saved as a snapshot so you can Restore at any time.')) return
    setPublishing(true)
    try {
      const r = await fetch('/api/admin/homepage/overrides/publish', { method: 'POST' })
      const j = await r.json()
      if (j.ok) { show(true, `Published (${j.count} overrides live)`); setReloadTick(t => t + 1); await loadSnapshots() }
      else show(false, j.error || 'Publish failed')
    } catch (e) { show(false, 'Publish failed: ' + e.message) }
    finally { setPublishing(false) }
  }

  const resetDraft = async () => {
    if (!confirm('Discard un-saved draft edits and reload the published version?')) return
    await fetch('/api/admin/homepage/overrides/reset', { method: 'POST' })
    setDraft({}); setReloadTick(t => t + 1); await loadOverrides()
    show(true, 'Reset — showing published state')
  }
  const restoreOriginal = async () => {
    if (!confirm('Restore the ORIGINAL (hard-coded) homepage?\n\nAll overrides — draft AND published — will be cleared, sending / back to the source-code defaults.  A snapshot of the current published set is stored so you can undo.')) return
    await fetch('/api/admin/homepage/overrides/restore-original', { method: 'POST' })
    setDraft({}); setReloadTick(t => t + 1); await loadOverrides(); await loadSnapshots()
    show(true, 'Restored original homepage')
  }
  const restoreSnapshot = async (index) => {
    if (!confirm(`Restore snapshot #${index + 1} as the new DRAFT?\n\nUse Publish to send it live.`)) return
    await fetch(`/api/admin/homepage/overrides/snapshots/${index}/restore`, { method: 'POST' })
    setDraft({}); setReloadTick(t => t + 1); await loadOverrides()
    show(true, 'Snapshot restored as draft')
  }
  const openPreviewDraft = () => window.open('/?preview=draft', '_blank', 'noopener')

  const deviceWidth = { desktop: '100%', tablet: '834px', mobile: '390px' }[device]

  return (
    <div className="space-y-3 h-[calc(100vh-80px)] min-h-[560px] flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="min-w-0">
          <Link href="/admin/site-builder" className="text-xs text-white/60 hover:text-white inline-flex items-center gap-1"><ArrowLeft className="w-3 h-3"/>All pages</Link>
          <h1 className="text-xl font-semibold mt-1 truncate">Live Home Editor</h1>
          <div className="text-xs text-white/50 font-mono">on-page editing · homepage/overrides</div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-0.5 border border-white/10 rounded-lg p-0.5 bg-white/5">
            {['desktop','tablet','mobile'].map(d => {
              const Ic = d==='desktop'?Monitor:d==='tablet'?Tablet:Smartphone
              return <button key={d} onClick={()=>setDevice(d)} className={`px-2 py-1 rounded ${device===d?'bg-[#7A1028]/40 text-white':'text-white/60'}`} title={d}><Ic className="w-3.5 h-3.5"/></button>
            })}
          </div>
          <div className="text-[10px] text-white/50 min-w-[100px] text-right">
            {dirty ? <span className="text-amber-300">{Object.keys(draft).length} unsaved</span> : <span className="text-emerald-300">All saved</span>}
          </div>
          <button onClick={saveDraft} disabled={saving || !dirty} className="nz-ghost-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1 disabled:opacity-50">{saving ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Save className="w-3.5 h-3.5"/>}Save draft</button>
          <button onClick={openPreviewDraft} className="nz-ghost-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1"><Eye className="w-3.5 h-3.5"/>Preview draft</button>
          <button onClick={resetDraft} className="nz-ghost-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1"><RotateCcw className="w-3.5 h-3.5"/>Reset</button>
          <button onClick={publishNow} disabled={publishing} className="nz-orange-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1">{publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Send className="w-3.5 h-3.5"/>}Publish</button>
        </div>
      </div>

      {banner && <div className={`px-3 py-1.5 rounded text-sm inline-flex items-center gap-2 ${banner.ok?'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300':'bg-amber-500/10 border border-amber-500/30 text-amber-300'}`}>{banner.ok?<Check className="w-4 h-4"/>:<AlertCircle className="w-4 h-4"/>}{banner.text}</div>}

      {/* 2-column editor: iframe canvas + inspector */}
      <div className="grid grid-cols-12 gap-3 flex-1 min-h-0">
        <div className="col-span-9 nz-card overflow-hidden flex flex-col">
          <div className="px-3 py-1.5 border-b border-white/10 flex items-center justify-between text-[10px] text-white/50">
            <span>Live homepage · hover to preview · click to edit</span>
            <button onClick={()=>setReloadTick(t=>t+1)} className="hover:text-white inline-flex items-center gap-1">Reload iframe</button>
          </div>
          <div className="flex-1 overflow-auto bg-neutral-900 flex justify-center">
            <div style={{ width: deviceWidth, maxWidth: '100%', minHeight: '100%', transition: 'width 200ms', background:'#0a0a0a' }}>
              <iframe
                ref={iframeRef}
                key={reloadTick}
                src={`/?edit=1&t=${reloadTick}`}
                className="w-full h-full min-h-[700px] border-0"
                title="Live homepage editor"
              />
            </div>
          </div>
        </div>

        {/* Inspector */}
        <aside className="col-span-3 nz-card p-3 overflow-y-auto flex flex-col gap-3">
          {!selected ? (
            <div className="text-white/50 text-xs text-center py-10">
              <div className="text-3xl mb-2">👆</div>
              Click any element on the real homepage to edit it.
              <div className="mt-3 text-[10px] text-white/40">
                Hover shows an outline · click selects · Esc deselects.
                Changes save to a Draft first — Publish makes them live.
              </div>
            </div>
          ) : (
            <FieldEditor selected={selected} onApply={applyChange} draft={draft} overrides={overrides}/>
          )}

          {snapshots.length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer text-[10px] uppercase tracking-widest text-white/50 inline-flex items-center gap-1"><History className="w-3 h-3"/>Snapshots ({snapshots.length})</summary>
              <div className="mt-2 space-y-1 max-h-40 overflow-y-auto text-[10px]">
                {snapshots.map(s => (
                  <div key={s.index} className="flex items-center justify-between gap-2 py-1 border-b border-white/5">
                    <div>
                      <div>#{s.index + 1} · {s.size} keys</div>
                      <div className="text-white/40">{s.at ? new Date(s.at).toLocaleString() : '—'}</div>
                    </div>
                    <button onClick={()=>restoreSnapshot(s.index)} className="nz-ghost-btn px-2 py-0.5 rounded text-[10px]">Restore</button>
                  </div>
                ))}
              </div>
            </details>
          )}

          <button onClick={restoreOriginal} className="mt-auto text-[10px] text-white/50 hover:text-red-300 self-start">↩ Restore original homepage</button>
        </aside>
      </div>
    </div>
  )
}

// ─── Field-type-aware Inspector body ─────────────────────────────────────────
function FieldEditor({ selected, onApply, draft, overrides }) {
  const { editId, editType, currentValue } = selected
  const t = FIELD_TYPES.includes(editType) ? editType : 'text'
  // Header showing the field's stable id.
  return (
    <div className="space-y-3">
      <div className="pb-2 border-b border-white/5">
        <div className="text-[10px] uppercase tracking-widest text-[#A52443]">Editing</div>
        <div className="text-sm font-semibold break-all">{editId}</div>
        <div className="text-[10px] text-white/40 mt-0.5">type: {t}</div>
      </div>

      {t === 'text' && (
        <TextField label="Content" value={currentValue?.text || ''} multiline onChange={(v)=>onApply(editId, 'text', { text: v })}/>
      )}
      {t === 'html' && (
        <TextField label="HTML content" value={currentValue?.html || ''} multiline onChange={(v)=>onApply(editId, 'html', { html: v })}/>
      )}
      {t === 'link' && (
        <>
          <TextField label="Label"  value={currentValue?.text || ''} onChange={(v)=>onApply(editId, 'link', { text: v })}/>
          <TextField label="URL / anchor" value={currentValue?.href || ''} onChange={(v)=>onApply(editId, 'link', { href: v })} mono/>
        </>
      )}
      {t === 'image' && (
        <>
          <TextField label="Image URL" value={currentValue?.src || ''} onChange={(v)=>onApply(editId, 'image', { src: v })} mono/>
          <TextField label="Alt text"  value={currentValue?.alt || ''} onChange={(v)=>onApply(editId, 'image', { alt: v })}/>
          {currentValue?.src && (
            <div className="mt-2 rounded border border-white/10 overflow-hidden bg-black/40">
              <img src={currentValue.src} alt="" className="w-full h-32 object-contain"/>
            </div>
          )}
        </>
      )}
      {!FIELD_TYPES.includes(editType) && (
        <div className="rounded-lg border border-yellow-500/40 bg-yellow-500/10 p-2 text-[11px] text-yellow-200">
          <div className="font-semibold uppercase tracking-widest text-[10px] mb-1">{editType}</div>
          <div>This element has an editable ID but doesn&apos;t map to a first-class field type yet.  Edit its parent block for now.</div>
        </div>
      )}

      <div className="text-[10px] text-white/40 pt-2 border-t border-white/5">
        {draft[editId] || draft[`${editId}.text`] || draft[`${editId}.href`] || draft[`${editId}.src`] ? '● unsaved change on this field' : (overrides[editId] || overrides[`${editId}.text`] || overrides[`${editId}.href`] || overrides[`${editId}.src`] ? '● draft override saved' : '● showing hard-coded default')}
      </div>
    </div>
  )
}

function TextField({ label, value, onChange, multiline, mono }) {
  const [local, setLocal] = useState(value || '')
  useEffect(() => { setLocal(value || '') }, [value])
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">{label}</div>
      {multiline ? (
        <textarea value={local} onChange={e=>setLocal(e.target.value)} onBlur={()=>onChange(local)}
          className={`w-full bg-white/5 border border-white/10 rounded-md px-2.5 py-1.5 text-xs outline-none focus:border-[#A52443] ${mono?'font-mono':''}`} rows={4}/>
      ) : (
        <input value={local} onChange={e=>setLocal(e.target.value)} onBlur={()=>onChange(local)}
          className={`w-full bg-white/5 border border-white/10 rounded-md px-2.5 py-1.5 text-xs outline-none focus:border-[#A52443] ${mono?'font-mono':''}`}/>
      )}
    </div>
  )
}
