'use client'
import React, { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { Search, Filter, X, User, Mail, Phone, CreditCard, DollarSign, Package, ChevronRight, Copy, ExternalLink, Loader2, Check, FileText, Send, Repeat, RefreshCw, ArrowRightCircle, Trash2, MoreVertical, Plus, PlusCircle } from 'lucide-react'
import ProductMockup from '@/components/nz/product-mockup'
import ResetTableMenu from '@/components/nz/reset-table-menu'

const STATUS_STYLES = {
  pending_payment:          'text-yellow-300 bg-yellow-500/10 border-yellow-500/30',
  pending_verification:     'text-orange-300 bg-orange-500/10 border-orange-500/30',
  pending_admin_approval:   'text-fuchsia-300 bg-fuchsia-500/10 border-fuchsia-500/30',
  approved_awaiting_payment:'text-teal-300 bg-teal-500/10 border-teal-500/30',
  paid:                 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  in_production:        'text-blue-300 bg-blue-500/10 border-blue-500/30',
  ready_for_pickup:     'text-purple-300 bg-purple-500/10 border-purple-500/30',
  shipped:              'text-cyan-300 bg-cyan-500/10 border-cyan-500/30',
  completed:            'text-white/80 bg-white/10 border-white/20',
  cancelled:            'text-red-300 bg-red-500/10 border-red-500/30',
  refunded:             'text-pink-300 bg-pink-500/10 border-pink-500/30',
}
const STATUSES = ['pending_payment','pending_verification','pending_admin_approval','approved_awaiting_payment','paid','in_production','ready_for_pickup','shipped','completed','cancelled','refunded']

const QUOTE_STATUSES = ['draft','sent','viewed','link_sent','accepted','declined','paid','converted','expired','cancelled']
const QUOTE_STATUS_STYLES = {
  draft:      'text-white/70 bg-white/10 border-white/20',
  sent:       'text-sky-300 bg-sky-500/10 border-sky-500/30',
  viewed:     'text-indigo-300 bg-indigo-500/10 border-indigo-500/30',
  link_sent:  'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  accepted:   'text-teal-300 bg-teal-500/10 border-teal-500/30',
  declined:   'text-red-300 bg-red-500/10 border-red-500/30',
  paid:       'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  converted:  'text-fuchsia-300 bg-fuchsia-500/10 border-fuchsia-500/30',
  expired:    'text-white/50 bg-white/5 border-white/10',
  cancelled:  'text-red-300 bg-red-500/10 border-red-500/30',
}

function OrderPreview({ item, side = 'front' }) {
  const useLayers = side === 'back' ? (item.backLayers || []) : (item.frontLayers || item.layers || [])
  return (
    <div className="w-20 h-20 rounded-lg bg-black/30 border border-white/10 overflow-hidden flex-shrink-0">
      <ProductMockup productId={item.productId} color={item.colorHex} view={side} showPrintArea={false}>
        {useLayers.map(l => {
          // Match the studio's SHIRT_W=500, SHIRT_H=620 coordinate mapping so the preview matches what the customer saw.
          const SHIRT_W = 500, SHIRT_H = 620
          const printAreaMin = Math.min(170, 220) // t-shirt print-area smallest dim, matches lib/pricing default
          const maxDim = printAreaMin * l.scale
          const aspect = (l.width || 1) / (l.height || 1)
          const w = aspect >= 1 ? maxDim : maxDim * aspect
          const h = aspect >= 1 ? maxDim / aspect : maxDim
          const cx = SHIRT_W * (l.x ?? 0.5)
          const cy = SHIRT_H * (l.y ?? 0.5)
          return (
            <image key={l.id} href={l.dataUrl} x={cx - w/2} y={cy - h/2} width={w} height={h}
              transform={`rotate(${l.rotation || 0} ${cx} ${cy})`}
              preserveAspectRatio="xMidYMid meet"
            />
          )
        })}
      </ProductMockup>
    </div>
  )
}

// Small helper for downloadable buttons.
function DownloadPill({ href, filename, label, small }) {
  return (
    <a href={href} download={filename} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 rounded-full border border-[#A52443]/40 bg-[#7A1028]/15 hover:bg-[#7A1028]/30 text-[#A52443] hover:text-white transition ${small ? 'px-2 py-0.5 text-[10px]' : 'px-3 py-1 text-[11px]'}`}>
      ↓ {label}
    </a>
  )
}

export default function OrdersClient({ initialOrders, initialQuotes = [] }) {
  const [tab, setTab] = useState('orders') // 'orders' | 'quotes'
  const [orders, setOrders] = useState(initialOrders)
  const [quotes, setQuotes] = useState(initialQuotes)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [openId, setOpenId] = useState(null)
  const [openQuote, setOpenQuote] = useState(null)
  const [showManual, setShowManual] = useState(false)
  const searchParams = useSearchParams()

  useEffect(() => { const q = searchParams.get('open'); if (q) setOpenId(q); const t = searchParams.get('tab'); if (t === 'quotes') setTab('quotes') }, [searchParams])

  const filtered = useMemo(() => orders.filter(o => {
    if (filter !== 'all' && o.status !== filter) return false
    if (!query) return true
    const q = query.toLowerCase()
    return (o.code||'').toLowerCase().includes(q) || (o.contact?.name||'').toLowerCase().includes(q) || (o.contact?.email||'').toLowerCase().includes(q)
  }), [orders, filter, query])

  const open = orders.find(o => o.id === openId) || null

  const setStatus = async (id, status) => {
    const r = await fetch(`/api/admin/orders/${id}`, { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ status }) })
    if (r.ok) {
      setOrders(prev => prev.map(o => o.id === id ? { ...o, status } : o))
    }
  }
  // Delete a single order (with confirmation)
  const deleteOrder = async (id, code) => {
    if (!confirm(`Are you sure you want to permanently delete Order ${code || '#' + id}? This cannot be undone.`)) return
    const r = await fetch(`/api/admin/orders/${id}`, { method: 'DELETE' })
    if (r.ok) {
      setOrders(prev => prev.filter(o => o.id !== id))
      setOpenId(null)
      alert(`Order ${code || id} deleted.`)
    } else {
      const j = await r.json().catch(() => ({}))
      alert(`Delete failed: ${j.error || 'unknown error'}`)
    }
  }
  // Send a review-request email for this order (uses the existing review email template)
  const [reviewSending, setReviewSending] = useState(null) // orderId while a request is in flight
  const sendReview = async (id) => {
    if (reviewSending) return
    if (!confirm('Send the review-request email to this customer now?')) return
    setReviewSending(id)
    try {
      const r = await fetch(`/api/admin/orders/${id}/send-review-request`, { method: 'POST' })
      const j = await r.json().catch(() => ({}))
      if (r.ok && j.ok) alert('Review request sent successfully.')
      else alert(`Failed to send review request: ${j.error || 'unknown error'}`)
    } catch (e) {
      alert(`Network error: ${e?.message || 'unknown'}`)
    } finally {
      setReviewSending(null)
    }
  }
  // Phase 5B — refetch an order (used by ShippingPanel after label actions)
  const reload = async () => {
    if (!openId) return
    try {
      const r = await fetch(`/api/admin/orders/${openId}`, { credentials: 'include', cache: 'no-store' })
      if (r.ok) {
        const fresh = await r.json()
        setOrders(prev => prev.map(o => o.id === openId ? { ...o, ...fresh } : o))
      }
    } catch (_e) { /* silent */ }
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Orders</div>
          <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">{tab === 'orders' ? `${orders.length} order${orders.length!==1?'s':''}` : `${quotes.length} customer quote${quotes.length!==1?'s':''}`}</h1>
        </div>
        <div className="flex gap-2 flex-wrap">
          {tab === 'orders' && (
            <button onClick={()=>setShowManual(true)} className="nz-orange-btn px-4 py-2.5 rounded-full inline-flex items-center gap-1.5 text-sm">
              <PlusCircle className="w-4 h-4"/>Add Manual Order
            </button>
          )}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
            <input placeholder={tab === 'orders' ? 'Search code, name, email' : 'Search quote code, name, email, phone'} value={query} onChange={e=>setQuery(e.target.value)} className="pl-9 pr-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-sm outline-none focus:border-[#A52443] w-64"/>
          </div>
          <select value={filter} onChange={e=>setFilter(e.target.value)} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]">
            <option value="all">All status</option>
            {(tab === 'orders' ? STATUSES : QUOTE_STATUSES).map(s => (<option key={s} value={s}>{s.replace(/_/g,' ')}</option>))}
          </select>
          <ResetTableMenu
            collection={tab === 'orders' ? 'orders' : 'quotes'}
            label={tab === 'orders' ? 'Reset Orders' : 'Reset Quotes'}
            onDone={() => { window.location.reload() }}
          />
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-4 inline-flex items-center gap-1 p-1 rounded-full bg-white/[0.04] border border-white/10">
        <button
          onClick={()=>{ setTab('orders'); setFilter('all') }}
          className={`px-4 py-1.5 rounded-full text-xs font-semibold tracking-widest uppercase transition ${tab==='orders' ? 'bg-[#7A1028] text-white shadow' : 'text-white/60 hover:text-white'}`}
        >
          Orders · {orders.length}
        </button>
        <button
          onClick={()=>{ setTab('quotes'); setFilter('all') }}
          className={`px-4 py-1.5 rounded-full text-xs font-semibold tracking-widest uppercase transition ${tab==='quotes' ? 'bg-[#7A1028] text-white shadow' : 'text-white/60 hover:text-white'}`}
        >
          Customer Quotes · {quotes.length}
        </button>
      </div>

      {tab === 'quotes' ? (
        <QuotesTab quotes={quotes} setQuotes={setQuotes} query={query} filter={filter} openQuote={openQuote} setOpenQuote={setOpenQuote}/>
      ) : (
      <>

      <div className="nz-card overflow-hidden">
        <div className="grid grid-cols-12 gap-3 px-5 py-3 text-[10px] uppercase tracking-widest text-white/50 border-b border-white/5">
          <div className="col-span-3">Order</div>
          <div className="col-span-3">Customer</div>
          <div className="col-span-2">Method</div>
          <div className="col-span-2">Total</div>
          <div className="col-span-2">Status</div>
        </div>
        {filtered.length === 0 ? (
          <div className="px-5 py-10 text-center text-white/40 text-sm">No orders match your filters.</div>
        ) : filtered.map(o => (
          <button key={o.id} onClick={()=>setOpenId(o.id)} className="w-full grid grid-cols-12 gap-3 px-5 py-3.5 border-b border-white/5 hover:bg-white/[0.04] text-left">
            <div className="col-span-3 min-w-0">
              <div className="font-semibold truncate">{o.code}</div>
              <div className="text-xs text-white/50">{new Date(o.createdAt).toLocaleString()}</div>
            </div>
            <div className="col-span-3 min-w-0">
              <div className="truncate">{o.contact?.name || '—'}</div>
              <div className="text-xs text-white/50 truncate">{o.contact?.email}</div>
            </div>
            <div className="col-span-2 text-sm text-white/70 uppercase text-xs">{o.method}</div>
            <div className="col-span-2 font-semibold">${(o.totals?.total||0).toFixed(2)}</div>
            <div className="col-span-2 flex items-center justify-between">
              <span className={`text-[10px] px-2 py-0.5 rounded-full border ${STATUS_STYLES[o.status]||'text-white/70 bg-white/10 border-white/20'}`}>{(o.status||'').replace('_',' ')}</span>
              <ChevronRight className="w-4 h-4 text-white/30"/>
            </div>
          </button>
        ))}
      </div>
      </>
      )}

      <AnimatePresence>
        {open && (
          <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4" onClick={()=>setOpenId(null)}>
            <motion.div initial={{scale:0.95, y:20, opacity:0}} animate={{scale:1, y:0, opacity:1}} exit={{scale:0.95, opacity:0}} className="nz-card max-w-3xl w-full max-h-[90vh] overflow-y-auto" onClick={e=>e.stopPropagation()}>
              <div className="sticky top-0 nz-glass px-6 py-4 flex items-center justify-between border-b border-white/5 z-10">
                <div>
                  <div className="text-xs text-white/50">Order</div>
                  <div className="text-2xl font-semibold nz-orange-text">{open.code}</div>
                </div>
                <button onClick={()=>setOpenId(null)}><X className="w-5 h-5"/></button>
              </div>
              <div className="p-6 space-y-6">
                {/* Custom Checkout Approval CTA */}
                {open.method === 'custom' && open.status === 'pending_admin_approval' && (
                  <div className="rounded-2xl p-5 border border-[#A52443]/40 relative overflow-hidden" style={{background:'linear-gradient(135deg,rgba(255,107,26,0.15),rgba(255,139,61,0.05))'}}>
                    <div className="absolute -top-16 -right-16 w-40 h-40 rounded-full" style={{background:'radial-gradient(circle,#7A102855,transparent 70%)'}}/>
                    <div className="relative">
                      <div className="text-xs uppercase tracking-widest text-[#A52443]">Custom Offer · Waiting on you</div>
                      <div className="mt-1 text-lg font-semibold">Customer proposed <span className="nz-orange-text">${(open.totals?.total||0).toFixed(2)}</span></div>
                      {open.notes && <div className="mt-1 text-sm text-white/70 italic">“{open.notes}”</div>}
                      <div className="mt-1 text-xs text-white/60">{open.customerEmail || open.contact?.email || '—'}</div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button onClick={()=>setStatus(open.id, 'approved_awaiting_payment')} className="nz-orange-btn px-5 py-2.5 rounded-full text-sm inline-flex items-center gap-1.5">
                          <Check className="w-4 h-4"/> Approve — Send to customer
                        </button>
                        <button onClick={()=>setStatus(open.id, 'cancelled')} className="nz-ghost-btn px-5 py-2.5 rounded-full text-sm inline-flex items-center gap-1.5 border border-red-500/30 text-red-300 hover:bg-red-500/10">
                          <X className="w-4 h-4"/> Reject
                        </button>
                      </div>
                      <div className="mt-2 text-[11px] text-white/50">Once approved, customer will see it under their account and can pay via Stripe / Venmo / Cash App / Zelle.</div>
                    </div>
                  </div>
                )}
                {open.method === 'custom' && open.status === 'approved_awaiting_payment' && (
                  <div className="rounded-2xl p-4 border border-teal-500/30 bg-teal-500/5 text-sm">
                    <div className="font-medium text-teal-300">Approved · Waiting on customer payment</div>
                    <div className="text-xs text-white/60 mt-1">Customer can log in at /account and complete payment for ${(open.totals?.total||0).toFixed(2)}.</div>
                  </div>
                )}
                {/* Status changer */}
                <div>
                  <div className="text-xs uppercase tracking-widest text-white/50 mb-2">Status</div>
                  <div className="flex flex-wrap gap-2">
                    {STATUSES.map(s => (
                      <button key={s} onClick={()=>setStatus(open.id, s)} className={`text-[11px] px-3 py-1.5 rounded-full border ${open.status===s ? STATUS_STYLES[s] : 'text-white/50 border-white/10 hover:border-white/30 hover:text-white'}`}>
                        {s.replace('_',' ')}
                      </button>
                    ))}
                  </div>
                  {/* Order-level admin actions (Send Review + Delete) */}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => sendReview(open.id)}
                      disabled={reviewSending === open.id}
                      className="nz-ghost-btn rounded-full px-4 py-2 text-[11px] inline-flex items-center gap-1.5 border-blue-500/30 text-blue-300 hover:bg-blue-500/10 disabled:opacity-50"
                      title="Send the review-request email to this customer"
                    >
                      <Mail className="w-3.5 h-3.5"/>
                      {reviewSending === open.id ? 'Sending…' : 'Send Review Request'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteOrder(open.id, open.code)}
                      className="nz-ghost-btn rounded-full px-4 py-2 text-[11px] inline-flex items-center gap-1.5 border-red-500/30 text-red-300 hover:bg-red-500/10"
                      title="Permanently delete this order"
                    >
                      <Trash2 className="w-3.5 h-3.5"/>Delete Order
                    </button>
                  </div>
                </div>

                {/* Contact + payment */}
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="nz-glass rounded-xl p-4">
                    <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Customer</div>
                    <div className="space-y-1.5 text-sm">
                      <div className="flex items-center gap-2"><User className="w-3.5 h-3.5 text-white/40"/>{open.contact?.name || '—'}</div>
                      <div className="flex items-center gap-2"><Mail className="w-3.5 h-3.5 text-white/40"/>{open.contact?.email || '—'}</div>
                      <div className="flex items-center gap-2"><Phone className="w-3.5 h-3.5 text-white/40"/>{open.contact?.phone || '—'}</div>
                    </div>
                  </div>
                  <div className="nz-glass rounded-xl p-4">
                    <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Payment</div>
                    <div className="space-y-1.5 text-sm">
                      <div className="flex items-center gap-2"><CreditCard className="w-3.5 h-3.5 text-white/40"/>Method: <span className="uppercase">{open.method}</span></div>
                      {open.method !== 'stripe' && open.confirmationCode && (
                        <div className="flex items-center gap-2">Confirmation: <code className="bg-black/40 px-2 py-0.5 rounded">{open.confirmationCode}</code></div>
                      )}
                      {open.stripeSessionId && (
                        <div className="text-xs text-white/50 truncate">Session: <code>{open.stripeSessionId}</code></div>
                      )}
                      <div className="flex items-center gap-2"><DollarSign className="w-3.5 h-3.5 text-white/40"/>Total <b>${(open.totals?.total||0).toFixed(2)}</b></div>
                    </div>
                  </div>
                </div>

                {/* Delivery — shipping address AND / OR local pickup preference */}
                {(open.delivery?.needsShipping || open.delivery?.needsPickup) && (
                  <div className="grid md:grid-cols-2 gap-4">
                    {open.delivery?.needsShipping && (
                      <div className="nz-glass rounded-xl p-4">
                        <div className="text-xs uppercase tracking-widest text-white/50 mb-3 inline-flex items-center gap-1.5">📦 Shipping address</div>
                        {open.delivery.shippingAddress ? (
                          <div className="text-sm text-white/85 space-y-0.5">
                            <div>{open.contact?.name}</div>
                            <div>{open.delivery.shippingAddress.line1}</div>
                            {open.delivery.shippingAddress.line2 && <div>{open.delivery.shippingAddress.line2}</div>}
                            <div>{open.delivery.shippingAddress.city}, {open.delivery.shippingAddress.state} {open.delivery.shippingAddress.zip}</div>
                          </div>
                        ) : (
                          <div className="text-xs text-white/50">Address on file was not captured.</div>
                        )}
                        <div className="mt-3 text-[11px] text-white/60">
                          Ships from {open.delivery.shippingAddress ? 'St. Louis, MO 63125' : ''} · Calculated shipping <span className="text-[#A52443] font-semibold">${(open.totals?.shipping || 0).toFixed(2)}</span>
                        </div>
                      </div>
                    )}
                    {open.delivery?.needsPickup && (
                      <div className="nz-glass rounded-xl p-4">
                        <div className="text-xs uppercase tracking-widest text-white/50 mb-3 inline-flex items-center gap-1.5">📍 Local pickup</div>
                        <div className="text-sm text-white/85">
                          Method: <span className="font-semibold uppercase">{open.delivery.pickupMethod === 'meetup' ? 'Meet Up' : 'Porch Pickup'}</span>
                        </div>
                        {open.delivery.pickupNote && (
                          <div className="mt-2 text-xs text-white/70 italic border-t border-white/5 pt-2">Note: {open.delivery.pickupNote}</div>
                        )}
                      </div>
                    )}

                    {/* Phase 5B — EasyPost shipping panel */}
                    {open.deliveryMethod === 'shipping' && (
                      <ShippingPanel order={open} onChange={reload}/>
                    )}
                    {open.deliveryMethod === 'local_pickup' && (
                      <div className="nz-glass rounded-xl p-4 text-xs text-white/70 border border-white/10">
                        <span className="text-[10px] uppercase tracking-widest text-[#A52443] font-semibold">Local Pickup</span>
                        <div className="mt-1">No shipping label needed for this order.</div>
                      </div>
                    )}
                  </div>
                )}

                {/* Items */}
                <div>
                  <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Items</div>
                  <div className="space-y-3">
                    {open.items?.map((it,i) => {
                      const fLayers = it.frontLayers || (it.mockupMethod === 'upload' ? [] : (it.layers || []))
                      const bLayers = it.backLayers || []
                      const hasStudio = fLayers.length > 0 || bLayers.length > 0
                      // Multi-file uploaded mockups (Social Media Order or plain upload). Fall back to legacy single-file.
                      const uploadedMockups = it.uploadedMockups && it.uploadedMockups.length > 0
                        ? it.uploadedMockups
                        : (it.uploadedMockup ? [it.uploadedMockup] : [])
                      const hasUpload = uploadedMockups.length > 0
                      const isSocial = !!it.socialMediaOrder || it.mockupMethod === 'social'
                      // Prefer new URL fields; fall back to legacy dataUrl fields for older cart items.
                      const frontMockup = it.studioFrontMockupUrl || it.studioFrontMockup || null
                      const backMockup  = it.studioBackMockupUrl  || it.studioBackMockup  || null
                      const hdHrefFor = (l) => l.originalUrl || l.originalDataUrl || l.dataUrl
                      return (
                      <div key={i} className="p-3 rounded-xl bg-white/[0.03] border border-white/5 space-y-3">
                        <div className="flex gap-3">
                          <OrderPreview item={it} side="front"/>
                          <div className="flex-1 min-w-0">
                            <div className="font-medium flex items-center gap-2">
                              {it.productName}
                              {(it.productId === 'transfer' || it.productId === 'transfer-gang') && (
                                <span className="text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-[#A52443]/25 text-[#A52443] font-semibold">
                                  {it.productId === 'transfer-gang' ? 'Gang Sheet' : 'DTF Transfer'}
                                </span>
                              )}
                              {isSocial && <span className="text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-[#A52443]/30 text-[#A52443] font-semibold">Social Media</span>}
                            </div>
                            <div className="text-xs text-white/60 mt-0.5">{it.colorName} · {it.size} · {it.location} · Qty {it.quantity}</div>
                            <div className="text-xs text-white/50">{it.rush?'Rush':'Standard'} · {it.pickup?'Local pickup':'Ship'} · <span className="text-[#A52443]">
                              {isSocial ? 'Social Media Order' : (hasStudio && hasUpload ? 'Studio + Customer Mockup' : hasUpload ? 'Customer Mockup' : 'Design Studio')}
                            </span></div>
                          </div>
                          <div className="text-right text-sm">
                            <div className="font-semibold">${(it.quote?.total||0).toFixed(2)}</div>
                            <div className="text-xs text-white/50">${(it.quote?.unitPrice||0).toFixed(2)} ea</div>
                          </div>
                        </div>

                        {/* ---------- STUDIO MOCKUP SCREENSHOTS (Front + Back) ---------- */}
                        {hasStudio && (
                          <div className="grid grid-cols-2 gap-2">
                            {/* FRONT mockup + originals */}
                            <div className="rounded-lg border border-white/10 bg-black/20 p-2">
                              <div className="flex items-center justify-between mb-1.5">
                                <div className="text-[10px] uppercase tracking-widest text-[#A52443] font-semibold">Studio · Front</div>
                                {frontMockup && (
                                  <DownloadPill href={frontMockup} filename={`${open.code}_${i+1}_front_mockup.jpg`} label="Mockup" small/>
                                )}
                              </div>
                              {frontMockup ? (
                                <a href={frontMockup} target="_blank" rel="noopener noreferrer" className="block">
                                  <img src={frontMockup} alt="Studio front mockup" className="w-full aspect-[500/620] object-contain rounded bg-black/40 hover:opacity-90 transition"/>
                                </a>
                              ) : (
                                <div className="w-full aspect-[500/620]"><OrderPreview item={it} side="front"/></div>
                              )}
                              {fLayers.length > 0 && (
                                <div className="mt-2">
                                  <div className="text-[9px] uppercase text-white/40 mb-1">Original HD front designs ({fLayers.length})</div>
                                  <div className="flex gap-1.5 flex-wrap">
                                    {fLayers.map(l => (
                                      <a key={l.id} href={hdHrefFor(l)} download={l.name} target="_blank" rel="noopener noreferrer" title={`Download HD original — ${l.name}${l.originalBytes ? ` (${Math.round(l.originalBytes/1024)} KB)` : ''}`} className="w-12 h-12 rounded border border-white/10 bg-white/5 overflow-hidden hover:border-[#A52443] relative group">
                                        <img src={l.dataUrl} className="w-full h-full object-contain"/>
                                        <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-[9px] text-white">HD ↓</div>
                                      </a>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* BACK mockup + originals */}
                            <div className="rounded-lg border border-white/10 bg-black/20 p-2">
                              <div className="flex items-center justify-between mb-1.5">
                                <div className="text-[10px] uppercase tracking-widest text-[#A52443] font-semibold">Studio · Back</div>
                                {backMockup && (
                                  <DownloadPill href={backMockup} filename={`${open.code}_${i+1}_back_mockup.jpg`} label="Mockup" small/>
                                )}
                              </div>
                              {backMockup ? (
                                <a href={backMockup} target="_blank" rel="noopener noreferrer" className="block">
                                  <img src={backMockup} alt="Studio back mockup" className="w-full aspect-[500/620] object-contain rounded bg-black/40 hover:opacity-90 transition"/>
                                </a>
                              ) : bLayers.length > 0 ? (
                                <div className="w-full aspect-[500/620]"><OrderPreview item={it} side="back"/></div>
                              ) : (
                                <div className="w-full aspect-[500/620] rounded bg-black/40 flex items-center justify-center text-[10px] text-white/30 italic">Blank back</div>
                              )}
                              {bLayers.length > 0 && (
                                <div className="mt-2">
                                  <div className="text-[9px] uppercase text-white/40 mb-1">Original HD back designs ({bLayers.length})</div>
                                  <div className="flex gap-1.5 flex-wrap">
                                    {bLayers.map(l => (
                                      <a key={l.id} href={hdHrefFor(l)} download={l.name} target="_blank" rel="noopener noreferrer" title={`Download HD original — ${l.name}${l.originalBytes ? ` (${Math.round(l.originalBytes/1024)} KB)` : ''}`} className="w-12 h-12 rounded border border-white/10 bg-white/5 overflow-hidden hover:border-[#A52443] relative group">
                                        <img src={l.dataUrl} className="w-full h-full object-contain"/>
                                        <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-[9px] text-white">HD ↓</div>
                                      </a>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* ---------- CUSTOMER-UPLOADED MOCKUP FILE(S) ---------- */}
                        {hasUpload && (
                          <div className="rounded-lg border border-[#7A1028]/40 bg-[#7A1028]/10 p-3 space-y-2">
                            <div className="flex items-center justify-between">
                              <div className="text-[10px] uppercase tracking-widest text-[#A52443] font-semibold">
                                {isSocial ? 'Social Media Order · Uploaded files' : 'Customer Upload'} ({uploadedMockups.length})
                              </div>
                            </div>
                            {uploadedMockups.map((m, idx) => (
                              <div key={idx} className="rounded-md border border-white/5 bg-black/20 p-2.5">
                                <div className="flex items-start gap-3">
                                  {m.mime?.startsWith('image/') ? (
                                    <a href={m.url} target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
                                      <img src={m.url} className="w-16 h-16 rounded object-contain bg-black/40 hover:opacity-90 transition" alt=""/>
                                    </a>
                                  ) : (
                                    <a href={m.url} target="_blank" rel="noopener noreferrer" className="flex-shrink-0 w-16 h-16 rounded bg-[#7A1028]/25 flex items-center justify-center text-[#A52443] text-xs font-semibold hover:bg-[#7A1028]/40">PDF</a>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[11px] font-semibold text-white truncate">{m.filename}</div>
                                    <div className="text-[10px] text-white/50">
                                      {Math.round((m.bytes||0)/1024)} KB
                                      {m.confirmedAt && ` · confirmed ${new Date(m.confirmedAt).toLocaleDateString()}`}
                                    </div>
                                    <div className="mt-1 flex gap-1.5">
                                      <DownloadPill href={m.url} filename={m.filename} label="Download" small/>
                                      <a href={m.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition px-2 py-0.5 text-[10px]">Preview ↗</a>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            ))}
                            {(it.uploadNotes || it.uploadedMockup?.notes) && (
                              <div className="text-[10px] text-white/70 italic border-t border-white/5 pt-1.5">Notes: {it.uploadNotes || it.uploadedMockup?.notes}</div>
                            )}
                          </div>
                        )}
                      </div>
                      )
                    })}
                  </div>
                </div>

                <AdminAttachments order={open} onChange={reload}/>

                <div className="nz-glass rounded-xl p-4 text-sm">
                  <div className="flex justify-between text-white/70"><span>Subtotal</span><span>${(open.totals?.subtotal||0).toFixed(2)}</span></div>
                  {(open.totals?.discount || 0) > 0 && (
                    <div className="flex justify-between text-teal-300"><span>Discount{open.coupon ? ` (${open.coupon.code})` : ''}</span><span>−${(open.totals.discount).toFixed(2)}</span></div>
                  )}
                  <div className="flex justify-between text-white/70"><span>Shipping</span><span>${(open.totals?.shipping||0).toFixed(2)}</span></div>
                  {(open.totals?.tax || 0) > 0 && (
                    <div className="flex justify-between text-white/70"><span>Sales Tax</span><span>${(open.totals.tax).toFixed(2)}</span></div>
                  )}
                  <div className="flex justify-between text-lg font-semibold mt-1 pt-2 border-t border-white/10"><span>Total</span><span className="nz-orange-text">${(open.totals?.total||0).toFixed(2)}</span></div>
                  {open.tax && (
                    <div className="mt-3 pt-3 border-t border-white/10 text-[11px] text-white/50 space-y-0.5">
                      <div className="flex justify-between"><span>Tax status</span><span className="text-white/70 font-mono">{open.tax.taxStatus || '—'}</span></div>
                      {open.tax.customerTaxLocation && (
                        <div className="flex justify-between"><span>Tax location</span><span className="text-white/70">{open.tax.customerTaxLocation.city}, {open.tax.customerTaxLocation.state} {open.tax.customerTaxLocation.postal_code}</span></div>
                      )}
                      {(open.tax.taxBreakdown || []).slice(0,4).map((b, i) => (
                        <div key={i} className="flex justify-between"><span>{b.displayName || b.jurisdiction || 'Tax'}{b.rate ? ` (${(Number(b.rate)*100).toFixed(2)}%)` : ''}</span><span className="text-white/70">${((b.amount||0)/100).toFixed(2)}</span></div>
                      ))}
                      {open.tax.calculationId && <div className="text-[9px] text-white/30 mt-1 font-mono truncate">Calc: {open.tax.calculationId}</div>}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {showManual && <ManualOrderModal onClose={()=>setShowManual(false)} onCreated={(o)=>{ setOrders(prev => [o, ...prev]); setShowManual(false) }}/>}
    </div>
  )
}

// ============================================================
// CUSTOMER QUOTES TAB — separate list & drawer inside /admin/orders
// ============================================================
function QuotesTab({ quotes, setQuotes, query, filter, openQuote, setOpenQuote }) {
  const filtered = useMemo(() => quotes.filter(q => {
    if (filter !== 'all' && q.status !== filter) return false
    if (!query) return true
    const qq = query.toLowerCase()
    return [(q.code||''), (q.customerName||''), (q.customerEmail||''), (q.customerPhone||'')].some(v => String(v).toLowerCase().includes(qq))
  }), [quotes, query, filter])

  const reload = async () => {
    const r = await fetch('/api/admin/quotes', { cache: 'no-store' })
    if (r.ok) { const j = await r.json(); setQuotes(j.quotes || []) }
  }

  return (
    <div className="nz-card overflow-hidden">
      <div className="grid grid-cols-[110px_1fr_1fr_110px_130px_110px] gap-3 px-5 py-3 text-[10px] uppercase tracking-widest text-white/50 border-b border-white/5">
        <div>Quote</div>
        <div>Customer</div>
        <div>Items</div>
        <div>Total</div>
        <div>Created</div>
        <div>Status</div>
      </div>
      {filtered.length === 0 ? (
        <div className="px-5 py-10 text-center text-white/40 text-sm">
          No customer quotes match your filters.
        </div>
      ) : filtered.map(q => (
        <button key={q.id} onClick={()=>setOpenQuote(q)} className="w-full grid grid-cols-[110px_1fr_1fr_110px_130px_110px] gap-3 px-5 py-3.5 border-b border-white/5 hover:bg-white/[0.04] text-left items-center">
          <div className="font-semibold text-sm text-[#A52443] truncate">{q.code}</div>
          <div className="min-w-0">
            <div className="truncate text-sm">{q.customerName || '—'}</div>
            <div className="text-xs text-white/50 truncate">{q.customerEmail}{q.customerPhone ? ` · ${q.customerPhone}` : ''}</div>
          </div>
          <div className="text-xs text-white/60 truncate">{q.items?.length || 0} item{q.items?.length !== 1 ? 's' : ''}{q.items?.length ? ' — ' : ''}{q.items?.map(i => i.name).join(' · ').slice(0, 60)}</div>
          <div className="text-sm font-semibold tabular-nums">${(q.totals?.total||0).toFixed(2)}</div>
          <div className="text-xs text-white/60">{new Date(q.createdAt).toLocaleDateString()}</div>
          <div>
            <span className={`text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full border ${QUOTE_STATUS_STYLES[q.status] || 'text-white/70 bg-white/10 border-white/20'}`}>{(q.status||'draft').replace(/_/g,' ')}</span>
          </div>
        </button>
      ))}

      <AnimatePresence>
        {openQuote && <QuoteDrawer quote={openQuote} onClose={()=>setOpenQuote(null)} onReload={reload}/>}
      </AnimatePresence>
    </div>
  )
}

function QuoteDrawer({ quote: initial, onClose, onReload }) {
  const [q, setQ] = useState(initial)
  const [busy, setBusy] = useState(null) // 'status' | 'link' | 'dup' | 'convert' | 'delete' | 'save'
  const [msg, setMsg] = useState(null)
  const [notify, setNotify] = useState(true)
  const [editing, setEditing] = useState(false)

  // Editable working copy — refreshed whenever we enter edit mode
  const [edit, setEdit] = useState(null)
  const startEdit = () => {
    setEdit({
      customerName: q.customerName || '',
      customerEmail: q.customerEmail || '',
      customerPhone: q.customerPhone || '',
      items: (q.items || []).map(it => ({ name: it.name || '', qty: it.qty || 1, price: it.price || 0 })),
      discount: q.totals?.discount ?? '',
      tax: q.totals?.tax ?? '',
      shipping: q.totals?.shipping ?? '',
      fees: q.totals?.fees ?? '',
      deposit: q.totals?.deposit ?? '',
      override: q.totals?.override != null ? q.totals.override : '',
      note: q.note || '',
      adminNote: q.adminNote || '',
      expiresAt: q.expiresAt ? String(q.expiresAt).slice(0, 10) : '',
    })
    setEditing(true)
  }
  const cancelEdit = () => { setEditing(false); setEdit(null); setMsg(null) }

  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
  const editTotals = useMemo(() => {
    if (!edit) return q.totals || {}
    const subtotal = edit.items.reduce((s, it) => s + num(it.qty) * num(it.price), 0)
    const auto     = Math.max(0, subtotal - num(edit.discount) + num(edit.tax) + num(edit.shipping) + num(edit.fees))
    const overrideN = String(edit.override).trim() === '' ? null : num(edit.override)
    const finalTot  = overrideN != null ? Math.max(0, overrideN) : auto
    const remaining = Math.max(0, finalTot - num(edit.deposit))
    return {
      subtotal:  +subtotal.toFixed(2),
      discount:  +num(edit.discount).toFixed(2),
      tax:       +num(edit.tax).toFixed(2),
      shipping:  +num(edit.shipping).toFixed(2),
      fees:      +num(edit.fees).toFixed(2),
      deposit:   +num(edit.deposit).toFixed(2),
      autoTotal: +auto.toFixed(2),
      override:  overrideN != null ? +overrideN.toFixed(2) : null,
      total:     +finalTot.toFixed(2),
      remaining: +remaining.toFixed(2),
    }
  }, [edit, q.totals])

  const saveEdit = async () => {
    setBusy('save'); setMsg(null)
    try {
      const r = await fetch(`/api/admin/quotes/${q.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: edit.customerName,
          customerEmail: edit.customerEmail,
          customerPhone: edit.customerPhone,
          items: edit.items,
          totals: editTotals,
          note: edit.note,
          adminNote: edit.adminNote,
          expiresAt: edit.expiresAt || null,
        }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      setQ(j.quote); setEditing(false); setEdit(null)
      setMsg({ ok: true, text: 'Quote updated!' })
      onReload && onReload()
    } catch (e) { setMsg({ ok: false, text: e.message }) }
    setBusy(null)
  }

  const money = (v) => `$${(Math.round((Number(v) || 0) * 100) / 100).toFixed(2)}`

  const doStatus = async (patch) => {
    setBusy('status'); setMsg(null)
    try {
      const r = await fetch(`/api/admin/quotes/${q.id}/status`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...patch, notifyCustomer: notify }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      setQ(j.quote); setMsg({ ok: true, text: 'Saved' })
      onReload && onReload()
    } catch (e) { setMsg({ ok: false, text: e.message }) }
    setBusy(null)
  }

  const sendPayLink = async () => {
    setBusy('link'); setMsg(null)
    try {
      const r = await fetch(`/api/admin/quotes/${q.id}/send-payment-link`, { method: 'POST' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      setQ(prev => ({ ...prev, paymentLink: j.paymentLink, status: 'link_sent', lastEmailedAt: new Date().toISOString(), lastEmailStatus: j.emailStatus }))
      setMsg({ ok: true, text: j.emailStatus?.sent ? 'Payment link sent!' : 'Link ready — email failed. Copy it manually.' })
      onReload && onReload()
    } catch (e) { setMsg({ ok: false, text: e.message }) }
    setBusy(null)
  }

  const duplicate = async () => {
    setBusy('dup'); setMsg(null)
    try {
      const r = await fetch(`/api/admin/quotes/${q.id}/duplicate`, { method: 'POST' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      setMsg({ ok: true, text: `Duplicated as ${j.quoteCode}` })
      onReload && onReload()
    } catch (e) { setMsg({ ok: false, text: e.message }) }
    setBusy(null)
  }

  const convert = async () => {
    setBusy('convert'); setMsg(null)
    try {
      const r = await fetch(`/api/admin/quotes/${q.id}/convert-to-order`, { method: 'POST' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      setMsg({ ok: true, text: `Converted to order ${j.orderCode}` })
      onReload && onReload()
    } catch (e) { setMsg({ ok: false, text: e.message }) }
    setBusy(null)
  }

  const del = async () => {
    if (!confirm(`Delete quote ${q.code}? This cannot be undone.`)) return
    setBusy('delete'); setMsg(null)
    try {
      const r = await fetch(`/api/admin/quotes/${q.id}`, { method: 'DELETE' })
      if (!r.ok) throw new Error('Failed')
      onReload && onReload(); onClose()
    } catch (e) { setMsg({ ok: false, text: e.message }); setBusy(null) }
  }

  const t = q.totals || {}
  const activity = Array.isArray(q.activity) ? q.activity : []

  return (
    <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <motion.div initial={{y:20,opacity:0}} animate={{y:0,opacity:1}} exit={{y:20,opacity:0}} className="nz-card max-w-3xl w-full my-4" onClick={e=>e.stopPropagation()}>
        <div className="sticky top-0 nz-glass px-6 py-4 flex items-center justify-between border-b border-white/5 z-10">
          <div>
            <div className="text-[10px] text-white/50 uppercase tracking-widest">Customer Quote</div>
            <div className="text-2xl font-semibold nz-orange-text">{q.code}</div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full border ${QUOTE_STATUS_STYLES[q.status] || 'text-white/70 bg-white/10 border-white/20'}`}>{(q.status||'draft').replace(/_/g,' ')}</span>
            <button onClick={onClose} className="p-1 text-white/50 hover:text-white"><X className="w-5 h-5"/></button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {msg && <div className={`text-xs px-3 py-2 rounded-lg ${msg.ok ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30' : 'bg-red-500/10 text-red-300 border border-red-500/30'}`}>{msg.text}</div>}

          {/* Public link banner */}
          {typeof window !== 'undefined' && (
            <div className="rounded-xl border border-[#A52443]/40 bg-gradient-to-r from-[#7A1028]/15 to-transparent p-3 flex items-center gap-2 flex-wrap">
              <ExternalLink className="w-4 h-4 text-[#A52443] shrink-0"/>
              <a href={`/q/${q.code}`} target="_blank" rel="noopener noreferrer" className="text-xs text-[#A52443] hover:underline break-all font-medium">{window.location.origin}/q/{q.code}</a>
              <button
                onClick={()=>{ navigator.clipboard.writeText(`${window.location.origin}/q/${q.code}`); setMsg({ ok: true, text: 'Public link copied!' }) }}
                className="ml-auto nz-ghost-btn px-3 py-1 rounded-full text-[11px] inline-flex items-center gap-1"
              ><Copy className="w-3 h-3"/>Copy</button>
            </div>
          )}


          {/* Customer */}
          {editing ? (
            <div className="grid sm:grid-cols-3 gap-3">
              <input value={edit.customerName} onChange={e=>setEdit(v=>({...v, customerName: e.target.value}))} placeholder="Customer name" className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
              <input value={edit.customerEmail} onChange={e=>setEdit(v=>({...v, customerEmail: e.target.value}))} type="email" placeholder="Email" className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
              <input value={edit.customerPhone} onChange={e=>setEdit(v=>({...v, customerPhone: e.target.value}))} placeholder="Phone" className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
            </div>
          ) : (
            <div className="grid sm:grid-cols-3 gap-3 text-sm">
              <div><div className="text-[10px] uppercase tracking-widest text-white/40">Customer</div><div className="mt-1 font-medium">{q.customerName || '—'}</div></div>
              <div><div className="text-[10px] uppercase tracking-widest text-white/40">Email</div><div className="mt-1 text-white/80 break-all">{q.customerEmail}</div></div>
              <div><div className="text-[10px] uppercase tracking-widest text-white/40">Phone</div><div className="mt-1 text-white/80">{q.customerPhone || '—'}</div></div>
            </div>
          )}

          {/* Items */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <div className="text-[10px] uppercase tracking-widest text-white/40">Items</div>
              {!editing && <button onClick={startEdit} className="text-[11px] text-[#A52443] hover:underline">✎ Edit quote</button>}
            </div>
            {editing ? (
              <div className="space-y-2">
                <div className="grid grid-cols-[1fr_70px_90px_90px_30px] gap-2 text-[9px] uppercase tracking-widest text-white/40 px-1">
                  <div>Name</div><div className="text-center">Qty</div><div className="text-right">Price</div><div className="text-right">Line</div><div/>
                </div>
                {edit.items.map((it, i) => {
                  const line = num(it.qty) * num(it.price)
                  return (
                    <div key={i} className="grid grid-cols-[1fr_70px_90px_90px_30px] gap-2 items-center">
                      <input value={it.name} onChange={e=>setEdit(v=>({ ...v, items: v.items.map((x,j)=> j===i ? { ...x, name: e.target.value } : x) }))} className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs outline-none focus:border-[#A52443]"/>
                      <input type="number" min={0} value={it.qty} onChange={e=>setEdit(v=>({ ...v, items: v.items.map((x,j)=> j===i ? { ...x, qty: e.target.value } : x) }))} className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs outline-none focus:border-[#A52443] text-center"/>
                      <input type="number" step="0.01" min={0} value={it.price} onChange={e=>setEdit(v=>({ ...v, items: v.items.map((x,j)=> j===i ? { ...x, price: e.target.value } : x) }))} className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs outline-none focus:border-[#A52443] text-right"/>
                      <div className="text-right text-xs text-white/80 tabular-nums">{money(line)}</div>
                      <button onClick={()=>setEdit(v=>({ ...v, items: v.items.filter((_,j)=>j!==i) }))} disabled={edit.items.length === 1} className="text-red-400/70 hover:text-red-400 disabled:opacity-30"><Trash2 className="w-3.5 h-3.5"/></button>
                    </div>
                  )
                })}
                <button onClick={()=>setEdit(v=>({ ...v, items: [...v.items, { name:'', qty:1, price:0 }] }))} className="text-xs text-[#A52443] hover:underline">+ Add line</button>
              </div>
            ) : (
              <div className="rounded-xl border border-white/10 overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-white/[0.03] text-white/50 text-xs">
                    <tr><th className="text-left px-3 py-2">Name</th><th className="text-center px-3 py-2 w-16">Qty</th><th className="text-right px-3 py-2 w-24">Price</th><th className="text-right px-3 py-2 w-24">Line</th></tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {(q.items||[]).map((it, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2">{it.name || '—'}</td>
                        <td className="px-3 py-2 text-center">{it.qty}</td>
                        <td className="px-3 py-2 text-right tabular-nums">${(Number(it.price)||0).toFixed(2)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">${((Number(it.qty)||0)*(Number(it.price)||0)).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Pricing edit fields */}
          {editing && (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Pricing</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <EditNum label="Discount ($)"       value={edit.discount} set={v=>setEdit(x=>({...x, discount: v}))}/>
                <EditNum label="Tax ($)"            value={edit.tax}      set={v=>setEdit(x=>({...x, tax: v}))}/>
                <EditNum label="Shipping ($)"       value={edit.shipping} set={v=>setEdit(x=>({...x, shipping: v}))} hint="Optional · blank = $0.00"/>
                <EditNum label="Additional fees"    value={edit.fees}     set={v=>setEdit(x=>({...x, fees: v}))}/>
                <EditNum label="Deposit / Paid"     value={edit.deposit}  set={v=>setEdit(x=>({...x, deposit: v}))}/>
                <EditNum label="Manual total"       value={edit.override} set={v=>setEdit(x=>({...x, override: v}))} hint={`Auto: ${money(editTotals.autoTotal)}`} accent/>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div>
                  <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Expires</div>
                  <input type="date" value={edit.expiresAt} onChange={e=>setEdit(v=>({...v, expiresAt: e.target.value}))} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
                </div>
              </div>
              <textarea rows={2} value={edit.note} onChange={e=>setEdit(v=>({...v, note: e.target.value}))} placeholder="Customer-facing note" className="mt-2 w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs outline-none focus:border-[#A52443]"/>
              <textarea rows={2} value={edit.adminNote} onChange={e=>setEdit(v=>({...v, adminNote: e.target.value}))} placeholder="Internal admin note" className="mt-2 w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs outline-none focus:border-[#A52443]"/>
            </div>
          )}

          {/* Totals */}
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <div className="grid sm:grid-cols-2 gap-3 text-sm">
              <div className="space-y-1 tabular-nums">
                <div className="flex justify-between"><span className="text-white/60">Subtotal</span><span>{money((editing ? editTotals : (q.totals||{})).subtotal)}</span></div>
                {(editing ? editTotals : q.totals || {}).discount>0  && <div className="flex justify-between text-[#A52443]"><span>Discount</span><span>−{money((editing ? editTotals : q.totals).discount)}</span></div>}
                {(editing ? editTotals : q.totals || {}).tax>0       && <div className="flex justify-between"><span className="text-white/60">Tax</span><span>{money((editing ? editTotals : q.totals).tax)}</span></div>}
                {(editing ? editTotals : q.totals || {}).shipping>0  && <div className="flex justify-between"><span className="text-white/60">Shipping</span><span>{money((editing ? editTotals : q.totals).shipping)}</span></div>}
                {(editing ? editTotals : q.totals || {}).fees>0      && <div className="flex justify-between"><span className="text-white/60">Additional fees</span><span>{money((editing ? editTotals : q.totals).fees)}</span></div>}
                {(editing ? editTotals : q.totals || {}).deposit>0   && <div className="flex justify-between text-emerald-300"><span>Deposit / Paid</span><span>−{money((editing ? editTotals : q.totals).deposit)}</span></div>}
              </div>
              <div className="flex flex-col items-end justify-end">
                {(editing ? editTotals : q.totals || {}).override != null && <div className="text-[10px] uppercase tracking-widest text-amber-300 font-semibold">Manual override</div>}
                <div className="text-white/60 text-[11px] uppercase tracking-widest">Final total</div>
                <div className="text-3xl font-extrabold nz-orange-text tabular-nums">{money((editing ? editTotals : q.totals || {}).total)}</div>
                {(editing ? editTotals : q.totals || {}).deposit>0 && <div className="text-xs text-white/70 mt-1">Remaining: <span className="text-white font-semibold">{money((editing ? editTotals : q.totals).remaining)}</span></div>}
                <div className="text-[10px] text-white/40 mt-1">Payment: <b className="text-white/70">{q.paymentStatus || 'unpaid'}</b></div>
              </div>
            </div>
          </div>

          {editing && (
            <div className="flex items-center justify-end gap-2">
              <button onClick={cancelEdit} className="nz-ghost-btn px-4 py-2 rounded-full text-xs">Cancel</button>
              <button disabled={busy!=null} onClick={saveEdit} className="nz-orange-btn px-5 py-2.5 rounded-full text-xs inline-flex items-center gap-2">
                {busy==='save' ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Saving…</> : <><Check className="w-3.5 h-3.5"/>Save changes</>}
              </button>
            </div>
          )}

          {/* Notes (view mode) */}
          {!editing && q.note && <div className="p-3 rounded-lg border-l-4 border-[#A52443] bg-white/[0.03] text-sm text-white/80">{q.note}</div>}
          {!editing && q.adminNote && <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300"><b>Admin note:</b> {q.adminNote}</div>}

          {/* Attachments */}
          {q.attachments?.length > 0 && (
            <div className="p-3 rounded-lg bg-white/[0.03]">
              <div className="text-[10px] uppercase tracking-widest text-[#A52443] font-semibold mb-1.5">Attachments</div>
              <div className="space-y-1">{q.attachments.map((a, i) => <a key={i} href={a.url} target="_blank" rel="noopener noreferrer" className="block text-xs text-[#A52443] hover:underline">↓ {a.filename}</a>)}</div>
            </div>
          )}

          {/* Actions */}
          <div className="rounded-xl border border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-[10px] uppercase tracking-widest text-white/50">Actions</div>
              <label className="inline-flex items-center gap-2 text-xs text-white/70 cursor-pointer">
                <input type="checkbox" checked={notify} onChange={e=>setNotify(e.target.checked)} className="accent-[#7A1028]"/>
                Notify customer by email
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <button disabled={busy!=null} onClick={sendPayLink} className="nz-orange-btn px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 disabled:opacity-50">{busy==='link' ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Send className="w-3.5 h-3.5"/>}{q.paymentLink ? 'Resend Pay Now Link' : 'Send Pay Now Link'}</button>
              <button disabled={busy!=null} onClick={()=>doStatus({ status: 'accepted' })} className="nz-ghost-btn px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 border-teal-500/30 text-teal-300"><Check className="w-3.5 h-3.5"/>Mark Accepted</button>
              <button disabled={busy!=null} onClick={()=>doStatus({ status: 'declined' })} className="nz-ghost-btn px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 border-red-500/30 text-red-300"><X className="w-3.5 h-3.5"/>Mark Declined</button>
              <button disabled={busy!=null} onClick={()=>doStatus({ paymentStatus: 'paid', status: 'paid' })} className="nz-ghost-btn px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 border-emerald-500/30 text-emerald-300"><DollarSign className="w-3.5 h-3.5"/>Mark Paid</button>
              <button disabled={busy!=null} onClick={convert} className="nz-ghost-btn px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5"><ArrowRightCircle className="w-3.5 h-3.5"/>Convert to Order</button>
              <button disabled={busy!=null} onClick={duplicate} className="nz-ghost-btn px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5"><Copy className="w-3.5 h-3.5"/>Duplicate</button>
              <button disabled={busy!=null} onClick={del} className="nz-ghost-btn px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 border-red-500/30 text-red-300"><Trash2 className="w-3.5 h-3.5"/>Delete</button>
            </div>

            {/* Payment link inline */}
            {q.paymentLink && (
              <div className="text-[11px] text-white/60 flex items-center gap-2 flex-wrap">
                <ExternalLink className="w-3 h-3"/>
                <a href={q.paymentLink} target="_blank" rel="noopener noreferrer" className="text-[#A52443] hover:underline break-all">Stripe Pay Link</a>
                {q.lastEmailedAt && <span>· last sent {new Date(q.lastEmailedAt).toLocaleString()}</span>}
              </div>
            )}
          </div>

          {/* Activity */}
          {activity.length > 0 && (
            <div className="rounded-xl border border-white/10 p-4">
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Activity</div>
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {activity.slice().reverse().map((a, i) => (
                  <div key={i} className="flex items-start gap-2 text-[11px]">
                    <span className="text-white/40 tabular-nums whitespace-nowrap">{new Date(a.at).toLocaleString()}</span>
                    <span className="text-white/50 uppercase tracking-widest text-[9px] shrink-0">{a.kind}</span>
                    <span className="text-white/80">{a.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  )
}


function EditNum({ label, value, set, hint, accent }) {
  return (
    <div>
      <div className={`text-[10px] uppercase tracking-widest mb-1 ${accent ? 'text-amber-300' : 'text-white/50'}`}>{label}</div>
      <input
        type="number" step="0.01" min={0}
        value={value}
        onChange={e => set(e.target.value)}
        placeholder="$0.00"
        className={`w-full bg-white/5 border rounded-lg px-3 py-2 text-sm outline-none tabular-nums ${accent ? 'border-amber-300/40 focus:border-amber-300' : 'border-white/10 focus:border-[#A52443]'}`}
      />
      {hint && <div className="mt-0.5 text-[9px] text-white/45">{hint}</div>}
    </div>
  )
}


// ============================================================
// MANUAL ORDER MODAL — for orders taken off-site (Instagram, phone, in person)
// ============================================================
function ManualOrderModal({ onClose, onCreated }) {
  const [customerName, setCustomerName] = useState('')
  const [customerEmail, setCustomerEmail] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10))
  const [source, setSource] = useState('manual')
  const [method, setMethod] = useState('pickup')
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [paymentStatus, setPaymentStatus] = useState('unpaid')
  const [status, setStatus] = useState('processing')
  const [items, setItems] = useState([{ name: '', productType: 'T-Shirt', color: '', size: '', qty: 1, price: 0, printNotes: '' }])
  const [discount, setDiscount] = useState('')
  const [tax, setTax] = useState('')
  const [shipping, setShipping] = useState('')
  const [fees, setFees] = useState('')
  const [totalOverride, setTotalOverride] = useState('')
  const [notes, setNotes] = useState('')
  const [adminNote, setAdminNote] = useState('')
  const [shippingAddress, setShippingAddress] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
  const subtotal = items.reduce((s, it) => s + num(it.qty) * num(it.price), 0)
  const autoTotal = Math.max(0, subtotal - num(discount) + num(tax) + num(shipping) + num(fees))
  const overrideN = String(totalOverride).trim() === '' ? null : num(totalOverride)
  const total = overrideN != null ? Math.max(0, overrideN) : autoTotal
  const money = (v) => `$${(Math.round((Number(v) || 0) * 100) / 100).toFixed(2)}`
  const updateItem = (i, patch) => setItems(prev => prev.map((it, idx) => idx === i ? { ...it, ...patch } : it))

  const submit = async () => {
    if (!customerName.trim()) { setErr('Customer name is required'); return }
    if (items.some(it => !it.name.trim())) { setErr('Every line item needs a name'); return }
    setBusy(true); setErr('')
    try {
      const r = await fetch('/api/admin/orders/manual', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName, customerEmail: customerEmail || null, customerPhone: customerPhone || null,
          orderDate: orderDate ? new Date(orderDate).toISOString() : null,
          source, method, paymentMethod, paymentStatus, status,
          items: items.map(it => ({ ...it, qty: num(it.qty), price: num(it.price) })),
          totals: { subtotal, discount: num(discount), tax: num(tax), shipping: num(shipping), fees: num(fees), autoTotal, override: overrideN, total },
          notes: notes || null, adminNote: adminNote || null,
          shippingAddress: shippingAddress || null,
        }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      onCreated(j.order)
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }

  return (
    <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <motion.div initial={{y:20,opacity:0}} animate={{y:0,opacity:1}} className="nz-card max-w-3xl w-full my-4" onClick={e=>e.stopPropagation()}>
        <div className="sticky top-0 nz-glass px-6 py-4 flex items-center justify-between border-b border-white/10 z-10">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-[#A52443] font-semibold">New Manual Order</div>
            <div className="text-xl font-semibold mt-1">Add order from outside the site</div>
          </div>
          <button onClick={onClose}><X className="w-5 h-5"/></button>
        </div>

        <div className="p-6 space-y-5">
          {/* Customer */}
          <Section title="Customer">
            <div className="grid sm:grid-cols-3 gap-2">
              <TextField placeholder="Full name *" value={customerName} onChange={setCustomerName}/>
              <TextField placeholder="Email (optional)" value={customerEmail} onChange={setCustomerEmail} type="email"/>
              <TextField placeholder="Phone" value={customerPhone} onChange={setCustomerPhone}/>
            </div>
          </Section>

          {/* Order meta */}
          <Section title="Order details">
            <div className="grid sm:grid-cols-3 gap-2">
              <Field label="Order date"><input type="date" value={orderDate} onChange={e=>setOrderDate(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/></Field>
              <Field label="Source"><SelectField value={source} onChange={setSource} options={[['manual','Direct / Walk-up'],['instagram','Instagram'],['facebook','Facebook'],['phone','Phone call'],['in_person','In person'],['referral','Referral'],['other','Other']]}/></Field>
              <Field label="Fulfillment"><SelectField value={method} onChange={setMethod} options={[['pickup','Local Pickup'],['shipping','Shipping'],['delivery','Delivery'],['porch','Porch drop-off']]}/></Field>
            </div>
          </Section>

          {/* Items */}
          <Section title="Products">
            <div className="grid grid-cols-[1fr_120px_100px_100px_70px_90px_30px] gap-2 text-[9px] uppercase tracking-widest text-white/40 px-1 mb-1">
              <div>Item name</div><div>Type</div><div>Color</div><div>Size</div><div className="text-center">Qty</div><div className="text-right">Price</div><div/>
            </div>
            <div className="space-y-2">
              {items.map((it, i) => (
                <div key={i} className="grid grid-cols-[1fr_120px_100px_100px_70px_90px_30px] gap-2 items-center">
                  <input value={it.name} onChange={e=>updateItem(i, { name: e.target.value })} placeholder="e.g. Custom Print" className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs outline-none focus:border-[#A52443]"/>
                  <SelectField value={it.productType} onChange={v=>updateItem(i, { productType: v })} tiny options={[['T-Shirt','T-Shirt'],['Long Sleeve','Long Sleeve'],['Hoodie','Hoodie'],['Tote Bag','Tote Bag'],['Canvas Wallet','Canvas Wallet'],['DTF Transfer','DTF Transfer'],['Sticker','Sticker'],['Other','Other']]}/>
                  <input value={it.color} onChange={e=>updateItem(i, { color: e.target.value })} placeholder="Color" className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs outline-none focus:border-[#A52443]"/>
                  <input value={it.size} onChange={e=>updateItem(i, { size: e.target.value })} placeholder="Size" className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs outline-none focus:border-[#A52443]"/>
                  <input type="number" min={1} value={it.qty} onChange={e=>updateItem(i, { qty: e.target.value })} className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs outline-none focus:border-[#A52443] text-center"/>
                  <input type="number" step="0.01" min={0} value={it.price} onChange={e=>updateItem(i, { price: e.target.value })} className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs outline-none focus:border-[#A52443] text-right"/>
                  <button onClick={()=>setItems(prev => prev.filter((_, idx) => idx !== i))} disabled={items.length === 1} className="text-red-400/70 hover:text-red-400 disabled:opacity-30"><Trash2 className="w-3.5 h-3.5"/></button>
                </div>
              ))}
              {items.map((it, i) => it.printNotes !== undefined && (
                <input key={`pn-${i}`} value={it.printNotes} onChange={e=>updateItem(i, { printNotes: e.target.value })} placeholder={`Print notes for line ${i+1} (design, placement, transfer size…)`} className="w-full bg-white/[0.02] border border-white/5 rounded-lg px-2 py-1 text-[10px] outline-none focus:border-[#A52443]"/>
              ))}
              <button type="button" onClick={()=>setItems(prev => [...prev, { name:'', productType: 'T-Shirt', color:'', size:'', qty:1, price:0, printNotes:'' }])} className="text-xs text-[#A52443] hover:underline"><Plus className="w-3 h-3 inline"/> Add another item</button>
            </div>
          </Section>

          {/* Pricing */}
          <Section title="Pricing">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Field label="Discount ($)"><input type="number" step="0.01" min={0} value={discount} onChange={e=>setDiscount(e.target.value)} placeholder="$0.00" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443] tabular-nums"/></Field>
              <Field label="Tax ($)"><input type="number" step="0.01" min={0} value={tax} onChange={e=>setTax(e.target.value)} placeholder="$0.00" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443] tabular-nums"/></Field>
              <Field label="Shipping ($)"><input type="number" step="0.01" min={0} value={shipping} onChange={e=>setShipping(e.target.value)} placeholder="$0.00" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443] tabular-nums"/></Field>
              <Field label="Additional fees ($)"><input type="number" step="0.01" min={0} value={fees} onChange={e=>setFees(e.target.value)} placeholder="$0.00" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443] tabular-nums"/></Field>
              <Field label="Payment method"><SelectField value={paymentMethod} onChange={setPaymentMethod} options={[['cash','Cash'],['venmo','Venmo'],['cashapp','Cash App'],['zelle','Zelle'],['card_offline','Card (offline)'],['stripe','Stripe'],['other','Other']]}/></Field>
              <Field label="Payment status"><SelectField value={paymentStatus} onChange={setPaymentStatus} options={[['unpaid','Unpaid'],['partial','Partial'],['paid','Paid in full'],['refunded','Refunded']]}/></Field>
              <Field label="Order status"><SelectField value={status} onChange={setStatus} options={[['processing','Processing'],['in_production','In production'],['ready_for_pickup','Ready for pickup'],['shipped','Shipped'],['completed','Completed'],['cancelled','Cancelled']]}/></Field>
              <div>
                <div className="text-[10px] uppercase tracking-widest text-amber-300 mb-1">Manual total override</div>
                <input
                  type="number" step="0.01" min={0}
                  value={totalOverride}
                  onChange={e=>setTotalOverride(e.target.value)}
                  placeholder="$0.00"
                  className="w-full bg-white/5 border border-amber-300/40 focus:border-amber-300 rounded-lg px-3 py-2 text-sm outline-none tabular-nums"
                />
                <div className="mt-0.5 text-[9px] text-white/45">Auto: {money(autoTotal)}</div>
              </div>
            </div>

            <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 grid sm:grid-cols-2 gap-3 text-sm">
              <div className="space-y-0.5 tabular-nums">
                <div className="flex justify-between"><span className="text-white/60">Subtotal</span><span>{money(subtotal)}</span></div>
                {num(discount)>0  && <div className="flex justify-between text-[#A52443]"><span>Discount</span><span>−{money(discount)}</span></div>}
                {num(tax)>0       && <div className="flex justify-between"><span className="text-white/60">Tax</span><span>{money(tax)}</span></div>}
                {num(shipping)>0  && <div className="flex justify-between"><span className="text-white/60">Shipping</span><span>{money(shipping)}</span></div>}
                {num(fees)>0      && <div className="flex justify-between"><span className="text-white/60">Additional fees</span><span>{money(fees)}</span></div>}
              </div>
              <div className="flex flex-col items-end justify-end">
                {overrideN != null && (
                  <div className="text-[10px] uppercase tracking-widest text-amber-300 font-semibold flex items-center gap-1">
                    Manual override in use
                    <button type="button" onClick={()=>setTotalOverride('')} className="ml-1 text-white/40 hover:text-white text-[9px] underline">clear</button>
                  </div>
                )}
                <div className="text-white/60 text-[11px] uppercase tracking-widest">Total</div>
                <div className="text-3xl font-extrabold nz-orange-text tabular-nums">{money(total)}</div>
              </div>
            </div>
          </Section>

          {/* Notes / address */}
          <Section title="Notes &amp; address">
            {method === 'shipping' && (
              <textarea rows={2} value={shippingAddress} onChange={e=>setShippingAddress(e.target.value)} placeholder="Shipping address" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs outline-none focus:border-[#A52443]"/>
            )}
            <textarea rows={2} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Customer-facing notes (shown on invoices)" className="mt-2 w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs outline-none focus:border-[#A52443]"/>
            <textarea rows={2} value={adminNote} onChange={e=>setAdminNote(e.target.value)} placeholder="Internal admin note (never shared)" className="mt-2 w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs outline-none focus:border-[#A52443]"/>
          </Section>

          {err && <div className="text-xs text-red-400 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30">{err}</div>}

          <div className="flex items-center justify-end gap-2">
            <button onClick={onClose} className="nz-ghost-btn px-4 py-2 rounded-full text-xs">Cancel</button>
            <button onClick={submit} disabled={busy} className="nz-orange-btn px-5 py-2.5 rounded-full text-sm inline-flex items-center gap-2">
              {busy ? <><Loader2 className="w-4 h-4 animate-spin"/>Saving…</> : <><Check className="w-4 h-4"/>Create manual order</>}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  )
}

function Section({ title, children }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-white/50 font-semibold mb-2">{title}</div>
      {children}
    </div>
  )
}

// Item 7 · Lets the admin attach files (print-ready PDF/PNG, receipts, proofs) to any order.
function AdminAttachments({ order, onChange }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const attachments = order?.adminAttachments || []

  const upload = async (files) => {
    if (!files || files.length === 0) return
    setBusy(true); setError(null)
    try {
      for (const file of files) {
        if (file.size > 100 * 1024 * 1024) { setError(`${file.name}: too large (max 100MB)`); continue }
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result || ''))
          reader.onerror = reject
          reader.readAsDataURL(file)
        })
        const r = await fetch(`/api/admin/orders/${order.id}/attachments`, {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({ dataUrl, filename: file.name }),
        })
        const j = await r.json().catch(() => ({}))
        if (!r.ok) { setError(j.error || `${file.name}: upload failed`); break }
      }
      onChange && await onChange()
    } catch (e) { setError(e.message || 'Upload failed') }
    setBusy(false)
  }

  const remove = async (attId) => {
    if (!confirm('Delete this attachment? This also removes it from Cloudinary.')) return
    setBusy(true)
    try {
      await fetch(`/api/admin/orders/${order.id}/attachments/${attId}`, { method: 'DELETE' })
      onChange && await onChange()
    } finally { setBusy(false) }
  }

  const fmtBytes = (b) => {
    if (!b) return ''
    if (b < 1024) return `${b} B`
    if (b < 1024 * 1024) return `${(b/1024).toFixed(1)} KB`
    return `${(b/1024/1024).toFixed(1)} MB`
  }

  return (
    <div className="nz-glass rounded-xl p-4 border border-white/10">
      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="text-[10px] uppercase tracking-widest text-[#A52443] font-semibold">Admin attachments</div>
        <label className={`nz-ghost-btn rounded-full px-3 py-1.5 text-[11px] inline-flex items-center gap-1.5 cursor-pointer ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
          {busy ? <Loader2 className="w-3 h-3 animate-spin"/> : <Plus className="w-3 h-3"/>}
          {busy ? 'Uploading…' : 'Upload file'}
          <input type="file" multiple onChange={e => { upload(Array.from(e.target.files || [])); e.target.value = '' }} className="hidden" disabled={busy}/>
        </label>
      </div>
      <div className="text-[10.5px] text-white/45 mb-2">Attach print-ready files, invoices or proofs to this order. Max 100MB per file. Files are stored privately on Cloudinary.</div>
      {error && <div className="mb-2 text-[11px] text-red-300 bg-red-500/10 border border-red-500/30 rounded px-2 py-1.5">{error}</div>}
      {attachments.length === 0 ? (
        <div className="text-[11px] text-white/40 italic">No attachments yet.</div>
      ) : (
        <div className="space-y-1.5">
          {attachments.map(a => (
            <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] border border-white/5 px-2.5 py-1.5">
              <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-xs text-[#A52443] hover:underline truncate flex-1 inline-flex items-center gap-1.5">
                <ExternalLink className="w-3 h-3 flex-shrink-0"/>
                <span className="truncate">{a.filename}</span>
              </a>
              <span className="text-[10px] text-white/40 whitespace-nowrap">{fmtBytes(a.bytes)}</span>
              <button onClick={() => remove(a.id)} disabled={busy} className="text-white/40 hover:text-red-400 disabled:opacity-30" aria-label="Delete attachment"><Trash2 className="w-3.5 h-3.5"/></button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
function Field({ label, children }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-white/40 mb-1">{label}</div>
      {children}
    </div>
  )
}
function TextField({ value, onChange, ...rest }) {
  return <input value={value} onChange={e=>onChange(e.target.value)} {...rest} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
}
function SelectField({ value, onChange, options, tiny }) {
  return (
    <select value={value} onChange={e=>onChange(e.target.value)} className={`w-full bg-white/5 border border-white/10 rounded-lg ${tiny ? 'px-2 py-1.5 text-xs' : 'px-3 py-2 text-sm'} outline-none focus:border-[#A52443]`}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  )
}


// ---- Phase 5B: EasyPost shipping actions panel (admin only) ----
function ShippingPanel({ order, onChange }) {
  const [busy, setBusy] = React.useState(false)
  const [flash, setFlash] = React.useState(null)
  const [showVoid, setShowVoid] = React.useState(false)
  const paid = order.status === 'paid' || order.paymentStatus === 'paid'
  const hasLabel = !!order.labelUrl && order.labelVoidStatus !== 'voided'
  const voided = order.labelVoidStatus === 'voided'
  const trackingStatus = order.trackingStatus || null
  const shipStatusLabel = order.shipmentStatus || (trackingStatus ? trackingStatus.replace(/_/g, ' ').replace(/\b\w/g, s => s.toUpperCase()) : 'Ready for Label')

  const act = async (action, opts = {}) => {
    setBusy(true); setFlash(null)
    try {
      const url = `/api/admin/orders/${order.id}/${action}`
      const r = await fetch(url, { method: 'POST', credentials: 'include' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Action failed')
      setFlash({ ok: true, msg: opts.msg || 'Done.' })
      if (onChange) await onChange()
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setBusy(false); setTimeout(() => setFlash(null), 4000)
  }
  const openLabel = async () => {
    const r = await fetch(`/api/admin/orders/${order.id}/label-url`, { credentials: 'include' })
    const j = await r.json()
    if (j.url) window.open(j.url, '_blank', 'noopener')
    else setFlash({ ok: false, msg: j.error || 'No label' })
  }
  const copyTracking = async () => {
    try { await navigator.clipboard.writeText(order.trackingCode || ''); setFlash({ ok: true, msg: 'Tracking copied.' }) } catch (_e) { setFlash({ ok: false, msg: 'Copy failed.' }) }
    setTimeout(() => setFlash(null), 2000)
  }

  return (
    <div className="nz-glass rounded-xl p-4 border border-white/10">
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div className="text-xs uppercase tracking-widest text-white/50 inline-flex items-center gap-1.5">📦 Shipping</div>
        <span className={`text-[10px] uppercase tracking-widest font-bold px-2 py-0.5 rounded-full border ${hasLabel ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' : voided ? 'bg-red-500/15 border-red-500/30 text-red-300' : 'bg-white/5 border-white/15 text-white/70'}`}>
          {voided ? 'Voided' : shipStatusLabel}
        </span>
      </div>
      {flash && <div className={`mb-2 rounded-md border px-3 py-2 text-xs ${flash.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/10 border-red-500/30 text-red-300'}`}>{flash.msg}</div>}

      <dl className="text-xs text-white/75 space-y-1 mb-3">
        <div className="flex justify-between"><dt className="text-white/50">Carrier / Service</dt><dd>{order.shippingCarrier || '—'} {order.shippingService || ''}</dd></div>
        <div className="flex justify-between"><dt className="text-white/50">Shipping Cost</dt><dd className="text-[#A52443] font-semibold">${(Number(order.shippingAmount) || 0).toFixed(2)}</dd></div>
        {order.shippingEstimateDays && <div className="flex justify-between"><dt className="text-white/50">Estimated Delivery</dt><dd>{order.shippingEstimateDays} business days</dd></div>}
        {order.parcelSnapshot && <div className="flex justify-between"><dt className="text-white/50">Parcel</dt><dd>{order.parcelSnapshot.length}×{order.parcelSnapshot.width}×{order.parcelSnapshot.height} in, {order.parcelSnapshot.weight} oz</dd></div>}
        {order.shippoShipmentId && <div className="flex justify-between"><dt className="text-white/50">Shipment ID</dt><dd className="font-mono text-[10px]">{order.shippoShipmentId}</dd></div>}
        {!order.shippoShipmentId && order.easypostShipmentId && <div className="flex justify-between"><dt className="text-white/50">Shipment ID</dt><dd className="font-mono text-[10px]">{order.easypostShipmentId}</dd></div>}
        {order.trackingCode && <div className="flex justify-between"><dt className="text-white/50">Tracking</dt><dd className="font-mono text-[10px]">{order.trackingCode}</dd></div>}
        {order.labelPostageCost != null && <div className="flex justify-between"><dt className="text-white/50">Actual Postage</dt><dd>${Number(order.labelPostageCost).toFixed(2)}</dd></div>}
        {order.labelPurchasedAt && <div className="flex justify-between"><dt className="text-white/50">Label Purchased</dt><dd>{new Date(order.labelPurchasedAt).toLocaleString()}</dd></div>}
      </dl>

      <div className="flex items-center gap-2 flex-wrap">
        {!hasLabel && !voided && (
          <button disabled={!paid || busy} onClick={() => act('create-label', { msg: 'Label created.' })} className="nz-primary-btn rounded-lg px-3 py-2 text-xs disabled:opacity-40" title={!paid ? 'Order must be paid first' : ''}>
            {busy ? 'Working…' : 'Create Shipping Label'}
          </button>
        )}
        {hasLabel && !voided && (
          <>
            <button onClick={openLabel} className="nz-ghost-btn rounded-lg px-3 py-2 text-xs">View / Print Label</button>
            <button onClick={openLabel} className="nz-ghost-btn rounded-lg px-3 py-2 text-xs">Download</button>
            <button onClick={copyTracking} className="nz-ghost-btn rounded-lg px-3 py-2 text-xs">Copy Tracking</button>
            {order.trackingUrl && <a href={order.trackingUrl} target="_blank" rel="noopener noreferrer" className="nz-ghost-btn rounded-lg px-3 py-2 text-xs">Open Tracking</a>}
            <button disabled={busy} onClick={() => act('resend-tracking', { msg: 'Tracking email resent.' })} className="nz-ghost-btn rounded-lg px-3 py-2 text-xs">Resend Tracking Email</button>
            <button disabled={busy} onClick={() => setShowVoid(true)} className="rounded-lg px-3 py-2 text-xs bg-red-500/10 border border-red-500/30 text-red-300 hover:bg-red-500/20">Void Label</button>
          </>
        )}
        {voided && (
          <button disabled={!paid || busy} onClick={() => act('create-label', { msg: 'New label created.' })} className="nz-primary-btn rounded-lg px-3 py-2 text-xs">Create New Label</button>
        )}
      </div>

      {showVoid && (
        <div onClick={() => setShowVoid(false)} className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div onClick={e => e.stopPropagation()} className="w-full max-w-sm bg-[#0d0a0e] border border-white/10 rounded-xl p-5">
            <div className="text-sm font-semibold mb-2">Void this shipping label?</div>
            <p className="text-xs text-white/60 mb-4">Are you sure you want to void this shipping label? If the label has already been used by the carrier, this cannot be undone.</p>
            <div className="flex items-center justify-end gap-2">
              <button onClick={() => setShowVoid(false)} className="nz-ghost-btn rounded-lg px-3 py-1.5 text-xs">Cancel</button>
              <button disabled={busy} onClick={async () => { setShowVoid(false); await act('void-label', { msg: 'Label voided.' }) }} className="rounded-lg px-3 py-1.5 text-xs bg-red-500 text-white hover:bg-red-600">Void Label</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
