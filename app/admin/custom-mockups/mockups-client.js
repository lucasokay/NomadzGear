'use client'
import { useState } from 'react'
import { Check, X, Send, Loader2, Mail, Phone, DollarSign, Package, ExternalLink, User, FileText, ArrowRightCircle, XCircle, Trash2, ChevronDown, AlertTriangle } from 'lucide-react'
import ResetTableMenu from '@/components/nz/reset-table-menu'

const STATUS_STYLES = {
  new:         'text-fuchsia-300 bg-fuchsia-500/10 border-fuchsia-500/30',
  approved:    'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  rejected:    'text-red-300 bg-red-500/10 border-red-500/30',
  quote_sent:  'text-sky-300 bg-sky-500/10 border-sky-500/30',
  link_sent:   'text-teal-300 bg-teal-500/10 border-teal-500/30',
  converted:   'text-fuchsia-300 bg-fuchsia-500/10 border-fuchsia-500/30',
  paid:        'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
}
const STATUS_LABELS = {
  new: 'New',
  approved: 'Approved',
  rejected: 'Rejected',
  quote_sent: 'Quote Sent',
  link_sent: 'Link Sent',
  converted: 'Converted',
  paid: 'Paid',
}

export default function MockupsClient({ initial }) {
  const [mockups, setMockups] = useState(initial)
  const [modal, setModal] = useState(null) // { kind, mockup }
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const refresh = async () => {
    const r = await fetch('/api/admin/custom-mockups', { cache: 'no-store' })
    if (r.ok) { const j = await r.json(); setMockups(j.mockups || []) }
  }

  const notify = (type, text) => {
    setFeedback({ type, text })
    setTimeout(() => setFeedback(null), 5000)
  }

  // Filter out archived rejected ones by default? For now show everything so admin can see history.
  const visible = mockups

  return (
    <div>
      <div className="mb-6 flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Custom Mockups</div>
          <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">{visible.length} submission{visible.length !== 1 ? 's' : ''}</h1>
          <p className="text-white/50 text-sm mt-1">Review mockups. Send a quote, send a direct payment link, convert to an order, or reject.</p>
        </div>
        <ResetTableMenu
          collection="custom_mockups"
          label="Reset Mockups"
          onDone={(res) => { notify('ok', `Deleted ${res.deleted} mockup${res.deleted===1?'':'s'}.`); refresh() }}
        />
      </div>

      {feedback && (
        <div className={`mb-4 rounded-xl p-3 text-sm ${feedback.type==='ok'?'text-teal-300 bg-teal-500/5 border border-teal-500/30':'text-red-300 bg-red-500/5 border border-red-500/30'}`}>
          {feedback.text}
        </div>
      )}

      {visible.length === 0 ? (
        <div className="nz-card p-10 text-center text-white/40">No custom mockups yet.</div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {visible.map(m => {
            const status = m.status || 'new'
            const disabled = status === 'converted' || status === 'paid'
            return (
              <div key={m.id} className="nz-card overflow-hidden">
                <div className="relative bg-black/40">
                  {m.imageDataUrl && <img src={m.imageDataUrl} alt="mockup" className="w-full max-h-72 object-contain"/>}
                  <span className={`absolute top-2 right-2 text-[10px] px-2 py-0.5 rounded-full border ${STATUS_STYLES[status] || STATUS_STYLES.new}`}>
                    {STATUS_LABELS[status] || status}
                  </span>
                </div>
                <div className="p-4">
                  <div className="flex items-center gap-2"><User className="w-3.5 h-3.5 text-white/40"/><div className="font-medium text-sm truncate">{m.customerName || 'Guest'}</div></div>
                  <div className="text-xs text-white/60 inline-flex items-center gap-1 mt-1 truncate"><Mail className="w-3 h-3"/>{m.customerEmail || '—'}</div>
                  {m.customerPhone && <div className="text-xs text-white/60 inline-flex items-center gap-1 mt-1"><Phone className="w-3 h-3"/>{m.customerPhone}</div>}
                  <div className="text-xs text-white/60 mt-2 inline-flex items-center gap-1"><Package className="w-3 h-3"/>{m.productId} · {m.colorId} · qty {m.quantity}</div>
                  {m.note && <div className="text-xs text-white/60 mt-1 italic">&ldquo;{m.note}&rdquo;</div>}
                  {m.quotedPrice > 0 && <div className="text-sm nz-orange-text font-semibold mt-2">${Number(m.quotedPrice).toFixed(2)}</div>}
                  <div className="text-[10px] text-white/40 mt-1">{new Date(m.createdAt).toLocaleString()}</div>

                  {/* Cross-refs */}
                  {(m.linkedQuoteCode || m.convertedOrderCode || m.paymentLink) && (
                    <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
                      {m.linkedQuoteCode && <a href={`/admin/quotes`} className="rounded-full border border-sky-500/30 bg-sky-500/10 text-sky-300 px-2 py-0.5">Quote {m.linkedQuoteCode}</a>}
                      {m.convertedOrderCode && <a href={`/admin/orders`} className="rounded-full border border-fuchsia-500/30 bg-fuchsia-500/10 text-fuchsia-300 px-2 py-0.5">Order {m.convertedOrderCode}</a>}
                      {m.paymentLink && <a href={m.paymentLink} target="_blank" rel="noopener noreferrer" className="rounded-full border border-teal-500/30 bg-teal-500/10 text-teal-300 px-2 py-0.5 inline-flex items-center gap-1"><ExternalLink className="w-3 h-3"/>Payment link</a>}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="mt-3 grid grid-cols-2 gap-1.5">
                    <button
                      disabled={disabled}
                      onClick={() => setModal({ kind: 'quote', mockup: m })}
                      className="nz-ghost-btn rounded-full px-2 py-1.5 text-[11px] inline-flex items-center justify-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-sky-500/10 hover:text-sky-300 hover:border-sky-500/30">
                      <FileText className="w-3 h-3"/>Send Quote
                    </button>
                    <button
                      disabled={disabled}
                      onClick={() => setModal({ kind: 'link', mockup: m })}
                      className="nz-orange-btn rounded-full px-2 py-1.5 text-[11px] inline-flex items-center justify-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed">
                      <DollarSign className="w-3 h-3"/>Send Order Link
                    </button>
                    <button
                      disabled={disabled}
                      onClick={() => setModal({ kind: 'convert', mockup: m })}
                      className="nz-ghost-btn rounded-full px-2 py-1.5 text-[11px] inline-flex items-center justify-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-fuchsia-500/10 hover:text-fuchsia-300 hover:border-fuchsia-500/30">
                      <ArrowRightCircle className="w-3 h-3"/>Convert to Order
                    </button>
                    <button
                      disabled={disabled || status === 'rejected'}
                      onClick={() => setModal({ kind: 'reject', mockup: m })}
                      className="nz-ghost-btn rounded-full px-2 py-1.5 text-[11px] inline-flex items-center justify-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-red-500/10 hover:text-red-300 hover:border-red-500/30">
                      <XCircle className="w-3 h-3"/>Reject
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {modal && (
        <ActionModal
          modal={modal}
          onClose={() => !busy && setModal(null)}
          setBusy={setBusy}
          busy={busy}
          notify={notify}
          onDone={async () => { await refresh(); setModal(null) }}
        />
      )}
    </div>
  )
}

function ActionModal({ modal, onClose, setBusy, busy, notify, onDone }) {
  const m = modal.mockup
  const kind = modal.kind

  // Send Quote state
  const [qPrice, setQPrice] = useState(Number(m.quotedPrice) || '')
  const [qNote, setQNote] = useState(m.adminNotes || '')
  const [qExpires, setQExpires] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() + 14)
    return d.toISOString().slice(0, 10)
  })

  // Send Order Link state
  const [lPrice, setLPrice] = useState(Number(m.quotedPrice) || '')
  const [lNote, setLNote] = useState(m.adminNotes || '')

  // Convert state
  const [cPrice, setCPrice] = useState(Number(m.quotedPrice) || '')
  const [cQty, setCQty] = useState(Number(m.quantity) || 1)
  const [cMethod, setCMethod] = useState('pickup')
  const [cPayStatus, setCPayStatus] = useState('unpaid')

  // Reject state
  const [rReason, setRReason] = useState('')

  const submitQuote = async () => {
    if (!qPrice || Number(qPrice) <= 0) { notify('error', 'Enter a valid price.'); return }
    if (!m.customerEmail) { notify('error', 'Mockup has no customer email.'); return }
    setBusy(true)
    try {
      const price = Number(qPrice)
      const qty = Number(m.quantity) || 1
      const subtotal = +(price * qty).toFixed(2)
      const items = [{
        name: `Custom ${m.productId || 'product'}${m.colorId ? ' · ' + m.colorId : ''}`,
        qty, price, printNotes: m.note || null,
      }]
      const attachments = (m.imageDataUrl && m.imageDataUrl.startsWith('http')) ? [{ url: m.imageDataUrl, filename: 'mockup.png', mime: 'image/png' }] : []
      const r = await fetch('/api/admin/quotes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: m.customerName || 'Customer',
          customerEmail: m.customerEmail,
          customerPhone: m.customerPhone || null,
          items,
          totals: { subtotal, discount: 0, tax: 0, shipping: 0, fees: 0, total: subtotal, autoTotal: subtotal },
          expiresAt: qExpires ? new Date(qExpires + 'T23:59:59').toISOString() : null,
          note: qNote || null,
          attachments,
          sendNow: true,
        }),
      })
      const j = await r.json()
      if (!r.ok) { notify('error', j.error || 'Failed to create quote'); setBusy(false); return }
      // Link back to the mockup
      await fetch(`/api/admin/custom-mockups/${m.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'quote_sent', quotedPrice: price, adminNotes: qNote, linkedQuoteId: j.quoteId, linkedQuoteCode: j.quoteCode }),
      })
      notify('ok', `Quote ${j.quoteCode} emailed to ${m.customerEmail}.`)
      await onDone()
    } catch { notify('error', 'Network error') }
    setBusy(false)
  }

  const submitLink = async () => {
    if (!lPrice || Number(lPrice) <= 0) { notify('error', 'Enter a valid price.'); return }
    setBusy(true)
    try {
      // Save price + notes first, then trigger send-payment-link
      await fetch(`/api/admin/custom-mockups/${m.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quotedPrice: Number(lPrice), adminNotes: lNote, status: 'approved' }),
      })
      const r = await fetch(`/api/admin/custom-mockups/${m.id}/send-payment-link`, { method: 'POST' })
      const j = await r.json()
      if (!r.ok) { notify('error', j.error || 'Failed to send link'); setBusy(false); return }
      notify('ok', `Payment link emailed to ${m.customerEmail}.`)
      await onDone()
    } catch { notify('error', 'Network error') }
    setBusy(false)
  }

  const submitConvert = async () => {
    if (!cPrice || Number(cPrice) <= 0) { notify('error', 'Enter a valid unit price.'); return }
    setBusy(true)
    try {
      // Persist final price + quantity on mockup so the convert endpoint uses fresh data.
      await fetch(`/api/admin/custom-mockups/${m.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quotedPrice: Number(cPrice) }),
      })
      const r = await fetch(`/api/admin/custom-mockups/${m.id}/convert-to-order`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quantity: Number(cQty), method: cMethod, paymentStatus: cPayStatus }),
      })
      const j = await r.json()
      if (!r.ok) { notify('error', j.error || 'Convert failed'); setBusy(false); return }
      notify('ok', j.alreadyConverted ? `Already converted (${j.orderCode}).` : `Order ${j.orderCode} created.`)
      await onDone()
    } catch { notify('error', 'Network error') }
    setBusy(false)
  }

  const submitReject = async () => {
    setBusy(true)
    try {
      const r = await fetch(`/api/admin/custom-mockups/${m.id}/reject`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: rReason }),
      })
      if (!r.ok) { const j = await r.json().catch(()=>({})); notify('error', j.error || 'Reject failed'); setBusy(false); return }
      notify('ok', 'Mockup rejected.')
      await onDone()
    } catch { notify('error', 'Network error') }
    setBusy(false)
  }

  return (
    <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className="nz-card max-w-lg w-full p-5 relative overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="absolute -top-24 -right-24 w-64 h-64 rounded-full pointer-events-none" style={{ background: 'radial-gradient(circle,#7A102855,transparent 70%)' }}/>
        <div className="relative">
          <div className="flex items-center justify-between mb-3">
            <div>
              <div className="text-xs uppercase tracking-widest text-[#A52443]">
                {kind === 'quote'   && 'Send Quote'}
                {kind === 'link'    && 'Send Order Link'}
                {kind === 'convert' && 'Convert to Order'}
                {kind === 'reject'  && 'Reject Mockup'}
              </div>
              <div className="text-sm truncate max-w-xs">{m.customerName || 'Guest'} · {m.customerEmail || '—'}</div>
            </div>
            <button onClick={onClose} className="text-white/60 hover:text-white"><X className="w-5 h-5"/></button>
          </div>

          {m.imageDataUrl && <img src={m.imageDataUrl} alt="" className="w-full max-h-40 object-contain rounded-lg bg-black/40 mb-3"/>}

          {/* SEND QUOTE */}
          {kind === 'quote' && (
            <>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Unit price (USD)</div>
              <input type="number" min="1" step="0.01" value={qPrice} onChange={e=>setQPrice(e.target.value)} placeholder="e.g. 45.00" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443] mb-3"/>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Expires</div>
              <input type="date" value={qExpires} onChange={e=>setQExpires(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443] mb-3"/>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Note (optional)</div>
              <textarea value={qNote} onChange={e=>setQNote(e.target.value)} rows={3} placeholder="Includes pickup. 5–7 day turnaround." className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443] mb-3"/>
              <p className="text-[11px] text-white/50 mb-3">Creates a formal quote with a public link. Customer can accept &amp; pay from the quote page.</p>
              <button disabled={busy} onClick={submitQuote} className="w-full nz-orange-btn py-2.5 rounded-full text-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                {busy ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Sending…</> : <><Send className="w-3.5 h-3.5"/>Create &amp; email quote</>}
              </button>
            </>
          )}

          {/* SEND ORDER LINK */}
          {kind === 'link' && (
            <>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Quoted price (USD)</div>
              <input type="number" min="1" step="0.01" value={lPrice} onChange={e=>setLPrice(e.target.value)} placeholder="e.g. 45.00" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443] mb-3"/>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Note to customer (optional)</div>
              <textarea value={lNote} onChange={e=>setLNote(e.target.value)} rows={3} placeholder="Includes shipping." className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443] mb-3"/>
              <p className="text-[11px] text-white/50 mb-3">Emails the customer a direct Stripe checkout link for immediate payment.</p>
              <button disabled={busy} onClick={submitLink} className="w-full nz-orange-btn py-2.5 rounded-full text-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                {busy ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Sending…</> : <><Send className="w-3.5 h-3.5"/>Save &amp; send payment link</>}
              </button>
            </>
          )}

          {/* CONVERT */}
          {kind === 'convert' && (
            <>
              <div className="rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/5 p-3 mb-3 text-[12px] text-fuchsia-100/90 inline-flex gap-2 items-start">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0"/>
                <span>This creates a full order (visible in <b>Orders</b> &amp; Dashboard stats). Use for verbal / offline agreements or Instagram deals.</span>
              </div>
              <div className="grid grid-cols-2 gap-2 mb-3">
                <div>
                  <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Unit price</div>
                  <input type="number" min="1" step="0.01" value={cPrice} onChange={e=>setCPrice(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Quantity</div>
                  <input type="number" min="1" step="1" value={cQty} onChange={e=>setCQty(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 mb-3">
                <div>
                  <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Delivery</div>
                  <select value={cMethod} onChange={e=>setCMethod(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]">
                    <option value="pickup">Pickup</option>
                    <option value="ship">Ship</option>
                  </select>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Payment</div>
                  <select value={cPayStatus} onChange={e=>setCPayStatus(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]">
                    <option value="unpaid">Unpaid</option>
                    <option value="paid">Paid (offline)</option>
                    <option value="partial">Partial</option>
                  </select>
                </div>
              </div>
              <div className="text-[11px] text-white/60 mb-3">
                Total: <span className="text-white font-semibold">${((Number(cPrice) || 0) * (Number(cQty) || 1)).toFixed(2)}</span>
              </div>
              <button disabled={busy} onClick={submitConvert} className="w-full nz-orange-btn py-2.5 rounded-full text-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                {busy ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Converting…</> : <><ArrowRightCircle className="w-3.5 h-3.5"/>Create order</>}
              </button>
            </>
          )}

          {/* REJECT */}
          {kind === 'reject' && (
            <>
              <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 mb-3 text-[12px] text-red-200 inline-flex gap-2 items-start">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0"/>
                <span>The mockup will be marked as rejected and archived. This can be reversed by editing the status.</span>
              </div>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Reason (internal note, optional)</div>
              <textarea value={rReason} onChange={e=>setRReason(e.target.value)} rows={3} placeholder="Duplicate submission / copyright / etc." className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-red-500/40 mb-3"/>
              <button disabled={busy} onClick={submitReject} className="w-full py-2.5 rounded-full text-sm inline-flex items-center justify-center gap-1.5 bg-red-500/15 border border-red-500/40 text-red-200 hover:bg-red-500/25 disabled:opacity-60">
                {busy ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Rejecting…</> : <><XCircle className="w-3.5 h-3.5"/>Reject mockup</>}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
