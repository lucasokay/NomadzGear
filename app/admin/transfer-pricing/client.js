'use client'
import { useEffect, useState } from 'react'
import { Loader2, Save, RotateCcw, Plus, Trash2, Check, AlertCircle, Layers, Ruler } from 'lucide-react'

// Item 12 · Admin UI for the DTF Transfer + Gang Sheet pricing manager.
// Reads/writes /api/admin/transfer-pricing (single doc, id='main').
export default function TransferPricingClient() {
  const [transfers, setTransfers] = useState([])
  const [gangSheets, setGangSheets] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const load = async () => {
    setLoading(true)
    try {
      const r = await fetch('/api/admin/transfer-pricing', { cache: 'no-store' })
      const j = await r.json()
      setTransfers((j.transfers || []).map(t => ({ ...t, _tierList: Object.entries(t.tiers || {}).map(([qty, price]) => ({ qty: Number(qty), price: Number(price) })).sort((a,b)=>a.qty-b.qty) })))
      setGangSheets(j.gangSheets || [])
    } catch (e) { setFeedback({ type: 'error', text: e.message || 'Failed to load' }) }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const save = async () => {
    setSaving(true); setFeedback(null)
    try {
      // Reconstruct tiers object from the tierList before saving.
      const payload = {
        transfers: transfers.map(t => ({
          id: t.id, label: t.label, dims: t.dims,
          tiers: (t._tierList || []).reduce((o, row) => {
            if (row.qty > 0 && row.price >= 0) o[row.qty] = Number(row.price)
            return o
          }, {}),
        })),
        gangSheets: gangSheets.map(s => ({ id: s.id, label: s.label, dims: s.dims, price: Number(s.price) || 0 })),
      }
      const r = await fetch('/api/admin/transfer-pricing', { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Save failed')
      setFeedback({ type: 'ok', text: 'Pricing saved. All checkouts will use the new values immediately.' })
      await load()
    } catch (e) { setFeedback({ type: 'error', text: e.message }) }
    setSaving(false); setTimeout(()=>setFeedback(null), 4000)
  }

  const resetDefaults = async () => {
    if (!confirm('Reset all transfer + gang sheet pricing to the built-in defaults? This deletes any custom tiers.')) return
    setSaving(true)
    try {
      const r = await fetch('/api/admin/transfer-pricing/reset', { method: 'POST' })
      if (!r.ok) throw new Error('Reset failed')
      setFeedback({ type: 'ok', text: 'Reset to defaults.' })
      await load()
    } catch (e) { setFeedback({ type: 'error', text: e.message }) }
    setSaving(false); setTimeout(()=>setFeedback(null), 4000)
  }

  const updateTransfer = (idx, patch) => setTransfers(prev => prev.map((t, i) => i === idx ? { ...t, ...patch } : t))
  const updateTier = (tIdx, rowIdx, patch) => setTransfers(prev => prev.map((t, i) => i === tIdx ? { ...t, _tierList: t._tierList.map((r, j) => j === rowIdx ? { ...r, ...patch } : r) } : t))
  const addTier = (tIdx) => setTransfers(prev => prev.map((t, i) => i === tIdx ? { ...t, _tierList: [...(t._tierList||[]), { qty: 1, price: 0 }] } : t))
  const removeTier = (tIdx, rowIdx) => setTransfers(prev => prev.map((t, i) => i === tIdx ? { ...t, _tierList: t._tierList.filter((_, j) => j !== rowIdx) } : t))
  const addTransfer = () => setTransfers(prev => [...prev, { id: `custom-${Date.now()}`, label: 'New Size', dims: [0, 0], _tierList: [{ qty: 1, price: 0 }] }])
  const removeTransfer = (idx) => { if (confirm('Delete this transfer size? This affects the /transfers page and all future checkouts.')) setTransfers(prev => prev.filter((_, i) => i !== idx)) }

  const updateSheet = (idx, patch) => setGangSheets(prev => prev.map((s, i) => i === idx ? { ...s, ...patch } : s))
  const addSheet = () => setGangSheets(prev => [...prev, { id: `13x${Date.now()}`, label: 'New Sheet', dims: [13, 0], price: 0 }])
  const removeSheet = (idx) => { if (confirm('Delete this gang sheet?')) setGangSheets(prev => prev.filter((_, i) => i !== idx)) }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Pricing</div>
          <h1 className="mt-1 text-3xl font-semibold">Transfer &amp; Gang Sheet Pricing</h1>
          <p className="text-sm text-white/60 mt-1 max-w-2xl">Edit tiered per-piece rates for individual DTF transfers and flat prices for gang sheets. Every checkout (Custom Design, Transfers, Quotes) reads live from here.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={resetDefaults} disabled={saving} className="nz-ghost-btn rounded-full px-4 py-2 text-xs inline-flex items-center gap-1.5"><RotateCcw className="w-3.5 h-3.5"/>Reset defaults</button>
          <button onClick={save} disabled={saving || loading} className="nz-orange-btn rounded-full px-5 py-2.5 text-sm inline-flex items-center gap-1.5">
            {saving ? <><Loader2 className="w-4 h-4 animate-spin"/>Saving…</> : <><Save className="w-4 h-4"/>Save changes</>}
          </button>
        </div>
      </div>

      {feedback && (
        <div className={`rounded-lg border px-4 py-2.5 text-sm inline-flex items-center gap-2 ${feedback.type==='ok'?'bg-emerald-500/10 border-emerald-500/30 text-emerald-300':'bg-red-500/10 border-red-500/30 text-red-300'}`}>
          {feedback.type==='ok' ? <Check className="w-4 h-4"/> : <AlertCircle className="w-4 h-4"/>}
          {feedback.text}
        </div>
      )}

      {loading ? (
        <div className="nz-card p-14 text-center text-white/50 text-sm inline-flex items-center gap-2 w-full justify-center"><Loader2 className="w-4 h-4 animate-spin"/>Loading…</div>
      ) : (
      <>
        {/* Individual transfer sizes */}
        <div className="nz-card overflow-hidden">
          <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between">
            <div className="inline-flex items-center gap-2"><Ruler className="w-4 h-4 text-[#A52443]"/><div className="text-xs uppercase tracking-widest text-white/60">Individual transfer sizes</div></div>
            <button onClick={addTransfer} className="nz-ghost-btn rounded-full px-3 py-1.5 text-[11px] inline-flex items-center gap-1"><Plus className="w-3 h-3"/>Add size</button>
          </div>
          <div className="divide-y divide-white/5">
            {transfers.map((t, i) => (
              <div key={t.id + i} className="px-5 py-4 grid gap-3">
                <div className="grid md:grid-cols-[220px_1fr_180px_60px] gap-3 items-end">
                  <label className="block">
                    <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">ID</div>
                    <input value={t.id} onChange={e=>updateTransfer(i, { id: e.target.value })} className="w-full bg-black/50 border border-white/15 rounded-lg px-3 py-2 text-xs font-mono outline-none focus:border-[#A52443]"/>
                  </label>
                  <label className="block">
                    <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Label</div>
                    <input value={t.label} onChange={e=>updateTransfer(i, { label: e.target.value })} className="w-full bg-black/50 border border-white/15 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
                  </label>
                  <label className="block">
                    <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Dims (W × H, inches)</div>
                    <div className="flex items-center gap-1">
                      <input type="number" step="0.1" value={t.dims?.[0] ?? 0} onChange={e=>updateTransfer(i, { dims: [Number(e.target.value)||0, t.dims?.[1] ?? 0] })} className="w-full bg-black/50 border border-white/15 rounded-lg px-2 py-2 text-sm outline-none focus:border-[#A52443]"/>
                      <span className="text-white/40">×</span>
                      <input type="number" step="0.1" value={t.dims?.[1] ?? 0} onChange={e=>updateTransfer(i, { dims: [t.dims?.[0] ?? 0, Number(e.target.value)||0] })} className="w-full bg-black/50 border border-white/15 rounded-lg px-2 py-2 text-sm outline-none focus:border-[#A52443]"/>
                    </div>
                  </label>
                  <button onClick={()=>removeTransfer(i)} className="h-9 rounded-lg text-red-400 hover:bg-red-500/10 inline-flex items-center justify-center" aria-label="Delete size"><Trash2 className="w-4 h-4"/></button>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-[10px] uppercase tracking-widest text-white/50">Quantity tiers</div>
                    <button onClick={()=>addTier(i)} className="text-[11px] text-[#A52443] hover:underline inline-flex items-center gap-1"><Plus className="w-3 h-3"/>Add tier</button>
                  </div>
                  <div className="grid gap-1.5">
                    {(t._tierList || []).length === 0 ? <div className="text-[11px] text-white/40 italic">No tiers yet — add one above.</div> : t._tierList.map((row, rIdx) => (
                      <div key={rIdx} className="grid grid-cols-[80px_1fr_1fr_40px] items-center gap-2">
                        <div className="text-[10px] uppercase tracking-widest text-white/40">Qty</div>
                        <input type="number" min={1} value={row.qty} onChange={e=>updateTier(i, rIdx, { qty: Number(e.target.value)||0 })} className="bg-black/50 border border-white/15 rounded px-2 py-1.5 text-xs outline-none focus:border-[#A52443]"/>
                        <div className="inline-flex items-center gap-1">
                          <span className="text-white/40 text-xs">$</span>
                          <input type="number" step="0.01" min={0} value={row.price} onChange={e=>updateTier(i, rIdx, { price: Number(e.target.value)||0 })} className="w-full bg-black/50 border border-white/15 rounded px-2 py-1.5 text-xs outline-none focus:border-[#A52443]"/>
                          <span className="text-white/40 text-[10px] whitespace-nowrap ml-1">total</span>
                        </div>
                        <button onClick={()=>removeTier(i, rIdx)} className="text-white/40 hover:text-red-400" aria-label="Remove tier"><Trash2 className="w-3.5 h-3.5"/></button>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 text-[10px] text-white/40">Between tiers the checkout linearly interpolates per-unit price. Above the largest tier it uses that tier&apos;s per-unit rate.</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Gang sheets */}
        <div className="nz-card overflow-hidden">
          <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between">
            <div className="inline-flex items-center gap-2"><Layers className="w-4 h-4 text-[#A52443]"/><div className="text-xs uppercase tracking-widest text-white/60">Gang sheets (13&quot; wide, flat price)</div></div>
            <button onClick={addSheet} className="nz-ghost-btn rounded-full px-3 py-1.5 text-[11px] inline-flex items-center gap-1"><Plus className="w-3 h-3"/>Add sheet</button>
          </div>
          <div className="divide-y divide-white/5">
            {gangSheets.map((s, i) => (
              <div key={s.id + i} className="px-5 py-3 grid md:grid-cols-[200px_1fr_170px_140px_60px] gap-3 items-center">
                <input value={s.id} onChange={e=>updateSheet(i, { id: e.target.value })} placeholder="ID" className="bg-black/50 border border-white/15 rounded-lg px-3 py-2 text-xs font-mono outline-none focus:border-[#A52443]"/>
                <input value={s.label} onChange={e=>updateSheet(i, { label: e.target.value })} placeholder="Label (shown to customer)" className="bg-black/50 border border-white/15 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
                <div className="flex items-center gap-1">
                  <input type="number" step="0.1" value={s.dims?.[0] ?? 13} onChange={e=>updateSheet(i, { dims: [Number(e.target.value)||0, s.dims?.[1] ?? 0] })} className="w-full bg-black/50 border border-white/15 rounded-lg px-2 py-2 text-sm outline-none focus:border-[#A52443]"/>
                  <span className="text-white/40">×</span>
                  <input type="number" step="0.1" value={s.dims?.[1] ?? 0} onChange={e=>updateSheet(i, { dims: [s.dims?.[0] ?? 13, Number(e.target.value)||0] })} className="w-full bg-black/50 border border-white/15 rounded-lg px-2 py-2 text-sm outline-none focus:border-[#A52443]"/>
                </div>
                <div className="inline-flex items-center gap-1">
                  <span className="text-white/40 text-xs">$</span>
                  <input type="number" step="0.01" min={0} value={s.price ?? 0} onChange={e=>updateSheet(i, { price: Number(e.target.value)||0 })} className="w-full bg-black/50 border border-white/15 rounded-lg px-2 py-2 text-sm outline-none focus:border-[#A52443]"/>
                  <span className="text-white/40 text-[10px]">flat</span>
                </div>
                <button onClick={()=>removeSheet(i)} className="h-9 rounded-lg text-red-400 hover:bg-red-500/10 inline-flex items-center justify-center" aria-label="Delete sheet"><Trash2 className="w-4 h-4"/></button>
              </div>
            ))}
          </div>
        </div>
      </>
      )}
    </div>
  )
}
