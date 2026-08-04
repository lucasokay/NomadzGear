'use client'
import { useEffect, useMemo, useState } from 'react'
import { FileText, Plus, Send, Loader2, Check, X, Paperclip, Upload, Eye, DollarSign, Calendar, Trash2, ExternalLink, Link as LinkIcon, Copy } from 'lucide-react'
import ResetTableMenu from '@/components/nz/reset-table-menu'

export default function QuotesClient() {
  const [quotes, setQuotes] = useState([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [preview, setPreview] = useState(null)

  const load = async () => {
    setLoading(true)
    const r = await fetch('/api/admin/quotes', { cache: 'no-store' })
    if (r.ok) { const j = await r.json(); setQuotes(j.quotes || []) }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  return (
    <div>
      <div className="mb-6 flex items-start justify-between flex-wrap gap-3">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Quotes</div>
          <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">Customer quotes</h1>
          <p className="text-white/50 text-sm mt-1">Send branded quotes to any customer — registered or not.</p>
        </div>
        <div className="flex items-center gap-2">
          <ResetTableMenu collection="quotes" label="Reset Quotes" onDone={load}/>
          <button onClick={()=>setCreating(true)} className="nz-orange-btn px-5 py-2.5 rounded-full inline-flex items-center gap-2 text-sm">
            <Plus className="w-4 h-4"/>Create quote
          </button>
        </div>
      </div>

      <div className="nz-card overflow-hidden">
        <div className="grid grid-cols-[1fr_1fr_100px_120px_100px_60px] gap-3 px-4 py-2.5 text-[10px] uppercase tracking-widest text-white/50 border-b border-white/5 bg-white/[0.02]">
          <div>Code · Customer</div><div>Items</div><div>Total</div><div>Sent</div><div>Status</div><div></div>
        </div>
        {loading ? <div className="p-8 text-center text-white/50"><Loader2 className="w-4 h-4 animate-spin inline mr-1"/>Loading…</div>
          : quotes.length === 0 ? <div className="p-8 text-center text-white/40 text-sm">No quotes yet. Click <b>Create quote</b> to send one.</div>
          : <div className="divide-y divide-white/5 max-h-[600px] overflow-y-auto">
            {quotes.map(q => (
              <button key={q.id} onClick={()=>setPreview(q)} className="w-full grid grid-cols-[1fr_1fr_100px_120px_100px_60px] gap-3 px-4 py-3 items-center text-left hover:bg-white/5 transition">
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-[#A52443]">{q.code}</div>
                  <div className="text-xs text-white/70 truncate">{q.customerName} · {q.customerEmail}</div>
                </div>
                <div className="text-xs text-white/60 truncate">{q.items?.length || 0} item{q.items?.length !== 1 ? 's' : ''}: {q.items?.map(i => i.name).join(' · ').slice(0, 80)}…</div>
                <div className="text-sm font-semibold nz-orange-text">${(q.totals?.total || 0).toFixed(2)}</div>
                <div className="text-xs text-white/50">{new Date(q.createdAt).toLocaleDateString()}</div>
                <div>
                  <span className={`text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full ${q.status === 'sent' ? 'bg-emerald-500/20 text-emerald-300' : q.status === 'accepted' ? 'bg-teal-500/20 text-teal-300' : q.status === 'declined' ? 'bg-red-500/20 text-red-300' : 'bg-white/10 text-white/70'}`}>{q.status}</span>
                </div>
                <Eye className="w-4 h-4 text-white/40"/>
              </button>
            ))}
          </div>}
      </div>

      {creating && <CreateQuoteModal onClose={()=>setCreating(false)} onCreated={()=>{ setCreating(false); load() }}/>}
      {preview && <PreviewQuoteModal quote={preview} onClose={()=>setPreview(null)} onReload={load}/>}
    </div>
  )
}

export function CreateQuoteModal({ onClose, onCreated, initialCustomer = null, threadEmail = null, quoteId = null }) {
  const [name, setName]   = useState(initialCustomer?.name  || '')
  const [email, setEmail] = useState(initialCustomer?.email || '')
  const [phone, setPhone] = useState(initialCustomer?.phone || '')
  const [items, setItems] = useState([{ name: '', qty: 1, price: 0 }])
  const [discount, setDiscount] = useState(''), [shipping, setShipping] = useState('')
  const [tax, setTax] = useState(''), [fees, setFees] = useState(''), [deposit, setDeposit] = useState('')
  const [override, setOverride] = useState('') // manual total override
  const [note, setNote] = useState(''), [adminNote, setAdminNote] = useState('')
  const [expiresAt, setExpiresAt] = useState('')
  const [pickup, setPickup] = useState(false)  // Item 1: local pickup toggle for the quote
  const [attachments, setAttachments] = useState([])
  const [uploading, setUploading] = useState(false)
  const [sendNow, setSendNow] = useState(true)
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [editing, setEditing] = useState(false) // filled if we're modifying an existing quote

  // Load an existing quote when we're editing.  Runs once per quoteId.
  useEffect(() => {
    if (!quoteId) return
    setEditing(true)
    fetch(`/api/admin/quotes`, { cache:'no-store' }).then(r=>r.json()).then(j => {
      const q = (j.quotes || []).find(x => x.id === quoteId)
      if (!q) return
      setName(q.customerName || ''); setEmail(q.customerEmail || ''); setPhone(q.customerPhone || '')
      setItems(q.items?.length ? q.items : [{name:'',qty:1,price:0}])
      setDiscount(q.discount || ''); setShipping(q.shipping || '')
      setTax(q.tax || ''); setFees(q.fees || ''); setDeposit(q.deposit || '')
      setNote(q.note || ''); setAdminNote(q.adminNote || '')
      setExpiresAt(q.expiresAt || ''); setAttachments(q.attachments || [])
      setPickup(!!(q.delivery?.pickup || q.pickup))
      setSendNow(false)
    }).catch(()=>{})
  }, [quoteId])

  // Coerce any blank/NaN input to 0.00 — total must ALWAYS render.
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }

  const totals = useMemo(() => {
    const subtotal  = items.reduce((s, it) => s + num(it.qty) * num(it.price), 0)
    const discountN = num(discount)
    const taxN      = num(tax)
    const shipN     = num(shipping)
    const feesN     = num(fees)
    const depositN  = num(deposit)
    // Subtotal − Discount + Tax + Shipping + Fees = Auto Total
    const auto      = Math.max(0, subtotal - discountN + taxN + shipN + feesN)
    const overrideN = String(override).trim() === '' ? null : num(override)
    const finalTot  = overrideN != null ? Math.max(0, overrideN) : auto
    const remaining = Math.max(0, finalTot - depositN)
    return {
      subtotal:  +subtotal.toFixed(2),
      discount:  +discountN.toFixed(2),
      tax:       +taxN.toFixed(2),
      shipping:  +shipN.toFixed(2),
      fees:      +feesN.toFixed(2),
      deposit:   +depositN.toFixed(2),
      autoTotal: +auto.toFixed(2),
      override:  overrideN != null ? +overrideN.toFixed(2) : null,
      total:     +finalTot.toFixed(2),
      remaining: +remaining.toFixed(2),
    }
  }, [items, discount, shipping, tax, fees, deposit, override])

  const updateItem = (i, patch) => setItems(prev => prev.map((it, idx) => idx === i ? { ...it, ...patch } : it))
  const removeItem = (i) => setItems(prev => prev.filter((_, idx) => idx !== i))

  const uploadAtt = async (files) => {
    setUploading(true)
    try {
      for (const f of files) {
        if (f.size > 100 * 1024 * 1024) { setErr(`${f.name}: too large`); continue }
        const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f) })
        const rsp = await fetch('/api/upload-mockup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dataUrl }) })
        const j = await rsp.json()
        if (!rsp.ok) { setErr(j.error || 'Upload failed'); continue }
        setAttachments(prev => [...prev, { url: j.url, filename: f.name, mime: f.type, bytes: f.size }])
      }
    } finally { setUploading(false) }
  }

  const submit = async () => {
    if (!name.trim() || !email.trim() || items.length === 0) { setErr('Name, email and at least one item are required.'); return }
    if (uploading) { setErr('Wait for the upload to finish before sending.'); return }
    setBusy(true); setErr('')
    try {
      const payload = { customerName: name, customerEmail: email, customerPhone: phone, items, totals, expiresAt: expiresAt || null, note, adminNote, attachments, threadEmail: threadEmail || null, delivery: { pickup } }
      let r
      if (quoteId) {
        r = await fetch(`/api/admin/quotes/${quoteId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      } else {
        r = await fetch('/api/admin/quotes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, sendNow }) })
      }
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      onCreated(j)
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }

  const money = (v) => `$${(Math.round((Number(v) || 0) * 100) / 100).toFixed(2)}`

  return (
    <div className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-sm p-4 overflow-y-auto flex items-start justify-center">
      <div className="nz-card w-full max-w-3xl my-6">
        <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between">
          <div className="text-sm font-semibold inline-flex items-center gap-2"><FileText className="w-4 h-4 text-[#A52443]"/>New quote</div>
          <button onClick={onClose} className="p-1 text-white/50 hover:text-white"><X className="w-4 h-4"/></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid sm:grid-cols-3 gap-2">
            <input value={name} onChange={e=>setName(e.target.value)} placeholder="Customer name *" className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
            <input value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email *" type="email" className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
            <input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Phone (optional)" className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
          </div>

          {/* Line items */}
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Line items</div>
            <div className="grid grid-cols-[1fr_70px_90px_90px_30px] gap-2 text-[9px] uppercase tracking-widest text-white/40 px-1 mb-1">
              <div>Item name</div><div className="text-center">Qty</div><div className="text-center">Price</div><div className="text-right">Total</div><div/>
            </div>
            <div className="space-y-2">
              {items.map((it, i) => {
                const lineTot = num(it.qty) * num(it.price)
                return (
                  <div key={i} className="grid grid-cols-[1fr_70px_90px_90px_30px] gap-2 items-center">
                    <input value={it.name} onChange={e=>updateItem(i, { name: e.target.value })} placeholder="e.g. Custom T-Shirt · Black · L" className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs outline-none focus:border-[#A52443]"/>
                    <input type="number" min={0} value={it.qty} onChange={e=>updateItem(i, { qty: e.target.value })} className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs outline-none focus:border-[#A52443] text-center"/>
                    <input type="number" step="0.01" min={0} value={it.price} onChange={e=>updateItem(i, { price: e.target.value })} className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs outline-none focus:border-[#A52443] text-right"/>
                    <div className="text-right text-xs text-white/80 tabular-nums">{money(lineTot)}</div>
                    <button onClick={()=>removeItem(i)} disabled={items.length === 1} className="text-red-400/70 hover:text-red-400 disabled:opacity-30"><Trash2 className="w-3.5 h-3.5"/></button>
                  </div>
                )
              })}
              <button type="button" onClick={()=>setItems(prev => [...prev, { name:'', qty:1, price:0 }])} className="text-xs text-[#A52443] hover:underline"><Plus className="w-3 h-3 inline"/> Add line</button>
            </div>
          </div>

          {/* Pricing fields */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Pricing</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <PriceInput label="Discount ($)" value={discount} onChange={setDiscount}/>
              <PriceInput label="Tax ($)" value={tax} onChange={setTax}/>
              <PriceInput label="Shipping ($)" value={shipping} onChange={setShipping} hint="Optional · leave blank for $0.00"/>
              <PriceInput label="Additional fees ($)" value={fees} onChange={setFees}/>
              <PriceInput label="Deposit / Amount paid ($)" value={deposit} onChange={setDeposit}/>
              <PriceInput label="Manual total override" value={override} onChange={setOverride} hint={`Auto: ${money(totals.autoTotal)}`} accent/>
            </div>
          </div>

          {/* Delivery — Item 1: pickup vs shipping switch on the quote */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Delivery method</div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={()=>setPickup(false)} className={`text-left rounded-lg border px-3 py-2.5 text-xs ${!pickup ? 'border-[#A52443]/60 bg-[#7A1028]/15 text-white' : 'border-white/10 text-white/60 hover:border-white/20'}`}>
                <div className="font-semibold">Ship to customer</div>
                <div className="text-[10px] text-white/50 mt-0.5">Stripe collects a US shipping address at checkout.</div>
              </button>
              <button type="button" onClick={()=>setPickup(true)} className={`text-left rounded-lg border px-3 py-2.5 text-xs ${pickup ? 'border-[#A52443]/60 bg-[#7A1028]/15 text-white' : 'border-white/10 text-white/60 hover:border-white/20'}`}>
                <div className="font-semibold">Local pickup (St. Louis)</div>
                <div className="text-[10px] text-white/50 mt-0.5">Stripe skips shipping · billing address is still collected for sales tax.</div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1 inline-flex items-center gap-1"><Calendar className="w-3 h-3"/>Expires</div>
              <input type="date" value={expiresAt} onChange={e=>setExpiresAt(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
            </div>
            <div className="flex items-end gap-2 pb-1">
              <label className="inline-flex items-center gap-2 text-xs text-white/70 cursor-pointer">
                <input type="checkbox" checked={sendNow} onChange={e=>setSendNow(e.target.checked)} className="accent-[#7A1028]"/>
                Send email immediately
              </label>
            </div>
          </div>

          <textarea rows={2} value={note} onChange={e=>setNote(e.target.value)} placeholder="Customer-facing note (rendered inside the email)" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs outline-none focus:border-[#A52443]"/>
          <textarea rows={2} value={adminNote} onChange={e=>setAdminNote(e.target.value)} placeholder="Internal admin note (never sent to customer)" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs outline-none focus:border-[#A52443]"/>

          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1 inline-flex items-center gap-1"><Paperclip className="w-3 h-3"/>Attachments ({attachments.length})</div>
            <label className="block rounded-lg border border-dashed border-white/15 hover:border-[#A52443] bg-black/20 p-3 text-center cursor-pointer text-xs text-white/60 transition relative">
              {uploading ? <><Loader2 className="w-3 h-3 animate-spin inline"/> Uploading…</> : <><Upload className="w-3 h-3 inline"/> Attach mockups / files</>}
              <input type="file" multiple accept="image/*,application/pdf,image/svg+xml" className="absolute inset-0 opacity-0 cursor-pointer" disabled={uploading} onChange={e=>{ uploadAtt(Array.from(e.target.files||[])); e.target.value='' }}/>
            </label>
            {attachments.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {attachments.map((a, i) => (
                  <span key={i} className="inline-flex items-center gap-1 text-[10px] bg-white/5 border border-white/10 rounded px-2 py-1">
                    <Paperclip className="w-2.5 h-2.5 text-[#A52443]"/>{a.filename}
                    <button onClick={()=>setAttachments(prev => prev.filter((_, idx) => idx !== i))}><X className="w-2.5 h-2.5"/></button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Totals summary — ALWAYS visible, regardless of shipping/discount */}
          <div className="border-t border-white/10 pt-4 rounded-xl bg-white/[0.03] p-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="text-sm text-white/80 space-y-1 tabular-nums">
                <Row label="Subtotal"  value={money(totals.subtotal)}/>
                {totals.discount > 0 && <Row label="Discount" value={`− ${money(totals.discount)}`} color="text-[#A52443]"/>}
                {totals.tax > 0      && <Row label="Tax"      value={money(totals.tax)}/>}
                {totals.shipping > 0 && <Row label="Shipping" value={money(totals.shipping)}/>}
                {totals.fees > 0     && <Row label="Additional fees" value={money(totals.fees)}/>}
                {totals.deposit > 0  && <Row label="Deposit / Paid"  value={`− ${money(totals.deposit)}`} color="text-emerald-300"/>}
              </div>
              <div className="flex flex-col items-end justify-end gap-1">
                {totals.override != null && (
                  <div className="text-[10px] uppercase tracking-widest text-amber-300 font-semibold flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-300 inline-block"/> Manual override in use
                    <button type="button" onClick={()=>setOverride('')} className="ml-1 text-white/40 hover:text-white text-[9px] underline">clear</button>
                  </div>
                )}
                <div className="text-white/60 text-[11px] uppercase tracking-widest">Final total</div>
                <div className="text-3xl font-extrabold nz-orange-text tabular-nums">{money(totals.total)}</div>
                {totals.deposit > 0 && <div className="text-xs text-white/70">Remaining balance: <span className="text-white font-semibold">{money(totals.remaining)}</span></div>}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            {err && <div className="text-xs text-red-400 mr-3 self-center">{err}</div>}
            <button type="button" onClick={onClose} className="nz-ghost-btn px-4 py-2 rounded-full text-xs">Cancel</button>
            <button onClick={submit} disabled={busy} className="nz-orange-btn px-5 py-2.5 rounded-full inline-flex items-center gap-2 text-sm">
              {busy ? <><Loader2 className="w-4 h-4 animate-spin"/>Creating…</> : <><Send className="w-4 h-4"/>{sendNow ? 'Create & email' : 'Save as draft'}</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function PriceInput({ label, value, onChange, hint, accent }) {
  return (
    <div>
      <div className={`text-[10px] uppercase tracking-widest mb-1 ${accent ? 'text-amber-300' : 'text-white/50'}`}>{label}</div>
      <input
        type="number" step="0.01" min={0}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder="$0.00"
        className={`w-full bg-white/5 border rounded-lg px-3 py-2 text-sm outline-none tabular-nums ${accent ? 'border-amber-300/40 focus:border-amber-300' : 'border-white/10 focus:border-[#A52443]'}`}
      />
      {hint && <div className="mt-0.5 text-[9px] text-white/45">{hint}</div>}
    </div>
  )
}

function Row({ label, value, color }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-white/60 text-xs">{label}</span>
      <span className={`text-sm ${color || 'text-white'}`}>{value}</span>
    </div>
  )
}

function PreviewQuoteModal({ quote: initialQuote, onClose, onReload }) {
  const site = typeof window !== 'undefined' ? window.location.origin : ''
  const [quote, setQuote] = useState(initialQuote)
  const [sendingLink, setSendingLink] = useState(false)
  const [linkFeedback, setLinkFeedback] = useState(null)
  const [copied, setCopied] = useState(false)

  const total = Number(quote.totals?.total || 0)
  const isPaid = quote.status === 'paid'

  const sendPayLink = async () => {
    setSendingLink(true)
    setLinkFeedback(null)
    try {
      const r = await fetch(`/api/admin/quotes/${quote.id}/send-payment-link`, { method: 'POST' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      setQuote(q => ({ ...q, paymentLink: j.paymentLink, status: 'link_sent', lastEmailStatus: j.emailStatus, lastEmailedAt: new Date().toISOString() }))
      setLinkFeedback({ type: 'ok', text: j.emailStatus?.sent ? 'Payment link created & email sent!' : 'Link created — email failed. Copy link and send manually.' })
      onReload && onReload()
    } catch (e) {
      setLinkFeedback({ type: 'error', text: e.message })
    } finally {
      setSendingLink(false)
    }
  }

  const copyLink = async () => {
    if (!quote.paymentLink) return
    try {
      await navigator.clipboard.writeText(quote.paymentLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {}
  }

  return (
    <div className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-sm p-4 overflow-y-auto flex items-start justify-center">
      <div className="nz-card w-full max-w-2xl my-6">
        <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between">
          <div className="text-sm font-semibold">Quote {quote.code} · Preview</div>
          <button onClick={onClose} className="p-1 text-white/50 hover:text-white"><X className="w-4 h-4"/></button>
        </div>
        <div className="p-5 space-y-3">
          <div className="rounded-xl bg-gradient-to-br from-[#0a0a0a] to-[#1a1a1a] p-5 text-white">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[10px] uppercase tracking-widest text-[#A52443] font-bold">Quote</div>
                <div className="text-3xl font-extrabold tracking-wider">{quote.code}</div>
                <div className="text-xs text-white/60 mt-1">To: {quote.customerName} · {quote.customerEmail}</div>
                {quote.expiresAt && <div className="text-xs text-white/60">Valid until {new Date(quote.expiresAt).toLocaleDateString()}</div>}
              </div>
              <span className={`text-[10px] uppercase tracking-widest px-2 py-1 rounded-full flex-shrink-0 ${
                isPaid ? 'bg-teal-500/20 text-teal-300' :
                quote.status === 'link_sent' ? 'bg-emerald-500/20 text-emerald-300' :
                quote.status === 'declined' ? 'bg-red-500/20 text-red-300' :
                'bg-white/10 text-white/70'
              }`}>{quote.status}</span>
            </div>
          </div>
          <table className="w-full text-sm">
            <thead className="border-b border-white/10 text-white/50 text-xs uppercase">
              <tr><th className="text-left py-2">Item</th><th className="text-right">Qty</th><th className="text-right">Price</th></tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {quote.items?.map((it, i) => (
                <tr key={i}><td className="py-2">{it.name}</td><td className="text-right">{it.qty}</td><td className="text-right">${Number(it.price).toFixed(2)}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-white/10 pt-3 space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-white/60">Subtotal</span><span>${(quote.totals?.subtotal || 0).toFixed(2)}</span></div>
            {quote.totals?.discount > 0 && <div className="flex justify-between text-[#A52443]"><span>Discount</span><span>−${quote.totals.discount.toFixed(2)}</span></div>}
            {quote.totals?.tax > 0 && <div className="flex justify-between"><span className="text-white/60">Tax</span><span>${quote.totals.tax.toFixed(2)}</span></div>}
            {quote.totals?.shipping > 0 && <div className="flex justify-between"><span className="text-white/60">Shipping</span><span>${quote.totals.shipping.toFixed(2)}</span></div>}
            {quote.totals?.fees > 0 && <div className="flex justify-between"><span className="text-white/60">Additional fees</span><span>${quote.totals.fees.toFixed(2)}</span></div>}
            {quote.totals?.deposit > 0 && <div className="flex justify-between text-emerald-300"><span>Deposit / Paid</span><span>−${quote.totals.deposit.toFixed(2)}</span></div>}
            {quote.totals?.override != null && (
              <div className="flex justify-between text-amber-300 text-[11px]"><span>Manual override</span><span>auto was ${(quote.totals.autoTotal || 0).toFixed(2)}</span></div>
            )}
            <div className="flex justify-between font-bold text-lg border-t border-white/10 pt-2"><span>Total</span><span className="nz-orange-text">${total.toFixed(2)}</span></div>
            {quote.totals?.deposit > 0 && quote.totals?.remaining >= 0 && (
              <div className="flex justify-between text-white/70 text-xs"><span>Remaining balance</span><span className="font-semibold text-white">${(quote.totals.remaining || 0).toFixed(2)}</span></div>
            )}
          </div>
          {quote.note && <div className="p-3 rounded-lg border-l-4 border-[#A52443] bg-white/[0.03] text-sm text-white/80">{quote.note}</div>}
          {quote.attachments?.length > 0 && (
            <div className="p-3 rounded-lg bg-white/[0.03]">
              <div className="text-[10px] uppercase tracking-widest text-[#A52443] font-semibold mb-1.5">Attachments</div>
              <div className="space-y-1">{quote.attachments.map((a, i) => <a key={i} href={a.url} target="_blank" rel="noopener noreferrer" className="block text-xs text-[#A52443] hover:underline">↓ {a.filename}</a>)}</div>
            </div>
          )}
          {quote.adminNote && <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300"><b>Admin note (not visible to customer):</b> {quote.adminNote}</div>}

          {/* PAY NOW LINK · Admin action */}
          <div className="mt-4 rounded-xl border border-[#A52443]/40 bg-gradient-to-br from-[#7A1028]/15 to-transparent p-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'linear-gradient(135deg,#7A1028,#A52443)' }}>
                <DollarSign className="w-5 h-5 text-white"/>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold">Stripe Pay Now link</div>
                <div className="text-[11px] text-white/60 mt-0.5">
                  {isPaid ? 'Customer has paid this quote in full.' :
                   quote.paymentLink ? 'Link already generated — you can email it again or copy it manually.' :
                   'Generate a secure Stripe checkout link (Venmo / Cash App / Zelle also included in the email).'}
                </div>

                {quote.paymentLink && (
                  <div className="mt-2 flex items-center gap-2 flex-wrap">
                    <a href={quote.paymentLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-[#A52443] hover:underline break-all"><ExternalLink className="w-3 h-3 flex-shrink-0"/>Open link</a>
                    <button onClick={copyLink} className="inline-flex items-center gap-1 text-xs text-white/70 hover:text-white nz-ghost-btn px-2.5 py-1 rounded-full">
                      {copied ? <><Check className="w-3 h-3 text-teal-300"/>Copied</> : <><Copy className="w-3 h-3"/>Copy link</>}
                    </button>
                    {quote.lastEmailedAt && <span className="text-[10px] text-white/40">last sent {new Date(quote.lastEmailedAt).toLocaleString()}</span>}
                  </div>
                )}

                {!isPaid && (
                  <button
                    onClick={sendPayLink}
                    disabled={sendingLink || total <= 0}
                    className="mt-3 nz-orange-btn px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {sendingLink ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Sending…</> : <><Send className="w-3.5 h-3.5"/>{quote.paymentLink ? 'Resend Pay Now link' : `Send Pay Now Link · $${total.toFixed(2)}`}</>}
                  </button>
                )}

                {linkFeedback && (
                  <div className={`mt-2 text-[11px] ${linkFeedback.type === 'ok' ? 'text-teal-300' : 'text-red-400'}`}>{linkFeedback.text}</div>
                )}
                {total <= 0 && !isPaid && <div className="mt-2 text-[10px] text-amber-400">Set a quote total &gt; $0 to send a link.</div>}
              </div>
            </div>
          </div>

          {quote.lastEmailStatus && !linkFeedback && (
            <div className="text-xs text-white/50">
              {quote.lastEmailStatus.sent ? <span className="text-teal-300"><Check className="w-3 h-3 inline"/> Email sent {quote.lastEmailedAt && `on ${new Date(quote.lastEmailedAt).toLocaleString()}`}</span> : <span className="text-red-400">Email failed: {quote.lastEmailStatus.error}</span>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
