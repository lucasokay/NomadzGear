'use client'
import { useEffect, useState } from 'react'
import { DollarSign, Loader2, Check, AlertCircle, Save, Info } from 'lucide-react'

export default function PricingClient() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState({}) // { [productId]: bool }
  const [feedback, setFeedback] = useState(null)
  const [dirty, setDirty] = useState({}) // track edits

  const load = async () => {
    setLoading(true)
    try {
      const r = await fetch('/api/admin/pricing', { cache: 'no-store' })
      if (r.ok) { const j = await r.json(); setRows(j.pricing || []); setDirty({}) }
    } catch {}
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const notify = (type, text) => { setFeedback({ type, text }); setTimeout(() => setFeedback(null), 5000) }

  const setField = (pid, key, val) => {
    setRows(rs => rs.map(r => r.productId === pid ? { ...r, [key]: val } : r))
    setDirty(d => ({ ...d, [pid]: true }))
  }

  const save = async (row) => {
    // Client-side validation to mirror the backend
    const bp = Number(row.basePrice)
    const inc = parseInt(row.includedDesigns)
    const add = Number(row.additionalDesignFee)
    if (!Number.isFinite(bp) || bp < 0) return notify('error', 'Base price must be 0 or greater.')
    if (!Number.isInteger(inc) || inc < 0) return notify('error', 'Included designs must be a whole number 0 or greater.')
    if (!Number.isFinite(add) || add < 0) return notify('error', 'Additional design fee must be 0 or greater.')

    setBusy(b => ({ ...b, [row.productId]: true }))
    try {
      const r = await fetch(`/api/admin/pricing/${row.productId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ basePrice: bp, includedDesigns: inc, additionalDesignFee: add, status: row.status, sizes: Array.isArray(row.sizes) ? row.sizes : undefined }),
      })
      const j = await r.json()
      if (!r.ok) { notify('error', j.error || 'Update failed'); setBusy(b => ({ ...b, [row.productId]: false })); return }
      notify('ok', j.message || 'Product pricing updated successfully.')
      // Rebind from the server response
      setRows(rs => rs.map(r2 => r2.productId === row.productId ? { ...r2, ...j.product } : r2))
      setDirty(d => { const nd = { ...d }; delete nd[row.productId]; return nd })
    } catch { notify('error', 'Network error') }
    setBusy(b => ({ ...b, [row.productId]: false }))
  }

  return (
    <div>
      <div className="mb-6 flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Product Pricing</div>
          <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">Manage every product’s pricing</h1>
          <p className="text-white/50 text-sm mt-1 max-w-2xl">Change the base price, number of included designs, and additional design fee. Changes are applied immediately to new carts, quotes, and checkouts — previously-placed orders keep their original pricing.</p>
        </div>
      </div>

      {feedback && (
        <div className={`mb-4 rounded-xl p-3 text-sm inline-flex items-center gap-2 ${feedback.type==='ok'?'text-teal-300 bg-teal-500/5 border border-teal-500/30':'text-red-300 bg-red-500/5 border border-red-500/30'}`}>
          {feedback.type === 'ok' ? <Check className="w-4 h-4"/> : <AlertCircle className="w-4 h-4"/>}
          {feedback.text}
        </div>
      )}

      <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3 mb-5 text-xs text-white/60 flex gap-2 items-start">
        <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#A52443]"/>
        <span>Formula: <span className="text-white/80">Final&nbsp;Price = Base Price + max(0, Total&nbsp;Designs − Included Designs) × Additional Design Fee</span>. Example: base $15, 1 included, $3/extra, 3 designs → <b>$15 + 2×$3 = $21</b>.</span>
      </div>

      {loading ? (
        <div className="nz-card p-10 text-center text-white/50"><Loader2 className="w-5 h-5 animate-spin inline mr-2"/>Loading pricing…</div>
      ) : (
        <div className="nz-card overflow-hidden">
          <div className="grid grid-cols-[1.4fr_1fr_1fr_1fr_0.8fr_120px] gap-3 px-4 py-2.5 text-[10px] uppercase tracking-widest text-white/50 border-b border-white/5 bg-white/[0.02] hidden md:grid">
            <div>Product</div>
            <div>Base Price</div>
            <div>Included Designs</div>
            <div>Additional Design Fee</div>
            <div>Status</div>
            <div className="text-right">Action</div>
          </div>
          <div className="divide-y divide-white/5">
            {rows.map(row => {
              const isDirty = !!dirty[row.productId]
              const isBusy = !!busy[row.productId]
              // Live preview: 3 designs
              const preview3 = Number(row.basePrice) + Math.max(0, 3 - Number(row.includedDesigns)) * Number(row.additionalDesignFee)
              return (
                <div key={row.productId} className="px-4 py-4">
                <div className="grid grid-cols-1 md:grid-cols-[1.4fr_1fr_1fr_1fr_0.8fr_120px] gap-3 items-center">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-white">{row.name}</div>
                    <div className="text-[10px] text-white/40 mt-0.5">
                      1 design: <span className="text-white/60">${Number(row.basePrice).toFixed(2)}</span> ·
                      2 designs: <span className="text-white/60">${(Number(row.basePrice) + Math.max(0, 2 - Number(row.includedDesigns)) * Number(row.additionalDesignFee)).toFixed(2)}</span> ·
                      3 designs: <span className="text-white/60">${preview3.toFixed(2)}</span>
                    </div>
                    {row.updatedAt && <div className="text-[9px] text-white/30 mt-0.5">Last updated {new Date(row.updatedAt).toLocaleString()}</div>}
                  </div>

                  {/* Base price */}
                  <div>
                    <div className="md:hidden text-[10px] uppercase tracking-widest text-white/40 mb-1">Base price</div>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40 text-sm">$</span>
                      <input
                        type="number" min="0" step="0.01"
                        value={row.basePrice}
                        onChange={e => setField(row.productId, 'basePrice', e.target.value)}
                        className="w-full pl-6 pr-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm outline-none focus:border-[#A52443]"/>
                    </div>
                  </div>

                  {/* Included designs */}
                  <div>
                    <div className="md:hidden text-[10px] uppercase tracking-widest text-white/40 mb-1">Included designs</div>
                    <input
                      type="number" min="0" step="1"
                      value={row.includedDesigns}
                      onChange={e => setField(row.productId, 'includedDesigns', e.target.value)}
                      className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm outline-none focus:border-[#A52443]"/>
                  </div>

                  {/* Additional design fee */}
                  <div>
                    <div className="md:hidden text-[10px] uppercase tracking-widest text-white/40 mb-1">Extra design fee</div>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40 text-sm">$</span>
                      <input
                        type="number" min="0" step="0.01"
                        value={row.additionalDesignFee}
                        onChange={e => setField(row.productId, 'additionalDesignFee', e.target.value)}
                        className="w-full pl-6 pr-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm outline-none focus:border-[#A52443]"/>
                    </div>
                  </div>

                  {/* Status */}
                  <div>
                    <div className="md:hidden text-[10px] uppercase tracking-widest text-white/40 mb-1">Status</div>
                    <select
                      value={row.status || 'active'}
                      onChange={e => setField(row.productId, 'status', e.target.value)}
                      className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm outline-none focus:border-[#A52443]">
                      <option value="active" className="bg-neutral-900">Active</option>
                      <option value="inactive" className="bg-neutral-900">Inactive</option>
                    </select>
                  </div>

                  {/* Action */}
                  <div className="flex md:justify-end">
                    <button
                      onClick={() => save(row)}
                      disabled={isBusy || !isDirty}
                      className="nz-orange-btn rounded-full px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed">
                      {isBusy ? <><Loader2 className="w-3 h-3 animate-spin"/>Saving…</> : <><Save className="w-3 h-3"/>{isDirty ? 'Save' : 'Saved'}</>}
                    </button>
                  </div>
                </div>
                {/* Per-product size availability — Designer Studio only offers sizes toggled ON here. */}
                {Array.isArray(row.defaultSizes) && row.defaultSizes.length > 1 && (
                  <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2.5">
                    <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1.5">Sizes available in Designer Studio</div>
                    <div className="flex flex-wrap gap-1.5">
                      {row.defaultSizes.map(sz => {
                        const active = (row.sizes || row.defaultSizes).includes(sz)
                        return (
                          <button key={sz} type="button" onClick={() => {
                            const cur = new Set(row.sizes || row.defaultSizes)
                            if (active) cur.delete(sz); else cur.add(sz)
                            if (cur.size === 0) return
                            const ordered = row.defaultSizes.filter(s => cur.has(s))
                            setField(row.productId, 'sizes', ordered)
                          }} className={`px-2.5 py-1 rounded-full text-[11px] border transition ${active ? 'border-[#A52443] bg-[#7A1028]/25 text-white' : 'border-white/10 bg-white/[0.02] text-white/40 hover:text-white/70'}`}>{sz}</button>
                        )
                      })}
                    </div>
                    <div className="mt-1.5 text-[10px] text-white/40">Turn a size off to hide it from Designer Studio (and any custom checkout) without removing it from Pre-Designed shop variants.</div>
                  </div>
                )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
