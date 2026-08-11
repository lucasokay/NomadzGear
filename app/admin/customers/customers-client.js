'use client'
import { useState, useMemo, useEffect } from 'react'
import { Users, Search, ShieldCheck, Mail, Phone, Calendar, DollarSign, Package, Trash2, Send, Loader2, X, Check, KeyRound } from 'lucide-react'

export default function CustomersClient({ initial }) {
  const [customers, setCustomers] = useState(initial)
  const [q, setQ] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [coupons, setCoupons] = useState([])

  // Grant modal
  const [grantFor, setGrantFor] = useState(null) // customer
  const [grantCode, setGrantCode] = useState('')
  const [grantNote, setGrantNote] = useState('')
  const [granting, setGranting] = useState(false)

  const refresh = async () => {
    const r = await fetch('/api/admin/customers', { cache: 'no-store' })
    if (r.ok) { const j = await r.json(); setCustomers(j.customers || []) }
  }
  const loadCoupons = async () => {
    const r = await fetch('/api/admin/coupons', { cache: 'no-store' })
    if (r.ok) { const j = await r.json(); setCoupons((j.coupons || []).filter(c => c.active !== false)) }
  }
  useEffect(() => { loadCoupons() }, [])

  const list = useMemo(() => {
    const term = q.trim().toLowerCase()
    if (!term) return customers
    return customers.filter(c =>
      (c.email || '').toLowerCase().includes(term) ||
      (c.name || '').toLowerCase().includes(term) ||
      (c.phone || '').toLowerCase().includes(term)
    )
  }, [q, customers])

  const removeCustomer = async (c) => {
    if (!confirm(`Delete ${c.email}? Their orders will stay for accounting but their account will be removed.`)) return
    setBusyId(c.id); setFeedback(null)
    try {
      const r = await fetch(`/api/admin/customers/${c.id}`, { method: 'DELETE' })
      const j = await r.json()
      if (r.ok) { setFeedback({ type: 'ok', text: `Deleted ${c.email}.` }); await refresh() }
      else setFeedback({ type: 'error', text: j.error || 'Delete failed' })
    } catch { setFeedback({ type: 'error', text: 'Network error' }) }
    setBusyId(null)
  }

  const openGrant = (c) => {
    setGrantFor(c); setGrantCode(coupons[0]?.code || ''); setGrantNote('')
  }

  const sendPasswordReset = async (c) => {
    if (!confirm(`Send a password-reset email to ${c.email}? The link expires in 1 hour.`)) return
    setBusyId(c.id); setFeedback(null)
    try {
      const r = await fetch(`/api/admin/customers/${c.id}/send-password-reset`, { method: 'POST' })
      const j = await r.json().catch(() => ({}))
      if (r.ok && j.ok) {
        setFeedback({ type: j.emailStatus?.sent ? 'ok' : 'warn',
          text: j.emailStatus?.sent
            ? `Password-reset email sent to ${c.email}.`
            : `Reset link created for ${c.email} but email failed: ${j.emailStatus?.error || 'unknown'}` })
      } else setFeedback({ type: 'error', text: j.error || 'Send failed' })
    } catch { setFeedback({ type: 'error', text: 'Network error' }) }
    setBusyId(null)
  }

  const submitGrant = async () => {
    if (!grantFor || !grantCode) return
    setGranting(true); setFeedback(null)
    try {
      const r = await fetch('/api/admin/coupons/grant', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ code: grantCode, customerId: grantFor.id, note: grantNote, sendEmail: true })
      })
      const j = await r.json()
      if (r.ok) {
        setFeedback({ type: j.email?.ok ? 'ok' : 'warn', text: `Granted ${grantCode} to ${grantFor.email}${j.email?.ok ? ' · email delivered' : (j.email ? ' · email failed' : '')}` })
        setGrantFor(null); setGrantCode(''); setGrantNote('')
      } else setFeedback({ type: 'error', text: j.error || 'Grant failed' })
    } catch { setFeedback({ type: 'error', text: 'Network error' }) }
    setGranting(false)
  }

  return (
    <div>
      <div className="mb-6 flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Customers</div>
          <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">{customers.length} account{customers.length !== 1 ? 's' : ''}</h1>
          <p className="text-white/50 text-sm mt-1 inline-flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-teal-400"/>Passwords are hashed with bcrypt and never displayed here.</p>
        </div>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
          <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search by name, email, phone…" className="pl-10 bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443] w-72"/>
        </div>
      </div>

      {feedback && (
        <div className={`mb-4 rounded-xl p-3 text-sm ${feedback.type==='ok'?'text-teal-300 bg-teal-500/5 border border-teal-500/30':feedback.type==='warn'?'text-yellow-300 bg-yellow-500/5 border border-yellow-500/30':'text-red-300 bg-red-500/5 border border-red-500/30'}`}>
          {feedback.text}
        </div>
      )}

      <div className="nz-card overflow-hidden">
        {list.length === 0 ? (
          <div className="p-10 text-center text-white/40">No customers match.</div>
        ) : (
          <div className="divide-y divide-white/5">
            {list.map(c => (
              <div key={c.id} className="grid grid-cols-12 gap-3 px-5 py-3.5 items-center">
                <div className="col-span-4 min-w-0">
                  <div className="font-medium truncate">{c.name || 'Unnamed'}</div>
                  <div className="text-xs text-white/50 inline-flex items-center gap-1 truncate max-w-full"><Mail className="w-3 h-3 flex-shrink-0"/><span className="truncate">{c.email}</span></div>
                </div>
                <div className="col-span-2 text-xs text-white/60 truncate">
                  {c.phone ? <span className="inline-flex items-center gap-1"><Phone className="w-3 h-3"/>{c.phone}</span> : <span className="text-white/30">—</span>}
                </div>
                <div className="col-span-2 text-xs">
                  <div className="inline-flex items-center gap-1 text-white/70"><Package className="w-3 h-3"/>{c.activity?.orders || 0}</div>
                  <div className="inline-flex items-center gap-1 text-teal-300 mt-1"><DollarSign className="w-3 h-3"/>${(c.activity?.totalSpent || 0).toFixed(2)}</div>
                </div>
                <div className="col-span-2 text-xs text-white/50">
                  <div className="inline-flex items-center gap-1"><Calendar className="w-3 h-3"/>{new Date(c.createdAt).toLocaleDateString()}</div>
                </div>
                <div className="col-span-2 flex justify-end gap-1">
                  <button onClick={()=>openGrant(c)} className="nz-ghost-btn rounded-lg px-2.5 py-1.5 text-[11px] inline-flex items-center gap-1" title="Send a coupon"><Send className="w-3 h-3"/>Coupon</button>
                  <button onClick={()=>sendPasswordReset(c)} disabled={busyId===c.id} className="nz-ghost-btn rounded-lg px-2.5 py-1.5 text-[11px] inline-flex items-center gap-1" title="Email a password-reset link (1h expiry)"><KeyRound className="w-3 h-3"/>Reset PW</button>
                  <button onClick={()=>removeCustomer(c)} disabled={busyId===c.id} className="nz-ghost-btn rounded-lg px-2.5 py-1.5 text-[11px] text-red-300 hover:bg-red-500/10 inline-flex items-center gap-1" title="Delete account">
                    {busyId===c.id ? <Loader2 className="w-3 h-3 animate-spin"/> : <Trash2 className="w-3 h-3"/>}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {grantFor && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-md flex items-center justify-center p-4" onClick={()=>setGrantFor(null)}>
          <div onClick={e=>e.stopPropagation()} className="nz-card max-w-md w-full p-5 relative overflow-hidden">
            <div className="absolute -top-24 -right-24 w-64 h-64 rounded-full" style={{background:'radial-gradient(circle,#7A102855,transparent 70%)'}}/>
            <div className="relative">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <div className="text-xs uppercase tracking-widest text-[#A52443]">Send coupon</div>
                  <div className="text-sm font-semibold truncate max-w-xs">To: {grantFor.email}</div>
                </div>
                <button onClick={()=>setGrantFor(null)}><X className="w-5 h-5"/></button>
              </div>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Coupon code</div>
              {coupons.length === 0 ? (
                <div className="rounded-lg p-3 bg-yellow-500/10 border border-yellow-500/30 text-xs text-yellow-200">No active coupons. Create one in the Marketing page first.</div>
              ) : (
                <select value={grantCode} onChange={e=>setGrantCode(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]">
                  {coupons.map(c => <option key={c.code} value={c.code} className="bg-neutral-900">{c.code} · {Math.round(c.discountPct*100)}% off</option>)}
                </select>
              )}
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1 mt-3">Personal message (optional)</div>
              <textarea value={grantNote} onChange={e=>setGrantNote(e.target.value)} placeholder={`Hey ${grantFor.name?.split(' ')[0] || 'there'}, here's a special code just for you 🧡`} rows={3} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
              <button onClick={submitGrant} disabled={!grantCode || granting} className="mt-4 nz-orange-btn w-full py-3 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium">
                {granting ? <><Loader2 className="w-4 h-4 animate-spin"/>Sending…</> : <><Send className="w-4 h-4"/>Grant & email now</>}
              </button>
              <div className="text-[10px] text-white/40 text-center mt-2">Customer will get an email + it will appear on their next checkout.</div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
