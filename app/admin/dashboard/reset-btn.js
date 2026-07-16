'use client'
import { useState } from 'react'
import { RefreshCw, AlertTriangle, Loader2, Check } from 'lucide-react'

export default function ResetSiteButton() {
  const [open, setOpen] = useState(false)
  const [includeCustomers, setIncludeCustomers] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)

  const doReset = async () => {
    if (confirmText !== 'RESET') return
    setBusy(true); setResult(null)
    try {
      const r = await fetch('/api/admin/reset', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ includeCustomers })
      })
      const j = await r.json()
      if (r.ok) setResult(j.deleted)
      else setResult({ error: j.error })
    } catch { setResult({ error: 'Network error' }) }
    setBusy(false)
  }

  return (
    <>
      <button onClick={()=>setOpen(true)} className="nz-ghost-btn px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 border-red-500/30 text-red-300 hover:bg-red-500/10">
        <RefreshCw className="w-3.5 h-3.5"/>Reset website data
      </button>
      {open && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4" onClick={()=>{ if (!busy) { setOpen(false); setResult(null); setConfirmText('') } }}>
          <div onClick={e=>e.stopPropagation()} className="nz-card max-w-md w-full p-6 relative overflow-hidden">
            <div className="absolute -top-24 -right-24 w-64 h-64 rounded-full" style={{background:'radial-gradient(circle,#ff0000aa,transparent 70%)'}}/>
            <div className="relative">
              <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/40 flex items-center justify-center mb-3"><AlertTriangle className="w-6 h-6 text-red-400"/></div>
              <div className="text-xs uppercase tracking-widest text-red-300">Danger zone</div>
              <h3 className="mt-1 text-2xl font-semibold">Reset website data</h3>
              {!result ? (
                <>
                  <p className="text-sm text-white/70 mt-2">This permanently deletes all orders, quotes, stats, reviews, custom mockups, notifications, coupon usage & message history. Products, coupons and settings stay intact.</p>
                  <label className="flex items-center gap-2 text-sm mt-4 cursor-pointer">
                    <input type="checkbox" checked={includeCustomers} onChange={e=>setIncludeCustomers(e.target.checked)} className="accent-red-500"/>
                    <span>Also delete <b>all customers</b> (they&rsquo;ll need to re-register)</span>
                  </label>
                  <div className="mt-4">
                    <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Type <b className="text-red-300">RESET</b> to confirm</div>
                    <input value={confirmText} onChange={e=>setConfirmText(e.target.value)} placeholder="RESET" className="w-full bg-white/5 border border-red-500/40 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-red-500 font-mono uppercase tracking-widest"/>
                  </div>
                  <div className="mt-5 flex gap-2">
                    <button onClick={()=>setOpen(false)} disabled={busy} className="flex-1 nz-ghost-btn py-2.5 rounded-full text-sm">Cancel</button>
                    <button onClick={doReset} disabled={busy || confirmText !== 'RESET'} className="flex-1 py-2.5 rounded-full text-sm bg-red-500 hover:bg-red-500/90 text-black font-medium disabled:opacity-40 inline-flex items-center justify-center gap-1.5">
                      {busy ? <><Loader2 className="w-4 h-4 animate-spin"/>Resetting…</> : 'Reset now'}
                    </button>
                  </div>
                </>
              ) : result.error ? (
                <>
                  <p className="text-sm text-red-400 mt-3">{result.error}</p>
                  <button onClick={()=>setOpen(false)} className="mt-4 nz-orange-btn w-full py-2.5 rounded-full text-sm">Close</button>
                </>
              ) : (
                <>
                  <div className="mt-3 flex items-center gap-2 text-teal-300 text-sm"><Check className="w-4 h-4"/> Reset complete.</div>
                  <div className="mt-3 space-y-1 max-h-52 overflow-y-auto text-xs text-white/60">
                    {Object.entries(result).map(([k, v]) => (
                      <div key={k} className="flex justify-between border-b border-white/5 py-1">
                        <span>{k}</span><span className="text-white/80">{v} deleted</span>
                      </div>
                    ))}
                  </div>
                  <button onClick={()=>{ setOpen(false); if (typeof window !== 'undefined') window.location.reload() }} className="mt-4 nz-orange-btn w-full py-2.5 rounded-full text-sm">Reload dashboard</button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
