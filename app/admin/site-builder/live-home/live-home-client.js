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

  // Upload image via existing Cloudinary endpoint, returns secure_url.
  const uploadImage = useCallback(async (file) => {
    // Convert to data URL — Cloudinary accepts base64.
    const dataUrl = await new Promise((resolve, reject) => {
      const fr = new FileReader()
      fr.onload = () => resolve(fr.result); fr.onerror = () => reject(new Error('read failed'))
      fr.readAsDataURL(file)
    })
    const r = await fetch('/api/admin/upload-image', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl }),
    })
    const j = await r.json()
    if (!r.ok || !j.url) throw new Error(j.error || 'Upload failed')
    return j.url
  }, [])

  // Reset a single element by clearing every draft entry whose key starts
  // with the editId prefix.  Supports "content" fields (editId directly)
  // AND compound "link"/"image" fields (editId.text / editId.href / editId.src /
  // editId.alt) AND animation knobs (editId.<subkey>).
  const resetField = useCallback(async (editId, editType) => {
    if (!confirm(`Reset "${editId}" back to the original hard-coded value?`)) return
    // Build a patch of nulls for every key that starts with the prefix.
    const keysInDraft = Object.keys(draft).filter(k => k === editId || k.startsWith(editId + '.'))
    const keysInOv    = Object.keys(overrides).filter(k => k === editId || k.startsWith(editId + '.'))
    const patch = {}
    for (const k of new Set([...keysInDraft, ...keysInOv])) patch[k] = { type: 'text', value: null }
    if (!Object.keys(patch).length) { show(true, 'Already at default'); return }
    try {
      await fetch('/api/admin/homepage/overrides', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patch }),
      })
      // Also clear from local unsaved draft.
      const next = { ...draft }
      for (const k of keysInDraft) delete next[k]
      setDraft(next)
      await loadOverrides()
      setReloadTick(t => t + 1)
      show(true, `Reset ${editId} (draft)`)
    } catch (e) { show(false, 'Reset failed: ' + e.message) }
  }, [draft, overrides, loadOverrides])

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
    } else if (editType === 'number') {
      // Animation / dimension knobs — store as number so overrides.js keeps them numeric.
      next[editId] = { type: 'number', value: Number(value.value) }
    } else if (editType === 'boolean') {
      next[editId] = { type: 'boolean', value: !!value.value }
    } else {
      // Plain text (default) — also used for select/color values.
      next[editId] = { type: 'text', value: value.text != null ? value.text : (value.value != null ? String(value.value) : '') }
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
            <FieldEditor selected={selected} onApply={applyChange} draft={draft} overrides={overrides} uploadImage={uploadImage} resetField={resetField}/>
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
// Type-specific tab layouts.  Anything not listed defaults to a single
// "Content" tab (safe fallback for unknown edit types).
const TABS_BY_TYPE = {
  text:           ['Content'],
  html:           ['Content'],
  link:           ['Content', 'Style'],
  image:          ['Content', 'Style'],
  'hero-tshirt':  ['Media', 'Position', 'Animation', 'Hover'],
  'hero-particles': ['Effects'],
  'music-widget': ['Content', 'Playback', 'Position'],
  'feature-item': ['Content'],
  section:        ['Content', 'Style'],
}

function FieldEditor({ selected, onApply, draft, overrides, uploadImage, resetField }) {
  const { editId, editType, currentValue } = selected
  const tabs = TABS_BY_TYPE[editType] || ['Content']
  const [tab, setTab] = useState(tabs[0])
  // Reset chosen tab when selection changes so we always land on the first
  // panel a given block exposes.
  useEffect(() => { setTab(tabs[0]) }, [editId, editType]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-3">
      <div className="pb-2 border-b border-white/5">
        <div className="text-[10px] uppercase tracking-widest text-[#A52443]">Editing · {editType}</div>
        <div className="text-sm font-semibold break-all">{editId}</div>
      </div>
      {tabs.length > 1 && (
        <div className="flex flex-wrap gap-0.5 text-[10px] border border-white/10 rounded p-0.5 bg-white/[0.02]">
          {tabs.map(t => (
            <button key={t} onClick={()=>setTab(t)} className={`flex-1 px-1.5 py-1 rounded ${tab===t?'bg-[#7A1028]/40 text-white':'text-white/60'}`}>{t}</button>
          ))}
        </div>
      )}

      {/* Content panels */}
      {tab === 'Content' && editType === 'text' && (
        <TextField label="Content" value={currentValue?.text || ''} multiline onChange={(v)=>onApply(editId, 'text', { text: v })}/>
      )}
      {tab === 'Content' && editType === 'html' && (
        <TextField label="HTML content" value={currentValue?.html || ''} multiline onChange={(v)=>onApply(editId, 'html', { html: v })}/>
      )}
      {tab === 'Content' && editType === 'link' && (
        <>
          <TextField label="Label" value={currentValue?.text || ''} onChange={(v)=>onApply(editId, 'link', { text: v })}/>
          <TextField label="URL / anchor" value={currentValue?.href || ''} onChange={(v)=>onApply(editId, 'link', { href: v })} mono
            validate={(v)=> /^(https?:|\/|#|mailto:|tel:)/i.test(v) || !v ? null : 'URL must start with http(s), /, #, mailto: or tel:'}/>
        </>
      )}
      {tab === 'Content' && editType === 'image' && (
        <>
          <TextField label="Image URL" value={currentValue?.src || ''} onChange={(v)=>onApply(editId, 'image', { src: v })} mono/>
          <TextField label="Alt text"  value={currentValue?.alt || ''} onChange={(v)=>onApply(editId, 'image', { alt: v })}/>
          <UploadImageButton onUpload={(url) => onApply(editId, 'image', { src: url })} uploadImage={uploadImage}/>
          {currentValue?.src && (
            <div className="mt-2 rounded border border-white/10 overflow-hidden bg-black/40">
              <img src={currentValue.src} alt="" className="w-full h-32 object-contain"/>
            </div>
          )}
        </>
      )}
      {tab === 'Content' && editType === 'section' && (
        <div className="rounded-lg border border-white/10 p-2 bg-white/[0.02] text-[11px] text-white/70">
          <div className="font-semibold uppercase tracking-widest text-[10px] mb-1 text-white/50">Section wrapper</div>
          <div>Sections don&apos;t hold text or images directly — click the text, image, button, or icon inside this section to edit its individual content.  Switch to the <b>Style</b> tab to swap the card image or tweak object-fit / radius / opacity.</div>
        </div>
      )}
      {tab === 'Content' && editType === 'feature-item' && (
        <>
          <TextField label="Title" value={draft[`${editId}.title`]?.value || overrides[`${editId}.title`]?.value || ''} onChange={(v)=>onApply(`${editId}.title`, 'text', { text: v })}/>
          <TextField label="Body"  value={draft[`${editId}.body`]?.value || overrides[`${editId}.body`]?.value || draft[`${editId}.desc`]?.value || overrides[`${editId}.desc`]?.value || ''} onChange={(v)=>onApply(`${editId}.body`, 'text', { text: v })} multiline/>
        </>
      )}

      {/* Media (hero-tshirt) */}
      {tab === 'Media' && editType === 'hero-tshirt' && (
        <>
          <StyleNumericSlider editId="hero.tshirt.src" label="Image URL (data:text)" isText onApply={onApply} draft={draft} overrides={overrides} default_="/hero-tshirt.png"/>
          <UploadImageButton label="Upload new t-shirt PNG" onUpload={(url) => onApply('hero.tshirt.src', 'text', { text: url })} uploadImage={uploadImage}/>
          <StyleNumericSlider editId="hero.tshirt.alt" label="Alt text" isText onApply={onApply} draft={draft} overrides={overrides} default_="Nomadz Gear premium 2-tone t-shirt"/>
        </>
      )}
      {/* Position (hero-tshirt) */}
      {tab === 'Position' && editType === 'hero-tshirt' && (
        <>
          <StyleNumericSlider editId="hero.tshirt.scale"    label="Scale"        min={0.3} max={2.5} step={0.05} default_={1} onApply={onApply} draft={draft} overrides={overrides}/>
          <StyleNumericSlider editId="hero.tshirt.rotate"   label="Rotation°"    min={-180} max={180} step={1} default_={0} onApply={onApply} draft={draft} overrides={overrides}/>
          <StyleNumericSlider editId="hero.tshirt.offsetX"  label="X offset px"  min={-400} max={400} step={2} default_={0} onApply={onApply} draft={draft} overrides={overrides}/>
          <StyleNumericSlider editId="hero.tshirt.offsetY"  label="Y offset px"  min={-400} max={400} step={2} default_={0} onApply={onApply} draft={draft} overrides={overrides}/>
          <StyleNumericSlider editId="hero.tshirt.parallax" label="Mouse parallax" min={0} max={3} step={0.05} default_={1} onApply={onApply} draft={draft} overrides={overrides}/>
        </>
      )}
      {/* Animation (hero-tshirt) */}
      {tab === 'Animation' && editType === 'hero-tshirt' && (
        <>
          <ToggleField label="Enable float" editId="hero.tshirt.floatEnabled" default_={true} onApply={onApply} draft={draft} overrides={overrides}/>
          <StyleNumericSlider editId="hero.tshirt.floatSpeed"    label="Float duration (s)" min={2} max={60} step={0.5} default_={14} onApply={onApply} draft={draft} overrides={overrides}/>
          <StyleNumericSlider editId="hero.tshirt.floatDistance" label="Float distance (px)" min={0} max={60} step={1} default_={10} onApply={onApply} draft={draft} overrides={overrides}/>
          <ToggleField label="Enable 360° spin" editId="hero.tshirt.spinEnabled" default_={false} onApply={onApply} draft={draft} overrides={overrides}/>
          <StyleNumericSlider editId="hero.tshirt.spinSpeed" label="Spin duration (s)" min={2} max={120} step={1} default_={40} onApply={onApply} draft={draft} overrides={overrides}/>
          <ToggleField label="Clockwise" editId="hero.tshirt.spinClockwise" default_={true} onApply={onApply} draft={draft} overrides={overrides}/>
        </>
      )}
      {tab === 'Hover' && editType === 'hero-tshirt' && (
        <div className="text-[11px] text-white/60 rounded border border-white/10 p-2 bg-white/[0.02]">Hover interactions are driven by Framer Motion&apos;s intrinsic transition curves.  Adjust <b>Float</b> or <b>Spin</b> on the Animation tab to control perceived motion — dedicated per-hover controls will land in the next iteration.</div>
      )}

      {/* Effects (hero-particles) */}
      {tab === 'Effects' && editType === 'hero-particles' && (
        <>
          <ToggleField        label="Particles enabled"   editId="hero.particles.enabled"  default_={true} onApply={onApply} draft={draft} overrides={overrides}/>
          <StyleNumericSlider editId="hero.particles.count"      label="Particle count"      min={0} max={200} step={2} default_={60} onApply={onApply} draft={draft} overrides={overrides}/>
          <StyleNumericSlider editId="hero.particles.dustCount"  label="Big dust count"      min={0} max={60}  step={1} default_={18} onApply={onApply} draft={draft} overrides={overrides}/>
          <StyleNumericSlider editId="hero.particles.speed"      label="Speed multiplier"    min={0.2} max={4} step={0.1} default_={1} onApply={onApply} draft={draft} overrides={overrides}/>
          <StyleNumericSlider editId="hero.particles.opacity"    label="Opacity multiplier"  min={0} max={1} step={0.05} default_={1} onApply={onApply} draft={draft} overrides={overrides}/>
          <ColorField         label="Particle color" editId="hero.particles.color" default_="#E85D7C" onApply={onApply} draft={draft} overrides={overrides}/>
        </>
      )}

      {/* Music */}
      {tab === 'Content' && editType === 'music-widget' && (
        <>
          <ToggleField label="Music enabled" editId="music.enabled" default_={true} onApply={onApply} draft={draft} overrides={overrides}/>
          <TextField   label="YouTube video ID" value={draft['music.youtubeId']?.value || overrides['music.youtubeId']?.value || 'neV3EPgvZ3g'} onChange={(v)=>onApply('music.youtubeId', 'text', { text: v.trim() })} mono/>
        </>
      )}
      {tab === 'Playback' && editType === 'music-widget' && (
        <>
          <StyleNumericSlider editId="music.volume" label="Volume (0-100)" min={0} max={100} step={1} default_={25} onApply={onApply} draft={draft} overrides={overrides}/>
          <ToggleField label="Autoplay"     editId="music.autoplay"    default_={true}  onApply={onApply} draft={draft} overrides={overrides}/>
          <ToggleField label="Start muted"  editId="music.startMuted"  default_={true}  onApply={onApply} draft={draft} overrides={overrides}/>
          <ToggleField label="Loop"          editId="music.loop"        default_={true}  onApply={onApply} draft={draft} overrides={overrides}/>
        </>
      )}
      {tab === 'Position' && editType === 'music-widget' && (
        <>
          <ToggleField label="Show control button" editId="music.showControl" default_={true} onApply={onApply} draft={draft} overrides={overrides}/>
          <SelectField label="Corner position"    editId="music.position" default_="bottom-left" options={['bottom-left','bottom-right','top-left','top-right']} onApply={onApply} draft={draft} overrides={overrides}/>
        </>
      )}

      {/* Style (link buttons & sections) */}
      {tab === 'Style' && (
        <>
          {editType === 'link' && (
            <div className="rounded border border-white/10 p-2 bg-white/[0.02] text-[11px] text-white/70">Deep button styling (colors, borders, radius) inherits from your Global Design System. Adjust it from <b>Admin → Site Builder → Manage themes</b> for consistency across the site.</div>
          )}
          {editType === 'image' && (
            <>
              <SelectField label="Object fit" editId={`${editId}.objectFit`} default_="cover" options={['cover','contain','fill','none','scale-down']} onApply={onApply} draft={draft} overrides={overrides}/>
              <StyleNumericSlider editId={`${editId}.borderRadius`} label="Border radius (px)" min={0} max={80} step={1} default_={0} onApply={onApply} draft={draft} overrides={overrides}/>
              <StyleNumericSlider editId={`${editId}.opacity`}      label="Opacity"            min={0} max={1} step={0.05} default_={1} onApply={onApply} draft={draft} overrides={overrides}/>
            </>
          )}
          {editType === 'section' && (
            <div className="space-y-3">
              {/* Detect a common pattern: sections that contain an <img> child
                  with an editable id.  Product-card visual sections
                  (products.card.<id>.visual) have that shape — expose the
                  same replace/upload/reset controls right here so the admin
                  never has to hunt for the child <img>. */}
              {editId.endsWith('.visual') && (() => {
                const childId = editId.replace(/\.visual$/, '.image')
                const src = draft[`${childId}.src`]?.value || overrides[`${childId}.src`]?.value || selected.currentValue?.src || ''
                const alt = draft[`${childId}.alt`]?.value || overrides[`${childId}.alt`]?.value || ''
                return (
                  <>
                    <div className="rounded-lg border border-[#A52443]/30 bg-[#A52443]/5 p-2 text-[11px]">
                      <div className="uppercase tracking-widest text-[10px] text-[#A52443] mb-1">Card image</div>
                      <div className="text-white/60">Replace the picture shown inside this card. Uploads are optimised on the server (max 100 MB source).</div>
                    </div>
                    <TextField label="Image URL" value={src} onChange={(v)=>onApply(childId, 'image', { src: v })} mono/>
                    <TextField label="Alt text"  value={alt} onChange={(v)=>onApply(childId, 'image', { alt: v })}/>
                    <UploadImageButton label="Upload new image" onUpload={(url) => onApply(childId, 'image', { src: url })} uploadImage={uploadImage}/>
                    <StyleNumericSlider editId={`${childId}.opacity`} label="Opacity" min={0} max={1} step={0.05} default_={1} onApply={onApply} draft={draft} overrides={overrides}/>
                    <StyleNumericSlider editId={`${childId}.borderRadius`} label="Border radius (px)" min={0} max={80} step={1} default_={0} onApply={onApply} draft={draft} overrides={overrides}/>
                    <SelectField label="Object fit" editId={`${childId}.objectFit`} default_="cover" options={['cover','contain','fill','none','scale-down']} onApply={onApply} draft={draft} overrides={overrides}/>
                    {src && (
                      <div className="rounded border border-white/10 overflow-hidden bg-black/40">
                        <img src={src} alt="" className="w-full h-32 object-contain"/>
                      </div>
                    )}
                  </>
                )
              })()}
              {!editId.endsWith('.visual') && (
                <div className="rounded-lg border border-white/10 p-2 bg-white/[0.02] text-[11px] text-white/70">
                  <div className="font-semibold uppercase tracking-widest text-[10px] mb-1 text-white/50">Section wrapper</div>
                  <div>Click the individual text, image, or button inside this section on the canvas — those elements each have their own dedicated controls (typography, colour, upload, animation).</div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Reset + status footer */}
      <div className="flex items-center gap-2 pt-2 border-t border-white/5">
        <button onClick={()=>resetField(editId, editType)} className="nz-ghost-btn px-2 py-1 rounded text-[10px]">Reset element</button>
        <span className="text-[10px] text-white/40 flex-1">
          {draft[editId] || draft[`${editId}.text`] || draft[`${editId}.href`] || draft[`${editId}.src`] ? '● unsaved change' : (overrides[editId] || overrides[`${editId}.text`] || overrides[`${editId}.href`] || overrides[`${editId}.src`] ? '● draft override saved' : '● showing built-in default (click to change)')}
        </span>
      </div>
    </div>
  )
}

function TextField({ label, value, onChange, multiline, mono, validate }) {
  const [local, setLocal] = useState(value || '')
  const [err, setErr] = useState(null)
  useEffect(() => { setLocal(value || '') }, [value])
  const commit = () => {
    if (validate) {
      const e = validate(local)
      setErr(e)
      if (e) return
    }
    onChange(local)
  }
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">{label}</div>
      {multiline ? (
        <textarea value={local} onChange={e=>setLocal(e.target.value)} onBlur={commit}
          className={`w-full bg-white/5 border border-white/10 rounded-md px-2.5 py-1.5 text-xs outline-none focus:border-[#A52443] ${mono?'font-mono':''} ${err?'border-red-500':''}`} rows={4}/>
      ) : (
        <input value={local} onChange={e=>setLocal(e.target.value)} onBlur={commit}
          className={`w-full bg-white/5 border border-white/10 rounded-md px-2.5 py-1.5 text-xs outline-none focus:border-[#A52443] ${mono?'font-mono':''} ${err?'border-red-500':''}`}/>
      )}
      {err && <div className="text-[10px] text-red-400 mt-0.5">{err}</div>}
    </div>
  )
}

function currentNum(editId, draft, overrides, def) {
  const d = draft[editId]?.value; if (d != null) return Number(d)
  const o = overrides[editId]?.value; if (o != null) return Number(o)
  return def
}
function currentBool(editId, draft, overrides, def) {
  const d = draft[editId]?.value; if (d != null) return !!d
  const o = overrides[editId]?.value; if (o != null) return !!o
  return def
}
function currentStr(editId, draft, overrides, def) {
  const d = draft[editId]?.value; if (d != null) return String(d)
  const o = overrides[editId]?.value; if (o != null) return String(o)
  return def
}

function StyleNumericSlider({ editId, label, min = 0, max = 100, step = 1, default_ = 0, isText, onApply, draft, overrides }) {
  const val = isText ? currentStr(editId, draft, overrides, default_) : currentNum(editId, draft, overrides, default_)
  const [local, setLocal] = useState(val)
  useEffect(() => { setLocal(val) }, [val])
  const commit = (v) => {
    if (isText) onApply(editId, 'text', { text: v })
    else onApply(editId, 'number', { value: Number(v) })
  }
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-[10px] uppercase tracking-widest text-white/50">{label}</span>
        <span className="text-[10px] font-mono text-white/80">{isText ? '' : String(local)}</span>
      </div>
      {isText ? (
        <input value={local} onChange={e=>setLocal(e.target.value)} onBlur={()=>commit(local)}
          className="w-full bg-white/5 border border-white/10 rounded-md px-2.5 py-1.5 text-xs outline-none focus:border-[#A52443] font-mono"/>
      ) : (
        <div className="flex items-center gap-2">
          <input type="range" min={min} max={max} step={step} value={local} onChange={e=>{setLocal(e.target.value); commit(e.target.value)}}
            className="flex-1 accent-[#A52443]"/>
          <input type="number" value={local} min={min} max={max} step={step} onChange={e=>setLocal(e.target.value)} onBlur={()=>commit(local)}
            className="w-16 bg-white/5 border border-white/10 rounded-md px-1.5 py-0.5 text-[10px] font-mono outline-none focus:border-[#A52443]"/>
        </div>
      )}
    </div>
  )
}
function ToggleField({ editId, label, default_ = false, onApply, draft, overrides }) {
  const val = currentBool(editId, draft, overrides, default_)
  return (
    <label className="inline-flex items-center gap-2 cursor-pointer text-xs">
      <input type="checkbox" checked={val} onChange={e=>onApply(editId, 'boolean', { value: e.target.checked })} className="accent-[#A52443]"/>
      <span>{label}</span>
    </label>
  )
}
function ColorField({ editId, label, default_ = '#ffffff', onApply, draft, overrides }) {
  const val = currentStr(editId, draft, overrides, default_)
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">{label}</div>
      <div className="flex items-center gap-2">
        <input type="color" value={val} onChange={e=>onApply(editId, 'text', { text: e.target.value })} className="w-10 h-8 bg-transparent border border-white/10 rounded"/>
        <input value={val} onChange={e=>onApply(editId, 'text', { text: e.target.value })} className="flex-1 bg-white/5 border border-white/10 rounded-md px-2 py-1 text-xs font-mono outline-none focus:border-[#A52443]"/>
      </div>
    </div>
  )
}
function SelectField({ editId, label, default_ = '', options = [], onApply, draft, overrides }) {
  const val = currentStr(editId, draft, overrides, default_)
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">{label}</div>
      <select value={val} onChange={e=>onApply(editId, 'text', { text: e.target.value })}
        className="w-full bg-white/5 border border-white/10 rounded-md px-2 py-1 text-xs outline-none focus:border-[#A52443]">
        {options.map(o => <option key={o} value={o} className="bg-neutral-900">{o}</option>)}
      </select>
    </div>
  )
}

function UploadImageButton({ label = 'Upload image', onUpload, uploadImage }) {
  const [busy, setBusy] = useState(false)
  const onFile = async (file) => {
    if (!file) return
    setBusy(true)
    try {
      const url = await uploadImage(file)
      if (url) onUpload(url)
    } catch (e) {
      alert('Upload failed: ' + (e?.message || e))
    } finally { setBusy(false) }
  }
  return (
    <label className={`inline-flex items-center gap-2 nz-ghost-btn px-2 py-1 rounded text-[10px] cursor-pointer ${busy?'opacity-50 pointer-events-none':''}`}>
      {busy ? <Loader2 className="w-3 h-3 animate-spin"/> : <Upload className="w-3 h-3"/>}
      {busy ? 'Uploading…' : label}
      <input type="file" accept="image/*" hidden onChange={e=>onFile(e.target.files?.[0])}/>
    </label>
  )
}
