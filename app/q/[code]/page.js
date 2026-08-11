'use client'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { Check, X, Loader2, DollarSign, Calendar, Paperclip, MessageSquare, ArrowRight, AlertCircle, Download, Printer } from 'lucide-react'
import NzNav from '@/components/nz/nav'

const money = (v) => `$${(Math.round((Number(v) || 0) * 100) / 100).toFixed(2)}`

export default function PublicQuotePage() {
  const params = useParams()
  const router = useRouter()
  const code = String(params?.code || '').toUpperCase()

  const [q, setQ] = useState(null)
  const [loading, setLoading] = useState(true)
  // Separated errors: `loadErr` blocks the whole page (fatal — quote failed to
  // load or doesn't exist); `actionErr` is a soft inline error for a failed
  // Accept / Decline / Pay action — the quote stays on screen so the customer
  // can retry or reach out. Prior behaviour collapsed both into one state and
  // treated any pay failure as "Quote not found", which scared customers off.
  const [loadErr, setLoadErr] = useState('')
  const [actionErr, setActionErr] = useState('')
  const [busy, setBusy] = useState(null) // 'accept' | 'decline' | 'pay'
  const [showDecline, setShowDecline] = useState(false)
  const [note, setNote] = useState('')
  const [done, setDone] = useState(null) // 'accepted' | 'declined'

  useEffect(() => {
    if (!code) return
    ;(async () => {
      try {
        const r = await fetch(`/api/quote/public/${code}`, { cache: 'no-store' })
        const j = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(j.error || 'Quote not found')
        setQ(j)
      } catch (e) { setLoadErr(e.message) }
      setLoading(false)
    })()
  }, [code])

  const runAction = async (kind, url, body) => {
    setBusy(kind); setActionErr('')
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) {
        // Surface the underlying detail so Ashley + customer see something
        // actionable (e.g. Stripe misconfiguration) instead of "Failed".
        const parts = [j.error, j.detail].filter(v => v && typeof v === 'string')
        throw new Error(parts.join(' — ') || `Request failed (HTTP ${r.status})`)
      }
      return j
    } finally {
      setBusy(null)
    }
  }

  const accept = async () => {
    try {
      await runAction('accept', `/api/quote/public/${code}/accept`, { message: note })
      setDone('accepted')
      setQ(prev => ({ ...prev, status: 'accepted' }))
    } catch (e) { setActionErr(e.message) }
  }

  const decline = async () => {
    try {
      await runAction('decline', `/api/quote/public/${code}/decline`, { message: note })
      setDone('declined')
      setQ(prev => ({ ...prev, status: 'declined' }))
      setShowDecline(false)
    } catch (e) { setActionErr(e.message) }
  }

  const pay = async () => {
    try {
      const j = await runAction('pay', `/api/quote/public/${code}/pay`)
      if (j.paymentLink) {
        window.location.href = j.paymentLink
      } else {
        throw new Error('Payment link was not returned. Please try again in a moment or contact us.')
      }
    } catch (e) { setActionErr(e.message) }
  }

  if (loading) return (
    <div className="min-h-screen nz-ambient">
      <NzNav/>
      <div className="pt-32 text-center text-white/60"><Loader2 className="w-6 h-6 animate-spin inline"/> Loading…</div>
    </div>
  )

  if (loadErr || !q) return (
    <div className="min-h-screen nz-ambient">
      <NzNav/>
      <div className="pt-32 max-w-lg mx-auto px-5">
        <div className="nz-card p-8 text-center">
          <AlertCircle className="w-10 h-10 mx-auto text-amber-400"/>
          <div className="mt-3 text-lg font-semibold">Quote not found</div>
          <div className="text-white/60 text-sm mt-1">{loadErr || 'Please check the link.'}</div>
          <Link href="/" className="mt-6 inline-block nz-ghost-btn px-6 py-2.5 rounded-full text-sm">Back to home</Link>
        </div>
      </div>
    </div>
  )

  const t = q.totals || {}
  const isPaid = q.status === 'paid' || q.paymentStatus === 'paid'
  const isAccepted = q.status === 'accepted' || done === 'accepted'
  const isDeclined = q.status === 'declined' || done === 'declined'
  const isExpired = q.expiresAt && new Date(q.expiresAt) < new Date()
  const balance = t.deposit > 0 ? (t.remaining || 0) : (t.total || 0)

  return (
    <div className="min-h-screen nz-ambient">
      <NzNav/>

      {/* Print / download-friendly section */}
      <div className="pt-24 md:pt-28 pb-16 max-w-3xl mx-auto px-5">
        <motion.div initial={{opacity:0, y:12}} animate={{opacity:1, y:0}} transition={{duration:0.5}} className="nz-card overflow-hidden">
          {/* Hero */}
          <div className="relative p-6 md:p-8 border-b border-white/10 overflow-hidden">
            <div className="absolute -top-20 -right-20 w-64 h-64 rounded-full opacity-30" style={{background:'radial-gradient(circle,#7A102855,transparent 70%)'}}/>
            <div className="relative flex items-start justify-between gap-4 flex-wrap">
              <div>
                <div className="text-[10px] uppercase tracking-[0.24em] font-semibold text-[#A52443]">Your Custom Quote</div>
                <div className="mt-1 text-4xl md:text-5xl font-extrabold tracking-wider nz-orange-text">{q.code}</div>
                <div className="mt-2 text-sm text-white/70">Prepared for <b className="text-white">{q.customerName}</b> · {q.customerEmail}</div>
                {q.expiresAt && (
                  <div className={`mt-1 text-xs inline-flex items-center gap-1 ${isExpired ? 'text-red-400' : 'text-white/50'}`}>
                    <Calendar className="w-3 h-3"/> {isExpired ? 'Expired' : 'Valid until'} {new Date(q.expiresAt).toLocaleDateString('en-US', { year:'numeric', month:'short', day:'numeric' })}
                  </div>
                )}
              </div>
              <div className="flex flex-col items-end gap-1">
                <StatusBadge status={q.status}/>
                {isPaid && <div className="text-[10px] text-emerald-300 font-semibold">Paid in full ✓</div>}
              </div>
            </div>
          </div>

          {/* Items */}
          <div className="p-6 md:p-8 space-y-6">
            <div>
              <div className="text-[10px] uppercase tracking-[0.24em] text-white/50 mb-2">Items</div>
              <div className="rounded-xl border border-white/10 overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-white/[0.03] text-white/50 text-xs">
                    <tr><th className="text-left px-4 py-2.5">Item</th><th className="text-center px-3 py-2.5 w-16">Qty</th><th className="text-right px-3 py-2.5 w-24">Price</th><th className="text-right px-4 py-2.5 w-28">Line total</th></tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {(q.items||[]).map((it, i) => (
                      <tr key={i}>
                        <td className="px-4 py-3">{it.name || '—'}</td>
                        <td className="px-3 py-3 text-center">{it.qty}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{money(it.price)}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-medium">{money((Number(it.qty)||0)*(Number(it.price)||0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Totals */}
            <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.04] to-white/[0.01] p-5">
              <div className="grid sm:grid-cols-2 gap-5">
                <div className="space-y-1.5 tabular-nums text-sm">
                  <Row label="Subtotal" value={money(t.subtotal)}/>
                  {t.discount>0 && <Row label="Discount" value={`− ${money(t.discount)}`} color="text-[#A52443]"/>}
                  {t.tax>0      && <Row label="Tax" value={money(t.tax)}/>}
                  {t.shipping>0 && <Row label="Shipping" value={money(t.shipping)}/>}
                  {t.fees>0     && <Row label="Additional fees" value={money(t.fees)}/>}
                  {t.deposit>0  && <Row label="Amount already paid" value={`− ${money(t.deposit)}`} color="text-emerald-300"/>}
                </div>
                <div className="flex flex-col items-end justify-end">
                  <div className="text-[10px] uppercase tracking-[0.24em] text-white/50">{t.deposit>0 ? 'Balance due' : 'Total due'}</div>
                  <div className="text-4xl md:text-5xl font-extrabold nz-orange-text tabular-nums mt-1">{money(balance)}</div>
                  <div className="text-xs text-white/50 mt-1">Total value: {money(t.total)}</div>
                </div>
              </div>
            </div>

            {/* Customer-facing note */}
            {q.note && (
              <div className="p-4 rounded-xl border-l-4 border-[#A52443] bg-white/[0.03] text-sm text-white/85 whitespace-pre-wrap">{q.note}</div>
            )}

            {/* Attachments / mockups */}
            {q.attachments?.length > 0 && (
              <div>
                <div className="text-[10px] uppercase tracking-[0.24em] text-white/50 mb-2 inline-flex items-center gap-1.5"><Paperclip className="w-3 h-3"/>Mockups &amp; files</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {q.attachments.map((a, i) => {
                    const isImg = /\.(png|jpe?g|webp|gif|svg)$/i.test(a.filename || '') || (a.mime||'').startsWith('image/')
                    return (
                      <a key={i} href={a.url} target="_blank" rel="noopener noreferrer" className="group relative aspect-square rounded-xl overflow-hidden border border-white/10 hover:border-[#A52443]/50 bg-black/30 flex items-center justify-center">
                        {isImg ? (
                          <img src={a.url} alt={a.filename} className="absolute inset-0 w-full h-full object-cover"/>
                        ) : (
                          <div className="text-center p-4">
                            <Paperclip className="w-8 h-8 mx-auto text-white/40"/>
                            <div className="mt-1 text-[11px] text-white/60 break-all">{a.filename}</div>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/50 transition flex items-center justify-center">
                          <Download className="w-6 h-6 text-white opacity-0 group-hover:opacity-100 transition"/>
                        </div>
                      </a>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Action bar */}
            {done ? (
              <motion.div initial={{opacity:0, y:10}} animate={{opacity:1, y:0}} className={`p-5 rounded-2xl border ${done==='accepted' ? 'bg-emerald-500/10 border-emerald-500/40' : 'bg-red-500/10 border-red-500/40'}`}>
                <div className="flex items-center gap-3">
                  {done==='accepted' ? <Check className="w-6 h-6 text-emerald-300"/> : <X className="w-6 h-6 text-red-300"/>}
                  <div>
                    <div className="font-semibold">{done==='accepted' ? 'Quote accepted!' : 'Quote declined.'}</div>
                    <div className="text-xs text-white/60 mt-0.5">{done==='accepted' ? 'Ashley will be in touch shortly with next steps.' : 'Thanks for letting us know — reach out anytime if you change your mind.'}</div>
                  </div>
                </div>
                {done==='accepted' && balance > 0 && !isPaid && (
                  <button disabled={busy!=null} onClick={pay} className="mt-4 nz-orange-btn px-6 py-3 rounded-full text-sm font-semibold inline-flex items-center gap-2">
                    {busy==='pay' ? <><Loader2 className="w-4 h-4 animate-spin"/>Preparing…</> : <><DollarSign className="w-4 h-4"/>Pay {money(balance)} securely</>}
                  </button>
                )}
              </motion.div>
            ) : isPaid ? (
              <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/40 flex items-center gap-3">
                <Check className="w-6 h-6 text-emerald-300"/>
                <div>
                  <div className="font-semibold">Payment received — thank you!</div>
                  <div className="text-xs text-white/60">Your order is now in the queue.</div>
                </div>
              </div>
            ) : isExpired ? (
              <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/10">
                <div className="text-sm text-white/70">This quote has expired. Reply to the original email if you&apos;d still like to proceed.</div>
              </div>
            ) : isAccepted ? (
              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/40 text-sm">
                  <b className="text-emerald-300">Accepted.</b> Ready to pay?
                </div>
                {balance > 0 && (
                  <button disabled={busy!=null} onClick={pay} className="w-full nz-orange-btn px-6 py-4 rounded-full text-base font-semibold inline-flex items-center justify-center gap-2">
                    {busy==='pay' ? <><Loader2 className="w-5 h-5 animate-spin"/>Preparing checkout…</> : <><DollarSign className="w-5 h-5"/>Pay {money(balance)} securely with Stripe <ArrowRight className="w-4 h-4"/></>}
                  </button>
                )}
              </div>
            ) : isDeclined ? (
              <div className="p-5 rounded-2xl bg-red-500/10 border border-red-500/40 text-sm">
                <b className="text-red-300">Declined.</b> If you change your mind, just reply to the original email.
              </div>
            ) : (
              <>
                {showDecline ? (
                  <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] space-y-3">
                    <div className="text-sm font-medium">Let us know why (optional)</div>
                    <textarea value={note} onChange={e=>setNote(e.target.value)} rows={3} placeholder="e.g. Timing doesn't work / price is too high / I'll come back later…" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
                    <div className="flex gap-2 justify-end">
                      <button onClick={()=>setShowDecline(false)} className="nz-ghost-btn px-4 py-2 rounded-full text-xs">Cancel</button>
                      <button onClick={decline} disabled={busy!=null} className="nz-ghost-btn px-4 py-2 rounded-full text-xs border-red-500/40 text-red-300">
                        {busy==='decline' ? <><Loader2 className="w-3 h-3 animate-spin inline mr-1"/>Sending…</> : 'Send decline'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.24em] text-white/50 mb-1.5 inline-flex items-center gap-1.5"><MessageSquare className="w-3 h-3"/>Message to Ashley (optional)</div>
                      <textarea value={note} onChange={e=>setNote(e.target.value)} rows={2} placeholder="Any notes, sizes, ideas, questions…" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <button disabled={busy!=null} onClick={accept} className="flex-1 nz-orange-btn px-5 py-3.5 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2">
                        {busy==='accept' ? <><Loader2 className="w-4 h-4 animate-spin"/>Accepting…</> : <><Check className="w-4 h-4"/>Accept quote</>}
                      </button>
                      <button disabled={busy!=null} onClick={()=>setShowDecline(true)} className="nz-ghost-btn px-5 py-3.5 rounded-full text-sm border-red-500/30 text-red-300">
                        <X className="w-4 h-4 inline mr-1"/>Decline
                      </button>
                    </div>
                    {balance > 0 && (
                      <button disabled={busy!=null} onClick={pay} className="w-full text-sm text-[#A52443] hover:underline flex items-center justify-center gap-1 mt-1">
                        or pay {money(balance)} now with Stripe →
                      </button>
                    )}
                  </>
                )}
              </>
            )}

            {actionErr && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5"/>
                <div>
                  <div className="font-semibold">We couldn&apos;t complete that action.</div>
                  <div className="text-red-200/80 mt-0.5 text-xs">{actionErr}</div>
                  <div className="text-red-200/60 mt-1 text-[11px]">Your quote is still active — please try again or reply to the original email if the problem continues.</div>
                </div>
              </div>
            )}

            <div className="pt-3 mt-2 border-t border-white/5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/45">
              <span>Powered by <b className="text-white/70">Nomadz Gear</b> · St. Louis, MO</span>
              <button onClick={()=>window.print()} className="inline-flex items-center gap-1 hover:text-white transition"><Printer className="w-3 h-3"/>Print / Save PDF</button>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  )
}

function Row({ label, value, color }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-white/60 text-xs">{label}</span>
      <span className={`text-sm ${color || 'text-white'}`}>{value}</span>
    </div>
  )
}

function StatusBadge({ status }) {
  const map = {
    draft:      ['bg-white/10 text-white/70', 'Draft'],
    sent:       ['bg-sky-500/20 text-sky-300', 'Awaiting your response'],
    viewed:     ['bg-indigo-500/20 text-indigo-300', 'Viewed'],
    link_sent:  ['bg-emerald-500/20 text-emerald-300', 'Ready to pay'],
    accepted:   ['bg-teal-500/20 text-teal-300', 'Accepted'],
    declined:   ['bg-red-500/20 text-red-300', 'Declined'],
    paid:       ['bg-emerald-500/20 text-emerald-300', 'Paid'],
    converted:  ['bg-fuchsia-500/20 text-fuchsia-300', 'In production'],
    expired:    ['bg-white/5 text-white/50', 'Expired'],
    cancelled:  ['bg-red-500/20 text-red-300', 'Cancelled'],
  }
  const [cls, label] = map[status] || map.sent
  return <span className={`text-[10px] uppercase tracking-[0.22em] px-3 py-1 rounded-full ${cls}`}>{label}</span>
}
