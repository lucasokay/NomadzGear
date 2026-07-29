'use client'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { Search, Filter, X, User, Mail, Phone, CreditCard, DollarSign, Package, ChevronRight, Copy, ExternalLink, Loader2, Check } from 'lucide-react'
import ProductMockup from '@/components/nz/product-mockup'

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

export default function OrdersClient({ initialOrders }) {
  const [orders, setOrders] = useState(initialOrders)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [openId, setOpenId] = useState(null)
  const searchParams = useSearchParams()

  useEffect(() => { const q = searchParams.get('open'); if (q) setOpenId(q) }, [searchParams])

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

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Orders</div>
          <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">{orders.length} order{orders.length!==1?'s':''}</h1>
        </div>
        <div className="flex gap-2">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
            <input placeholder="Search code, name, email" value={query} onChange={e=>setQuery(e.target.value)} className="pl-9 pr-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-sm outline-none focus:border-[#A52443] w-64"/>
          </div>
          <select value={filter} onChange={e=>setFilter(e.target.value)} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]">
            <option value="all">All status</option>
            {STATUSES.map(s => (<option key={s} value={s}>{s.replace('_',' ')}</option>))}
          </select>
        </div>
      </div>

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

                <div className="nz-glass rounded-xl p-4 text-sm">
                  <div className="flex justify-between text-white/70"><span>Subtotal</span><span>${(open.totals?.subtotal||0).toFixed(2)}</span></div>
                  <div className="flex justify-between text-white/70"><span>Shipping</span><span>${(open.totals?.shipping||0).toFixed(2)}</span></div>
                  <div className="flex justify-between text-lg font-semibold mt-1 pt-2 border-t border-white/10"><span>Total</span><span className="nz-orange-text">${(open.totals?.total||0).toFixed(2)}</span></div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
