'use client'
import { useState } from 'react'
import { Check, X, Send, Loader2, Mail, Phone, DollarSign, Package, ExternalLink, User } from 'lucide-react'

const STATUS_STYLES = {
  new:       'text-fuchsia-300 bg-fuchsia-500/10 border-fuchsia-500/30',
  approved:  'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  rejected:  'text-red-300 bg-red-500/10 border-red-500/30',
  link_sent: 'text-teal-300 bg-teal-500/10 border-teal-500/30',
  paid:      'text-white/70 bg-white/10 border-white/20',
}

export default function MockupsClient({ initial }) {
  const [mockups, setMockups] = useState(initial)
  const [open, setOpen] = useState(null) // mockup being edited
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const refresh = async () => {
    const r = await fetch('/api/admin/custom-mockups', { cache: 'no-store' })
    if (r.ok) { const j = await r.json(); setMockups(j.mockups || []) }
  }

  const patch = async (id, body) => {
    await fetch(`/api/admin/custom-mockups/${id}`, { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) })
    await refresh()
  }

  const sendLink = async (m) => {
    setBusy(true); setFeedback(null)
    try {
      const r = await fetch(`/api/admin/custom-mockups/${m.id}/send-payment-link`, { method: 'POST' })
      const j = await r.json()
      if (r.ok) { setFeedback({ type: 'ok', text: `Payment link emailed to ${m.customerEmail}${j.email?.ok ? '' : ' (email may have failed)'}` }); setOpen(null); await refresh() }
      else setFeedback({ type: 'error', text: j.error || 'Send failed' })
    } catch { setFeedback({ type: 'error', text: 'Network error' }) }
    setBusy(false)
  }

  return (
    <div>
      <div className="mb-6">
        <div className="text-xs uppercase tracking-[0.2em] text-[#ff8b3d]">Custom Mockups</div>
        <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">{mockups.length} submission{mockups.length !== 1 ? 's' : ''}</h1>
        <p className="text-white/50 text-sm mt-1">Review guest &amp; customer mockup uploads. Set a price and send them a Stripe payment link by email.</p>
      </div>

      {feedback && <div className={`mb-4 rounded-xl p-3 text-sm ${feedback.type==='ok'?'text-teal-300 bg-teal-500/5 border border-teal-500/30':'text-red-300 bg-red-500/5 border border-red-500/30'}`}>{feedback.text}</div>}

      {mockups.length === 0 ? (
        <div className="nz-card p-10 text-center text-white/40">No custom mockups yet.</div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {mockups.map(m => (
            <div key={m.id} className="nz-card overflow-hidden">
              <div className="relative bg-black/40">
                <img src={m.imageDataUrl} alt="mockup" className="w-full max-h-72 object-contain"/>
                <span className={`absolute top-2 right-2 text-[10px] px-2 py-0.5 rounded-full border ${STATUS_STYLES[m.status] || STATUS_STYLES.new}`}>{m.status}</span>
              </div>
              <div className="p-4">
                <div className="flex items-center gap-2"><User className="w-3.5 h-3.5 text-white/40"/><div className="font-medium text-sm truncate">{m.customerName || 'Guest'}</div></div>
                <div className="text-xs text-white/60 inline-flex items-center gap-1 mt-1 truncate"><Mail className="w-3 h-3"/>{m.customerEmail || '—'}</div>
                {m.customerPhone && <div className="text-xs text-white/60 inline-flex items-center gap-1 mt-1"><Phone className="w-3 h-3"/>{m.customerPhone}</div>}
                <div className="text-xs text-white/60 mt-2 inline-flex items-center gap-1"><Package className="w-3 h-3"/>{m.productId} · {m.colorId} · qty {m.quantity}</div>
                {m.note && <div className="text-xs text-white/60 mt-1 italic">&ldquo;{m.note}&rdquo;</div>}
                {m.quotedPrice > 0 && <div className="text-sm nz-orange-text font-semibold mt-2">${m.quotedPrice.toFixed(2)}</div>}
                <div className="text-[10px] text-white/40 mt-1">{new Date(m.createdAt).toLocaleString()}</div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button onClick={()=>setOpen(m)} className="nz-orange-btn rounded-full px-3 py-1.5 text-[11px] inline-flex items-center gap-1"><DollarSign className="w-3 h-3"/>Quote &amp; send link</button>
                  {m.status === 'new' && <button onClick={()=>patch(m.id, { status: 'rejected' })} className="nz-ghost-btn rounded-full px-3 py-1.5 text-[11px] text-red-300 hover:bg-red-500/10 inline-flex items-center gap-1"><X className="w-3 h-3"/>Reject</button>}
                  {m.paymentLink && <a href={m.paymentLink} target="_blank" rel="noopener noreferrer" className="nz-ghost-btn rounded-full px-3 py-1.5 text-[11px] inline-flex items-center gap-1"><ExternalLink className="w-3 h-3"/>Link</a>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-md flex items-center justify-center p-4" onClick={()=>!busy && setOpen(null)}>
          <div onClick={e=>e.stopPropagation()} className="nz-card max-w-lg w-full p-5 relative overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="absolute -top-24 -right-24 w-64 h-64 rounded-full" style={{background:'radial-gradient(circle,#ff6b1a55,transparent 70%)'}}/>
            <div className="relative">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <div className="text-xs uppercase tracking-widest text-[#ff8b3d]">Quote and email</div>
                  <div className="text-sm truncate max-w-xs">{open.customerEmail}</div>
                </div>
                <button onClick={()=>setOpen(null)}><X className="w-5 h-5"/></button>
              </div>
              <img src={open.imageDataUrl} className="w-full max-h-52 object-contain rounded-lg bg-black/40 mb-3"/>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Quoted price (USD)</div>
              <input type="number" min="1" step="0.01" defaultValue={open.quotedPrice || ''} onChange={e=>{ open.quotedPrice = Number(e.target.value) }} placeholder="e.g. 45.00" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#ff8b3d] mb-3"/>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Notes to customer (optional)</div>
              <textarea defaultValue={open.adminNotes || ''} onChange={e=>{ open.adminNotes = e.target.value }} rows={3} placeholder="Includes shipping. 5–7 day turnaround." className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#ff8b3d] mb-3"/>
              <div className="flex gap-2">
                <button onClick={async ()=>{ await patch(open.id, { quotedPrice: open.quotedPrice, adminNotes: open.adminNotes, status: 'approved' }); setFeedback({ type:'ok', text:'Saved as approved.' }); setOpen(null) }} className="flex-1 nz-ghost-btn py-2.5 rounded-full text-sm inline-flex items-center justify-center gap-1.5"><Check className="w-3.5 h-3.5"/>Save only</button>
                <button onClick={async ()=>{ await patch(open.id, { quotedPrice: open.quotedPrice, adminNotes: open.adminNotes, status: 'approved' }); await sendLink({ ...open, quotedPrice: open.quotedPrice }) }} disabled={busy} className="flex-1 nz-orange-btn py-2.5 rounded-full text-sm inline-flex items-center justify-center gap-1.5">
                  {busy ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Sending…</> : <><Send className="w-3.5 h-3.5"/>Save &amp; email link</>}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
