'use client'
// Phase 6 · Theme Editor
// Six tabs (Colors, Typography, Spacing, Radius, Shadows, Buttons) with a
// live preview panel that renders H1..H6, paragraph, button variants and a
// sample card using ONLY the CSS variables that the SSR side will emit for
// the same theme.  Save + Publish are explicit — auto-save is intentionally
// skipped to keep credit usage low and give admins deterministic control.

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Loader2, Save, CheckCircle2, Palette, Type, Ruler, Square, Sparkles, MousePointerClick, RotateCcw } from 'lucide-react'

// Mirror of the server-side default tokens so the editor works even if the
// document is missing fields.
const DEFAULT_TOKENS = {
  colors: {
    primary:'#0a0a0a', primaryFg:'#ffffff',
    secondary:'#A52443', secondaryFg:'#ffffff',
    accent:'#7A1028', accentFg:'#ffffff',
    background:'#ffffff', foreground:'#0a0a0a',
    muted:'#f5f5f5', mutedForeground:'#666666',
    border:'#e5e5e5', cardBg:'#ffffff', cardFg:'#0a0a0a',
    success:'#10b981', warning:'#f59e0b', danger:'#ef4444',
  },
  typography: {
    headingFont:'Inter, system-ui, sans-serif', bodyFont:'Inter, system-ui, sans-serif',
    monoFont:'ui-monospace, SFMono-Regular, Menlo, monospace', baseSize:'16px',
    h1:{size:'48px',lineHeight:'1.15',weight:'700',letterSpacing:'-0.02em'},
    h2:{size:'36px',lineHeight:'1.2', weight:'700',letterSpacing:'-0.01em'},
    h3:{size:'28px',lineHeight:'1.25',weight:'600',letterSpacing:'-0.005em'},
    h4:{size:'22px',lineHeight:'1.3', weight:'600',letterSpacing:'0'},
    h5:{size:'18px',lineHeight:'1.35',weight:'600',letterSpacing:'0'},
    h6:{size:'15px',lineHeight:'1.4', weight:'600',letterSpacing:'0.02em'},
    p: {size:'16px',lineHeight:'1.6', weight:'400',letterSpacing:'0'},
  },
  spacing: { xs:'4px', sm:'8px', md:'16px', lg:'24px', xl:'40px', '2xl':'64px', '3xl':'96px' },
  radius:  { none:'0px', sm:'4px', md:'8px', lg:'16px', xl:'24px', full:'9999px' },
  shadow:  { sm:'0 1px 2px rgba(0,0,0,0.06)', md:'0 4px 12px rgba(0,0,0,0.10)', lg:'0 10px 30px rgba(0,0,0,0.15)', xl:'0 20px 50px rgba(0,0,0,0.20)' },
  button: {
    primary:   { bg:'var(--nz-color-primary)',   color:'var(--nz-color-primary-fg)',   border:'transparent', hoverBg:'var(--nz-color-accent)',   hoverColor:'var(--nz-color-accent-fg)',   radius:'var(--nz-radius-full)', paddingX:'24px', paddingY:'12px', weight:'600' },
    secondary: { bg:'var(--nz-color-secondary)', color:'var(--nz-color-secondary-fg)', border:'transparent', hoverBg:'var(--nz-color-accent)',   hoverColor:'var(--nz-color-accent-fg)',   radius:'var(--nz-radius-full)', paddingX:'24px', paddingY:'12px', weight:'600' },
    ghost:     { bg:'transparent',               color:'var(--nz-color-foreground)',   border:'var(--nz-color-foreground)', hoverBg:'var(--nz-color-foreground)', hoverColor:'var(--nz-color-background)', radius:'var(--nz-radius-full)', paddingX:'24px', paddingY:'12px', weight:'600' },
    outline:   { bg:'transparent',               color:'var(--nz-color-primary)',      border:'var(--nz-color-border)',     hoverBg:'var(--nz-color-muted)',      hoverColor:'var(--nz-color-foreground)',   radius:'var(--nz-radius-md)',   paddingX:'20px', paddingY:'10px', weight:'600' },
  },
  container: { maxWidth: '1200px' },
  breakpoints: { tablet: 1023, mobile: 767 },
}

