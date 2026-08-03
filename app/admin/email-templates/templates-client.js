'use client'
import { useEffect, useState } from 'react'
import { FileText, Save, Trash2, RefreshCw, Plus, Info, Check, X } from 'lucide-react'

export default function TemplatesClient() {
  const [templates, setTemplates] = useState([])
  const [selected, setSelected] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [vars, setVars] = useState([])

  const load = async () => {
    const r = await fetch('/api/admin/email/templates')
    if (r.ok) { const j = await r.json(); setTemplates(j.templates || []); setVars(j.allowedVariables || []); if (!selected && j.templates?.length) setSelected(j.templates[0]) }
  }
  useEffect(() => { load() }, [])

  const save = async () => {
    if (!selected) return
    setBusy(true); setMsg(null)
    try {
      let r
      if (selected.id && templates.find(t=>t.id===selected.id)) {
        r = await fetch(`/api/admin/email/templates/${selected.id}`, { method: 'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name: selected.name, subject: selected.subject, body: selected.body }) })
      } else {
        r = await fetch('/api/admin/email/templates', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(selected) })
        const j = await r.json(); if (r.ok) setSelected(j)
      }
      if (r.ok) { setMsg({ok:true,text:'Saved'}); await load() } else setMsg({ok:false,text:'Save failed'})
    } finally { setBusy(false); setTimeout(()=>setMsg(null),2500) }
  }
  const del = async () => {
    if (!selected?.id) return
    if (!confirm(`Delete template "${selected.name}"?`)) return
    const r = await fetch(`/api/admin/email/templates/${selected.id}`, { method: 'DELETE' })
    if (r.ok) { setSelected(null); await load() } else { const j = await r.json(); alert(j.error || 'Delete failed') }
  }
  const create = () => {
    setSelected({ id: null, name: 'New template', subject: '', body: '', system: false, key: `custom_${Date.now()}` })
  }

  const insertVar = (v) => {
    if (!selected) return
    setSelected({ ...selected, body: (selected.body || '') + v })
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Communications</div>
          <h1 className="text-2xl font-semibold">Email Templates</h1>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={create} className="nz-orange-btn px-4 py-2 rounded-lg text-xs inline-flex items-center gap-2"><Plus className="w-3.5 h-3.5"/>New Template</button>
          <button onClick={load} className="nz-ghost-btn px-3 py-2 rounded-lg text-xs inline-flex items-center gap-2"><RefreshCw className="w-3.5 h-3.5"/>Refresh</button>
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <div className="nz-card p-3 space-y-1 md:col-span-1 max-h-[70vh] overflow-y-auto">
          {templates.map(t => (
            <button key={t.id} onClick={()=>setSelected(t)} className={`w-full text-left px-3 py-2 rounded-lg transition ${selected?.id===t.id?'bg-[#7A1028]/20 border border-[#A52443]/40':'hover:bg-white/5 border border-transparent'}`}>
              <div className="flex items-center gap-2">
                <FileText className="w-3.5 h-3.5 text-white/40"/>
                <div className="text-sm font-medium">{t.name}</div>
                {t.system && <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/10 text-white/60">SYSTEM</span>}
              </div>
              <div className="text-[10px] text-white/40 mt-0.5 font-mono truncate">{t.key}</div>
            </button>
          ))}
        </div>

        <div className="md:col-span-2">
          {selected ? (
            <div className="nz-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="text-sm text-white/60 font-mono">{selected.key}</div>
                <div className="flex items-center gap-2">
                  {msg && (<span className={`text-xs inline-flex items-center gap-1 ${msg.ok?'text-emerald-300':'text-red-300'}`}>{msg.ok?<Check className="w-3 h-3"/>:<X className="w-3 h-3"/>}{msg.text}</span>)}
                  {selected.id && !selected.system && (
                    <button onClick={del} className="px-3 py-1.5 rounded-lg text-xs bg-red-500/10 border border-red-500/30 text-red-300 hover:bg-red-500/20 inline-flex items-center gap-1.5"><Trash2 className="w-3 h-3"/>Delete</button>
                  )}
                  <button onClick={save} disabled={busy} className="nz-orange-btn px-4 py-1.5 rounded-lg text-xs inline-flex items-center gap-2"><Save className="w-3.5 h-3.5"/>{busy?'Saving…':'Save'}</button>
                </div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-widest text-white/50 mb-1">Name</div>
                <input value={selected.name || ''} onChange={e=>setSelected({...selected, name:e.target.value})} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm"/>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-widest text-white/50 mb-1">Subject</div>
                <input value={selected.subject || ''} onChange={e=>setSelected({...selected, subject:e.target.value})} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm"/>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-widest text-white/50 mb-1">Body (HTML)</div>
                <textarea value={selected.body || ''} onChange={e=>setSelected({...selected, body:e.target.value})} rows={14} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm font-mono"/>
              </div>
              <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
                <div className="text-[11px] uppercase tracking-widest text-white/50 mb-2 inline-flex items-center gap-1.5"><Info className="w-3 h-3"/>Allowed variables — click to insert</div>
                <div className="flex flex-wrap gap-2">
                  {vars.map(v => (
                    <button key={v} onClick={()=>insertVar(v)} className="px-2 py-1 rounded bg-white/5 border border-white/10 hover:bg-white/10 text-[10px] font-mono">{v}</button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="nz-card p-10 text-center text-white/50 text-sm">Choose a template on the left, or click <b>New Template</b>.</div>
          )}
        </div>
      </div>
    </div>
  )
}
