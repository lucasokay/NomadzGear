'use client'
import { useEffect, useState, useMemo } from 'react'
import { Tag, Gift, Users, DollarSign, Loader2, Check, X, Sparkles, Plus, Trash2, Power, Send, Search } from 'lucide-react'

const emptyForm = { code: '', discountPct: 15, description: '', perCustomer: false, allowGuests: true }

export default function MarketingClient({ initial }) {
  const [data, setData] = useState(initial)
  const [customers, setCustomers] = useState([])
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [grantOpen, setGrantOpen] = useState(null) // coupon to grant
  const [grantCustomerId, setGrantCustomerId] = useState('')
  const [grantNote, setGrantNote] = useState('')
  const [grantSearch, setGrantSearch] = useState('')
  const [granting, setGranting] = useState(false)

  const refresh = async () => {
    const [r1, r2] = await Promise.all([
      fetch('/api/admin/coupons', { cache: 'no-store' }),
      fetch('/api/admin/customers', { cache: 'no-store' }),
    ])
    if (r1.ok) { const j = await r1.json(); setData({ coupons: j.coupons, usages: j.usages, grants: j.grants }) }
    if (r2.ok) { const j = await r2.json(); setCustomers(j.customers || []) }
  }

  useEffect(() => { refresh() }, [])
  useEffect(() => {
    const t = setInterval(() => refresh(), 30000)
    return () => clearInterval(t)
  }, [])

  const createCoupon = async (e) => {
    e.preventDefault()
    setBusy(true); setFeedback(null)
    try {
      const r = await fetch('/api/admin/coupons', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({
          code: form.code.trim().toUpperCase(),
          discountPct: Number(form.discountPct) / 100,
          description: form.description || `${form.discountPct}% off`,
          perCustomer: form.perCustomer,
          allowGuests: form.allowGuests,
        })
      })
      const j = await r.json()
      if (r.ok) {
        setForm(emptyForm); setCreating(false); setFeedback({ type: 'ok', text: `Coupon ${j.coupon.code} created.` })
        await refresh()
      } else setFeedback({ type: 'error', text: j.error || 'Create failed' })
    } catch { setFeedback({ type: 'error', text: 'Network error' }) }
    setBusy(false)
  }

  const toggleActive = async (c) => {
    await fetch(`/api/admin/coupons/${c.code}`, { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ active: c.active === false }) })
    await refresh()
  }
  const toggleGuestAccess = async (c) => {
    if (c.perCustomer) return // grant-required cannot allow guests
    const nextAllow = !(c.allowGuests !== false && c.allowGuests !== undefined ? c.allowGuests : !c.perCustomer)
    await fetch(`/api/admin/coupons/${c.code}`, { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ allowGuests: nextAllow }) })
    await refresh()
  }
  const removeCoupon = async (c) => {
    if (!confirm(`Delete coupon ${c.code}? This does not revoke past uses.`)) return
    const r = await fetch(`/api/admin/coupons/${c.code}`, { method: 'DELETE' })
    if (r.ok) await refresh()
    else { const j = await r.json(); setFeedback({ type: 'error', text: j.error || 'Delete failed' }) }
  }

  const submitGrant = async () => {
    if (!grantCustomerId || !grantOpen) return
    setGranting(true); setFeedback(null)
    try {
      const r = await fetch('/api/admin/coupons/grant', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ code: grantOpen.code, customerId: grantCustomerId, note: grantNote, sendEmail: true })
      })
      const j = await r.json()
      if (r.ok) {
        const cust = customers.find(c => c.id === grantCustomerId)
        const emailStatus = j.email?.ok ? '· email delivered' : (j.email ? `· email failed: ${j.email.error}` : '')
        setFeedback({ type: j.email?.ok ? 'ok' : 'warn', text: `Granted ${grantOpen.code} to ${cust?.email || 'customer'} ${emailStatus}` })
        setGrantOpen(null); setGrantCustomerId(''); setGrantNote(''); setGrantSearch('')
        await refresh()
      } else setFeedback({ type: 'error', text: j.error || 'Grant failed' })
    } catch { setFeedback({ type: 'error', text: 'Network error' }) }
    setGranting(false)
  }

  const filteredCustomers = useMemo(() => {
    const t = grantSearch.trim().toLowerCase()
    if (!t) return customers.slice(0, 30)
    return customers.filter(c => (c.email || '').toLowerCase().includes(t) || (c.name || '').toLowerCase().includes(t)).slice(0, 30)
  }, [grantSearch, customers])

  const totalDiscount = (data.usages || []).reduce((s, u) => s + (u.discountAmount || 0), 0)
  const usedGrants = (data.grants || []).filter(g => g.used).length
  const openGrants = (data.grants || []).filter(g => !g.used).length

  return (
    <div>
      <div className="mb-8 flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Marketing</div>
          <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">Coupons &amp; Promotions</h1>
          <p className="text-white/50 text-sm mt-1">Create unlimited discount codes and send them to specific customers.</p>
        </div>
        <button onClick={() => setCreating(v => !v)} className="nz-orange-btn px-5 py-2.5 rounded-full text-sm inline-flex items-center gap-1.5">
          <Plus className="w-4 h-4"/>{creating ? 'Cancel' : 'New coupon'}
        </button>
      </div>

      {feedback && (
        <div className={`mb-4 rounded-xl p-3 text-sm ${feedback.type==='ok'?'text-teal-300 bg-teal-500/5 border border-teal-500/30':feedback.type==='warn'?'text-yellow-300 bg-yellow-500/5 border border-yellow-500/30':'text-red-300 bg-red-500/5 border border-red-500/30'}`}>
          {feedback.text}
        </div>
      )}

      {creating && (
        <form onSubmit={createCoupon} className="nz-card p-5 mb-6 grid md:grid-cols-6 gap-3 items-end">
          <div className="md:col-span-2">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Code</div>
            <input required value={form.code} onChange={e=>setForm({...form, code:e.target.value.toUpperCase()})} placeholder="VIP15" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443] tracking-widest uppercase font-mono"/>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Discount %</div>
            <input required type="number" min="1" max="90" value={form.discountPct} onChange={e=>setForm({...form, discountPct:Number(e.target.value)})} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
          </div>
          <div className="md:col-span-3">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Description (optional)</div>
            <input value={form.description} onChange={e=>setForm({...form, description:e.target.value})} placeholder="VIP customer perk" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
          </div>
          <div className="md:col-span-6 grid md:grid-cols-3 gap-3 items-stretch">
            <label className="flex items-start gap-2 text-xs text-white/80 cursor-pointer rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5 hover:border-[#A52443]/40">
              <input type="checkbox" checked={form.perCustomer} onChange={e=>{
                const v = e.target.checked
                setForm({...form, perCustomer: v, allowGuests: v ? false : form.allowGuests })
              }} className="accent-[#7A1028] mt-0.5"/>
              <span>
                <span className="block font-semibold">Grant required (per customer)</span>
                <span className="text-white/50 text-[10.5px]">Admin must send this code to each customer. Signed-in only. One use per customer.</span>
              </span>
            </label>
            <label className={`flex items-start gap-2 text-xs cursor-pointer rounded-lg border px-3 py-2.5 ${form.perCustomer ? 'border-white/5 bg-white/[0.02] text-white/40 cursor-not-allowed' : 'border-white/10 bg-white/[0.03] text-white/80 hover:border-[#A52443]/40'}`}>
              <input type="checkbox" disabled={form.perCustomer} checked={form.allowGuests && !form.perCustomer} onChange={e=>setForm({...form, allowGuests: e.target.checked})} className="accent-[#7A1028] mt-0.5"/>
              <span>
                <span className="block font-semibold">Allow guests</span>
                <span className={`${form.perCustomer ? 'text-white/30' : 'text-white/50'} text-[10.5px]`}>
                  {form.perCustomer
                    ? 'Disabled — grant-required coupons are signed-in only.'
                    : (form.allowGuests
                        ? 'Anyone can use this code at checkout — no sign-in needed.'
                        : 'Signed-in customers only. No grant required. Unlimited uses per user.')}
                </span>
              </span>
            </label>
            <button type="submit" disabled={busy} className="w-full nz-orange-btn rounded-lg px-4 py-2.5 text-xs">{busy ? <Loader2 className="w-4 h-4 animate-spin inline"/> : 'Create coupon'}</button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <div className="nz-card p-5">
          <div className="text-[10px] uppercase tracking-widest text-white/50">Active coupons</div>
          <div className="mt-1 text-3xl font-semibold">{(data.coupons || []).filter(c => c.active !== false).length}</div>
          <div className="text-[11px] text-white/40 mt-1">Toggle below</div>
        </div>
        <div className="nz-card p-5">
          <div className="text-[10px] uppercase tracking-widest text-white/50">Times used</div>
          <div className="mt-1 text-3xl font-semibold text-teal-300">{(data.usages || []).length}</div>
          <div className="text-[11px] text-white/40 mt-1">Across all orders</div>
        </div>
        <div className="nz-card p-5">
          <div className="text-[10px] uppercase tracking-widest text-white/50">Total discounted</div>
          <div className="mt-1 text-3xl font-semibold nz-orange-text">${totalDiscount.toFixed(2)}</div>
          <div className="text-[11px] text-white/40 mt-1">Sum of applied discounts</div>
        </div>
        <div className="nz-card p-5">
          <div className="text-[10px] uppercase tracking-widest text-white/50">Grants</div>
          <div className="mt-1 text-3xl font-semibold">{usedGrants} / {usedGrants + openGrants}</div>
          <div className="text-[11px] text-white/40 mt-1">used / issued</div>
        </div>
      </div>

      <div className="nz-card overflow-hidden mb-6">
        <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-[#A52443]"/>
            <div className="text-xs uppercase tracking-widest text-white/60">Coupons</div>
          </div>
        </div>
        {(data.coupons || []).length === 0 ? (
          <div className="p-6 text-center text-white/40 text-sm">No coupons yet.</div>
        ) : (
          <div className="divide-y divide-white/5">
            {(data.coupons || []).map(c => {
              const guestOK = !c.perCustomer && (c.allowGuests !== undefined ? !!c.allowGuests : true)
              const scopeLabel = c.perCustomer ? 'Grant · signed-in' : (guestOK ? 'Public · guests OK' : 'Signed-in only')
              const scopeStyle = c.perCustomer ? 'text-amber-300 border-amber-500/30 bg-amber-500/10' : (guestOK ? 'text-teal-300 border-teal-500/30 bg-teal-500/10' : 'text-sky-300 border-sky-500/30 bg-sky-500/10')
              return (
              <div key={c.code} className="px-5 py-3 grid grid-cols-12 items-center gap-3">
                <div className="col-span-3 flex items-center gap-2 min-w-0">
                  <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{background:'linear-gradient(135deg,#7A1028,#A52443)'}}><Gift className="w-4 h-4 text-black"/></div>
                  <div className="min-w-0">
                    <div className="font-semibold tracking-widest truncate">{c.code}</div>
                    <div className={`text-[10px] ${c.active === false ? 'text-red-300' : 'text-teal-300'}`}>{c.active !== false ? 'Active' : 'Inactive'}</div>
                  </div>
                </div>
                <div className="col-span-3 text-sm text-white/70 truncate">{c.description || '—'}</div>
                <div className="col-span-1 text-sm font-medium">{Math.round((c.discountPct || 0) * 100)}%</div>
                <div className="col-span-3 flex flex-wrap items-center gap-1">
                  <span className={`text-[10px] px-2 py-0.5 rounded-full border ${scopeStyle}`}>{scopeLabel}</span>
                  {!c.perCustomer && (
                    <button onClick={()=>toggleGuestAccess(c)} className="text-[10px] px-2 py-0.5 rounded-full border border-white/10 text-white/50 hover:border-[#A52443]/50 hover:text-white" title="Toggle guest access">
                      {guestOK ? 'Require sign-in' : 'Allow guests'}
                    </button>
                  )}
                </div>
                <div className="col-span-2 flex justify-end gap-1">
                  <button onClick={()=>setGrantOpen(c)} className="nz-ghost-btn rounded-lg px-2.5 py-1.5 text-[11px] inline-flex items-center gap-1" title="Grant to a specific customer + email"><Send className="w-3 h-3"/>Send</button>
                  <button onClick={()=>toggleActive(c)} className="nz-ghost-btn rounded-lg px-2.5 py-1.5 text-[11px] inline-flex items-center gap-1" title={c.active === false ? 'Activate' : 'Deactivate'}><Power className="w-3 h-3"/></button>
                  <button onClick={()=>removeCoupon(c)} className="nz-ghost-btn rounded-lg px-2.5 py-1.5 text-[11px] text-red-300 hover:bg-red-500/10 inline-flex items-center gap-1" title="Delete"><Trash2 className="w-3 h-3"/></button>
                </div>
              </div>
            )})}
          </div>
        )}
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        <div className="nz-card overflow-hidden">
          <div className="px-5 py-3 border-b border-white/5 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-teal-300"/>
            <div className="text-xs uppercase tracking-widest text-white/60">Recent usages</div>
          </div>
          {(data.usages || []).length === 0 ? (
            <div className="p-6 text-center text-white/40 text-sm">No coupon usages yet.</div>
          ) : (
            <div className="max-h-[420px] overflow-y-auto divide-y divide-white/5">
              {(data.usages || []).map(u => (
                <div key={u.id || u.orderId} className="px-4 py-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold tracking-wider">{u.code}</div>
                    <div className="text-teal-300 font-medium">−${(u.discountAmount || 0).toFixed(2)}</div>
                  </div>
                  <div className="text-white/60 truncate mt-0.5">{u.customerEmail || u.customerId || '—'}</div>
                  <div className="text-white/40 text-[10px] mt-0.5">{u.usedAt ? new Date(u.usedAt).toLocaleString() : ''} · order {u.orderId?.slice(0,8) || '—'}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="nz-card overflow-hidden">
          <div className="px-5 py-3 border-b border-white/5 flex items-center gap-2">
            <Gift className="w-4 h-4 text-[#A52443]"/>
            <div className="text-xs uppercase tracking-widest text-white/60">Grants issued</div>
          </div>
          {(data.grants || []).length === 0 ? (
            <div className="p-6 text-center text-white/40 text-sm">No grants issued yet.</div>
          ) : (
            <div className="max-h-[420px] overflow-y-auto divide-y divide-white/5">
              {(data.grants || []).map(g => (
                <div key={g.id} className="px-4 py-2.5 text-xs flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold tracking-widest">{g.code}</span>
                      <span className="text-white/70 truncate">{g.customerEmail}</span>
                    </div>
                    <div className="text-white/40 text-[10px] mt-0.5">Issued {g.issuedAt ? new Date(g.issuedAt).toLocaleString() : '—'}</div>
                  </div>
                  {g.used
                    ? <span className="text-[10px] px-2 py-0.5 rounded-full border border-teal-500/40 bg-teal-500/10 text-teal-300 inline-flex items-center gap-1"><Check className="w-2.5 h-2.5"/>Used</span>
                    : <span className="text-[10px] px-2 py-0.5 rounded-full border border-white/10 text-white/50">Open</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Grant modal */}
      {grantOpen && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-md flex items-center justify-center p-4" onClick={()=>setGrantOpen(null)}>
          <div onClick={e=>e.stopPropagation()} className="nz-card max-w-md w-full p-5 relative overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="absolute -top-24 -right-24 w-64 h-64 rounded-full" style={{background:'radial-gradient(circle,#7A102855,transparent 70%)'}}/>
            <div className="relative">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <div className="text-xs uppercase tracking-widest text-[#A52443]">Send coupon</div>
                  <div className="text-lg font-semibold">{grantOpen.code} · {Math.round(grantOpen.discountPct*100)}% off</div>
                </div>
                <button onClick={()=>setGrantOpen(null)}><X className="w-5 h-5"/></button>
              </div>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Customer</div>
              <div className="relative mb-2">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
                <input value={grantSearch} onChange={e=>setGrantSearch(e.target.value)} placeholder="Search by name or email…" className="w-full pl-10 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
              </div>
              <div className="max-h-52 overflow-y-auto border border-white/10 rounded-lg divide-y divide-white/5 mb-3">
                {filteredCustomers.length === 0 ? (
                  <div className="p-3 text-center text-white/40 text-xs">No customers match.</div>
                ) : filteredCustomers.map(c => (
                  <button key={c.id} type="button" onClick={()=>setGrantCustomerId(c.id)} className={`w-full text-left px-3 py-2 hover:bg-white/[0.04] ${grantCustomerId===c.id ? 'bg-[#7A1028]/10' : ''}`}>
                    <div className="text-sm truncate">{c.name || c.email}</div>
                    <div className="text-[11px] text-white/50 truncate">{c.email}</div>
                  </button>
                ))}
              </div>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Personal message (optional)</div>
              <textarea value={grantNote} onChange={e=>setGrantNote(e.target.value)} placeholder="Thanks for being a great customer! Here's a special code just for you." rows={3} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
              <button onClick={submitGrant} disabled={!grantCustomerId || granting} className="mt-4 nz-orange-btn w-full py-3 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium">
                {granting ? <><Loader2 className="w-4 h-4 animate-spin"/>Sending…</> : <><Send className="w-4 h-4"/>Grant & email now</>}
              </button>
              <div className="text-[10px] text-white/40 text-center mt-2">Customer will receive an email with this code + your note.</div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