function camelToKebab(s){return String(s).replace(/([a-z0-9])([A-Z])/g,'$1-$2').toLowerCase()}

// Recreate the same CSS variables the SSR emits, so the live preview matches
// the published render 1:1.
function buildCssVars(tokens) {
  const lines = []
  const push = (k, v) => { if (v !== '' && v != null) lines.push(`${k}:${v}`) }
  for (const [k, v] of Object.entries(tokens.colors || {})) push(`--nz-color-${camelToKebab(k)}`, v)
  push('--nz-font-heading', tokens.typography.headingFont)
  push('--nz-font-body',    tokens.typography.bodyFont)
  push('--nz-font-mono',    tokens.typography.monoFont)
  push('--nz-font-base',    tokens.typography.baseSize)
  for (const level of ['h1','h2','h3','h4','h5','h6','p']) {
    const p = tokens.typography[level] || {}
    push(`--nz-${level}-size`, p.size); push(`--nz-${level}-line`, p.lineHeight)
    push(`--nz-${level}-weight`, p.weight); push(`--nz-${level}-tracking`, p.letterSpacing)
  }
  for (const [k, v] of Object.entries(tokens.spacing || {})) push(`--nz-space-${k}`, v)
  for (const [k, v] of Object.entries(tokens.radius || {}))  push(`--nz-radius-${k}`, v)
  for (const [k, v] of Object.entries(tokens.shadow || {}))  push(`--nz-shadow-${k}`, v)
  for (const [variant, spec] of Object.entries(tokens.button || {})) {
    for (const [k, v] of Object.entries(spec)) push(`--nz-btn-${variant}-${camelToKebab(k)}`, v)
  }
  push('--nz-container', tokens.container?.maxWidth || '1200px')
  return lines.join(';')
}

const TABS = [
  { key: 'colors',     label: 'Colors',     icon: Palette },
  { key: 'typography', label: 'Typography', icon: Type },
  { key: 'spacing',    label: 'Spacing',    icon: Ruler },
  { key: 'radius',     label: 'Radius',     icon: Square },
  { key: 'shadows',    label: 'Shadows',    icon: Sparkles },
  { key: 'buttons',    label: 'Buttons',    icon: MousePointerClick },
]

// Small color+text input hybrid so admins can either use the OS color picker
// or paste a hex/rgb/hsl string.
function ColorField({ label, value, onChange }) {
  const isHex = /^#[0-9a-f]{3,8}$/i.test(value || '')
  return (
    <label className="flex items-center gap-2 justify-between text-xs">
      <span className="text-white/70 flex-1 truncate">{label}</span>
      <input type="color" value={isHex ? value : '#000000'} onChange={e=>onChange(e.target.value)} className="w-8 h-8 rounded border border-white/10 bg-transparent cursor-pointer p-0"/>
      <input type="text" value={value || ''} onChange={e=>onChange(e.target.value)} className="w-28 bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] font-mono"/>
    </label>
  )
}
function TextField({ label, value, onChange, placeholder, mono, width='w-28' }) {
  return (
    <label className="flex items-center gap-2 justify-between text-xs">
      <span className="text-white/70 flex-1 truncate">{label}</span>
      <input type="text" value={value ?? ''} onChange={e=>onChange(e.target.value)} placeholder={placeholder} className={`${width} bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] ${mono?'font-mono':''}`}/>
    </label>
  )
}

export default function ThemeEditorClient({ initialTheme }) {
  // Deep-merge stored tokens with defaults so partial payloads still render.
  const merge = (t) => ({
    colors:     { ...DEFAULT_TOKENS.colors,     ...(t?.tokens?.colors || {}) },
    typography: { ...DEFAULT_TOKENS.typography, ...(t?.tokens?.typography || {}),
      ...Object.fromEntries(['h1','h2','h3','h4','h5','h6','p'].map(k => [k, { ...DEFAULT_TOKENS.typography[k], ...(t?.tokens?.typography?.[k] || {}) }])) },
    spacing:    { ...DEFAULT_TOKENS.spacing,    ...(t?.tokens?.spacing || {}) },
    radius:     { ...DEFAULT_TOKENS.radius,     ...(t?.tokens?.radius || {}) },
    shadow:     { ...DEFAULT_TOKENS.shadow,     ...(t?.tokens?.shadow || {}) },
    button:     { ...DEFAULT_TOKENS.button,
      ...Object.fromEntries(['primary','secondary','ghost','outline'].map(k => [k, { ...DEFAULT_TOKENS.button[k], ...(t?.tokens?.button?.[k] || {}) }])) },
    container:  { ...DEFAULT_TOKENS.container,  ...(t?.tokens?.container || {}) },
    breakpoints:{ ...DEFAULT_TOKENS.breakpoints,...(t?.tokens?.breakpoints || {}) },
  })

  const [theme, setTheme] = useState(initialTheme)
  const [name, setName] = useState(initialTheme.name)
  const [tokens, setTokens] = useState(merge(initialTheme))
  const [tab, setTab] = useState('colors')
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [msg, setMsg] = useState('')
  const dirty = useRef(false)

  useEffect(() => { dirty.current = true }, [tokens, name])

  const cssVars = useMemo(() => buildCssVars(tokens), [tokens])
  const previewId = 'nz-theme-preview'

  const setColor = (k, v) => setTokens(t => ({ ...t, colors: { ...t.colors, [k]: v } }))
  const setType  = (k, v) => setTokens(t => ({ ...t, typography: { ...t.typography, [k]: v } }))
  const setTypeLevel = (level, k, v) => setTokens(t => ({ ...t, typography: { ...t.typography, [level]: { ...t.typography[level], [k]: v } } }))
  const setSpacing = (k, v) => setTokens(t => ({ ...t, spacing: { ...t.spacing, [k]: v } }))
  const setRadius  = (k, v) => setTokens(t => ({ ...t, radius:  { ...t.radius,  [k]: v } }))
  const setShadow  = (k, v) => setTokens(t => ({ ...t, shadow:  { ...t.shadow,  [k]: v } }))
  const setButton  = (variant, k, v) => setTokens(t => ({ ...t, button: { ...t.button, [variant]: { ...t.button[variant], [k]: v } } }))

  const save = async () => {
    setSaving(true); setMsg('')
    try {
      const r = await fetch(`/api/admin/builder/themes/${theme.id}`, {
        method: 'PATCH', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ name, tokens }),
      })
      const j = await r.json()
      if (j.theme) {
        setTheme(j.theme); setTokens(merge(j.theme)); dirty.current = false; setMsg('Saved')
        setTimeout(()=>setMsg(''), 1600)
      } else setMsg(j.error || 'Save failed')
    } catch (e) { setMsg('Save failed') }
    finally { setSaving(false) }
  }

  const publish = async () => {
    if (dirty.current && !confirm('You have unsaved changes. Save first?')) return
    if (dirty.current) await save()
    if (!confirm('Publish this theme? Every published /site/<slug> page will instantly use these tokens.')) return
    setPublishing(true); setMsg('')
    try {
      const r = await fetch(`/api/admin/builder/themes/${theme.id}/publish`, { method: 'POST' })
      const j = await r.json()
      if (j.theme) { setTheme(j.theme); setMsg('Published ✓'); setTimeout(()=>setMsg(''), 2000) }
      else setMsg(j.error || 'Publish failed')
    } catch (e) { setMsg('Publish failed') }
    finally { setPublishing(false) }
  }

  const resetToDefaults = () => {
    if (!confirm('Reset all tokens on THIS tab to defaults? Save afterwards to persist.')) return
    setTokens(t => ({ ...t, [tab === 'buttons' ? 'button' : tab === 'shadows' ? 'shadow' : tab === 'radius' ? 'radius' : tab === 'spacing' ? 'spacing' : tab === 'typography' ? 'typography' : 'colors']: DEFAULT_TOKENS[tab === 'buttons' ? 'button' : tab === 'shadows' ? 'shadow' : tab === 'radius' ? 'radius' : tab === 'spacing' ? 'spacing' : tab === 'typography' ? 'typography' : 'colors'] }))
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0">
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443] flex items-center gap-2">
            <Link href="/admin/site-builder/themes" className="inline-flex items-center gap-1 hover:text-white/80"><ArrowLeft className="w-3 h-3"/>Themes</Link>
          </div>
          <input value={name} onChange={e=>setName(e.target.value)} className="text-2xl font-semibold bg-transparent border-b border-transparent hover:border-white/20 focus:border-[#A52443] focus:outline-none px-1 -mx-1"/>
          <div className="text-xs text-white/50 mt-1 flex items-center gap-3">
            {theme.isActive ? <span className="text-emerald-300 inline-flex items-center gap-1"><CheckCircle2 className="w-3 h-3"/>Active — served on all published pages</span> : <span>Draft</span>}
            {msg && <span className="text-[#7A1028]">{msg}</span>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={save} disabled={saving} className="nz-orange-btn px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2">{saving ? <><Loader2 className="w-4 h-4 animate-spin"/>Saving…</> : <><Save className="w-4 h-4"/>Save</>}</button>
          <button onClick={publish} disabled={publishing} className="px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30">{publishing ? <Loader2 className="w-4 h-4 animate-spin"/> : <CheckCircle2 className="w-4 h-4"/>}{theme.isActive ? 'Republish' : 'Publish'}</button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[420px_1fr] gap-4">
        {/* Editor panel */}
        <div className="nz-card p-0 overflow-hidden">
          <div className="flex flex-wrap gap-1 p-2 border-b border-white/10">
            {TABS.map(t => (
              <button key={t.key} onClick={()=>setTab(t.key)} className={`px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 ${tab===t.key ? 'bg-[#A52443] text-white' : 'text-white/60 hover:bg-white/5'}`}>
                <t.icon className="w-3.5 h-3.5"/>{t.label}
              </button>
            ))}
          </div>
          <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto">
            {tab === 'colors' && (
              <>
                <SectionTitle title="Brand" hint="Primary is your main action color. Secondary and accent are supporting brand shades."/>
                {['primary','primaryFg','secondary','secondaryFg','accent','accentFg'].map(k => <ColorField key={k} label={k} value={tokens.colors[k]} onChange={v=>setColor(k,v)}/>)}
                <SectionTitle title="Surface" hint="Background is the page canvas; foreground is your default text color."/>
                {['background','foreground','muted','mutedForeground','border','cardBg','cardFg'].map(k => <ColorField key={k} label={k} value={tokens.colors[k]} onChange={v=>setColor(k,v)}/>)}
                <SectionTitle title="Status"/>
                {['success','warning','danger'].map(k => <ColorField key={k} label={k} value={tokens.colors[k]} onChange={v=>setColor(k,v)}/>)}
              </>
            )}
            {tab === 'typography' && (
              <>
                <SectionTitle title="Fonts" hint='Comma-separated CSS font stacks e.g. "Inter, system-ui, sans-serif".'/>
                <TextField width="w-52" label="Heading font" value={tokens.typography.headingFont} onChange={v=>setType('headingFont', v)} mono/>
                <TextField width="w-52" label="Body font"    value={tokens.typography.bodyFont}    onChange={v=>setType('bodyFont', v)} mono/>
                <TextField width="w-52" label="Mono font"    value={tokens.typography.monoFont}    onChange={v=>setType('monoFont', v)} mono/>
                <TextField label="Base size" value={tokens.typography.baseSize} onChange={v=>setType('baseSize', v)} placeholder="16px" mono/>
                <SectionTitle title="Heading & paragraph presets" hint="size / line-height / weight / letter-spacing"/>
                {['h1','h2','h3','h4','h5','h6','p'].map(level => (
                  <div key={level} className="border border-white/10 rounded-lg p-3 space-y-1.5">
                    <div className="text-[10px] uppercase tracking-widest text-white/60 font-semibold">{level}</div>
                    <div className="grid grid-cols-2 gap-2">
                      <TextField width="w-full" label="size" value={tokens.typography[level].size} onChange={v=>setTypeLevel(level,'size',v)} mono/>
                      <TextField width="w-full" label="line"  value={tokens.typography[level].lineHeight} onChange={v=>setTypeLevel(level,'lineHeight',v)} mono/>
                      <TextField width="w-full" label="wght"  value={tokens.typography[level].weight} onChange={v=>setTypeLevel(level,'weight',v)} mono/>
                      <TextField width="w-full" label="track" value={tokens.typography[level].letterSpacing} onChange={v=>setTypeLevel(level,'letterSpacing',v)} mono/>
                    </div>
                  </div>
                ))}
              </>
            )}
            {tab === 'spacing' && (
              <>
                <SectionTitle title="Spacing scale" hint="Semantic sizes referenced by blocks & buttons as `var(--nz-space-md)` etc."/>
                {Object.keys(tokens.spacing).map(k => <TextField key={k} label={k} value={tokens.spacing[k]} onChange={v=>setSpacing(k,v)} placeholder="16px" mono/>)}
              </>
            )}
            {tab === 'radius' && (
              <>
                <SectionTitle title="Border radius scale"/>
                {Object.keys(tokens.radius).map(k => <TextField key={k} label={k} value={tokens.radius[k]} onChange={v=>setRadius(k,v)} placeholder="8px" mono/>)}
              </>
            )}
            {tab === 'shadows' && (
              <>
                <SectionTitle title="Box shadows" hint="Only rgb / rgba / hsl / hsla color functions are permitted."/>
                {Object.keys(tokens.shadow).map(k => <TextField width="w-64" key={k} label={k} value={tokens.shadow[k]} onChange={v=>setShadow(k,v)} placeholder="0 4px 12px rgba(0,0,0,0.1)" mono/>)}
              </>
            )}
            {tab === 'buttons' && (
              <>
                <SectionTitle title="Button variants" hint="Tokens can reference other CSS variables e.g. var(--nz-color-primary)."/>
                {['primary','secondary','ghost','outline'].map(v => (
                  <div key={v} className="border border-white/10 rounded-lg p-3 space-y-1.5">
                    <div className="text-[10px] uppercase tracking-widest text-white/60 font-semibold">{v}</div>
                    {['bg','color','border','hoverBg','hoverColor'].map(k => <ColorField key={k} label={k} value={tokens.button[v][k]} onChange={val=>setButton(v,k,val)}/>)}
                    <div className="grid grid-cols-2 gap-2">
                      <TextField width="w-full" label="radius"  value={tokens.button[v].radius}   onChange={val=>setButton(v,'radius',val)} mono/>
                      <TextField width="w-full" label="paddingX" value={tokens.button[v].paddingX} onChange={val=>setButton(v,'paddingX',val)} mono/>
                      <TextField width="w-full" label="paddingY" value={tokens.button[v].paddingY} onChange={val=>setButton(v,'paddingY',val)} mono/>
                      <TextField width="w-full" label="weight"   value={tokens.button[v].weight}   onChange={val=>setButton(v,'weight',val)} mono/>
                    </div>
                  </div>
                ))}
              </>
            )}
            <div className="pt-3 border-t border-white/10">
              <button onClick={resetToDefaults} className="text-[11px] text-white/50 hover:text-white/80 inline-flex items-center gap-1"><RotateCcw className="w-3 h-3"/>Reset this tab to defaults</button>
            </div>
          </div>
        </div>

        {/* Live preview panel */}
        <div className="nz-card p-0 overflow-hidden">
          <div className="px-4 py-2 border-b border-white/10 text-[11px] tracking-[0.28em] uppercase text-white/50 flex items-center justify-between">
            <span>Live preview</span>
            <span className="text-white/30 normal-case tracking-normal text-xs">Matches SSR output 1:1</span>
          </div>
          <style dangerouslySetInnerHTML={{ __html: `
            #${previewId}{${cssVars};font-family:var(--nz-font-body);color:var(--nz-color-foreground);background:var(--nz-color-background)}
            #${previewId} h1,#${previewId} h2,#${previewId} h3,#${previewId} h4,#${previewId} h5,#${previewId} h6{font-family:var(--nz-font-heading);margin:0}
            #${previewId} h1{font-size:var(--nz-h1-size);line-height:var(--nz-h1-line);font-weight:var(--nz-h1-weight);letter-spacing:var(--nz-h1-tracking)}
            #${previewId} h2{font-size:var(--nz-h2-size);line-height:var(--nz-h2-line);font-weight:var(--nz-h2-weight);letter-spacing:var(--nz-h2-tracking)}
            #${previewId} h3{font-size:var(--nz-h3-size);line-height:var(--nz-h3-line);font-weight:var(--nz-h3-weight);letter-spacing:var(--nz-h3-tracking)}
            #${previewId} h4{font-size:var(--nz-h4-size);line-height:var(--nz-h4-line);font-weight:var(--nz-h4-weight);letter-spacing:var(--nz-h4-tracking)}
            #${previewId} h5{font-size:var(--nz-h5-size);line-height:var(--nz-h5-line);font-weight:var(--nz-h5-weight);letter-spacing:var(--nz-h5-tracking)}
            #${previewId} h6{font-size:var(--nz-h6-size);line-height:var(--nz-h6-line);font-weight:var(--nz-h6-weight);letter-spacing:var(--nz-h6-tracking)}
            #${previewId} p{font-size:var(--nz-p-size);line-height:var(--nz-p-line);font-weight:var(--nz-p-weight);letter-spacing:var(--nz-p-tracking);margin:0}
            #${previewId} .nz-btn{display:inline-block;cursor:pointer;text-decoration:none;transition:background 160ms ease,color 160ms ease,border-color 160ms ease;border:1px solid transparent}
            #${previewId} .nz-btn-primary{background:var(--nz-btn-primary-bg);color:var(--nz-btn-primary-color);border-color:var(--nz-btn-primary-border);border-radius:var(--nz-btn-primary-radius);padding:var(--nz-btn-primary-padding-y) var(--nz-btn-primary-padding-x);font-weight:var(--nz-btn-primary-weight)}
            #${previewId} .nz-btn-primary:hover{background:var(--nz-btn-primary-hover-bg);color:var(--nz-btn-primary-hover-color)}
            #${previewId} .nz-btn-secondary{background:var(--nz-btn-secondary-bg);color:var(--nz-btn-secondary-color);border-color:var(--nz-btn-secondary-border);border-radius:var(--nz-btn-secondary-radius);padding:var(--nz-btn-secondary-padding-y) var(--nz-btn-secondary-padding-x);font-weight:var(--nz-btn-secondary-weight)}
            #${previewId} .nz-btn-secondary:hover{background:var(--nz-btn-secondary-hover-bg);color:var(--nz-btn-secondary-hover-color)}
            #${previewId} .nz-btn-ghost{background:var(--nz-btn-ghost-bg);color:var(--nz-btn-ghost-color);border-color:var(--nz-btn-ghost-border);border-radius:var(--nz-btn-ghost-radius);padding:var(--nz-btn-ghost-padding-y) var(--nz-btn-ghost-padding-x);font-weight:var(--nz-btn-ghost-weight)}
            #${previewId} .nz-btn-ghost:hover{background:var(--nz-btn-ghost-hover-bg);color:var(--nz-btn-ghost-hover-color)}
            #${previewId} .nz-btn-outline{background:var(--nz-btn-outline-bg);color:var(--nz-btn-outline-color);border-color:var(--nz-btn-outline-border);border-radius:var(--nz-btn-outline-radius);padding:var(--nz-btn-outline-padding-y) var(--nz-btn-outline-padding-x);font-weight:var(--nz-btn-outline-weight)}
            #${previewId} .nz-btn-outline:hover{background:var(--nz-btn-outline-hover-bg);color:var(--nz-btn-outline-hover-color)}
          ` }}/>
          <div id={previewId} className="p-8 space-y-6" style={{ minHeight: '70vh' }}>
            <div>
              <h1>Adventure Without Limits</h1>
              <h2>The Nomadz Gear Design System</h2>
              <h3>Every token, exactly where you need it</h3>
              <h4>Consistency at scale</h4>
              <h5>Section headings</h5>
              <h6>SMALL LABEL</h6>
            </div>
            <p>Premium outdoor gear engineered for those who chase the horizon. Every hoodie, tee and tote is crafted with fabric that goes the distance — so your only limit is where you point your compass next.</p>
            <div style={{ display:'flex', gap: 'var(--nz-space-md)', flexWrap:'wrap', alignItems:'center' }}>
              <a className="nz-btn nz-btn-primary" href="#">Primary</a>
              <a className="nz-btn nz-btn-secondary" href="#">Secondary</a>
              <a className="nz-btn nz-btn-ghost" href="#">Ghost</a>
              <a className="nz-btn nz-btn-outline" href="#">Outline</a>
            </div>
            <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(200px, 1fr))', gap:'var(--nz-space-md)' }}>
              {['sm','md','lg','xl'].map(k => (
                <div key={k} style={{ background:'var(--nz-color-card-bg)', color:'var(--nz-color-card-fg)', borderRadius:'var(--nz-radius-lg)', boxShadow:`var(--nz-shadow-${k})`, padding:'var(--nz-space-lg)', border:'1px solid var(--nz-color-border)' }}>
                  <div style={{ fontSize:'11px', textTransform:'uppercase', letterSpacing:'0.2em', color:'var(--nz-color-muted-foreground)', marginBottom:'8px' }}>shadow-{k}</div>
                  <div style={{ fontWeight:600 }}>Sample card</div>
                </div>
              ))}
            </div>
            <div style={{ display:'flex', gap:'var(--nz-space-sm)', flexWrap:'wrap' }}>
              {Object.entries(tokens.radius).map(([k,v]) => (
                <div key={k} title={`radius-${k}: ${v}`} style={{ width:64, height:64, background:'var(--nz-color-secondary)', color:'var(--nz-color-secondary-fg)', borderRadius:v, display:'flex', alignItems:'center', justifyContent:'center', fontSize:11, fontWeight:600 }}>{k}</div>
              ))}
            </div>
            <div style={{ display:'flex', gap:'var(--nz-space-sm)', alignItems:'flex-end', flexWrap:'wrap' }}>
              {Object.entries(tokens.spacing).map(([k,v]) => (
                <div key={k} title={`space-${k}: ${v}`} style={{ background:'var(--nz-color-accent)', color:'var(--nz-color-accent-fg)', width:v, height:v, minWidth:24, minHeight:24, borderRadius:'var(--nz-radius-sm)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:9, fontWeight:600 }}>{k}</div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function SectionTitle({ title, hint }) {
  return (
    <div className="pt-1">
      <div className="text-[10px] uppercase tracking-widest text-white/60 font-semibold">{title}</div>
      {hint && <div className="text-[10px] text-white/40 mt-0.5">{hint}</div>}
    </div>
  )
}
