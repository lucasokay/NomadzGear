'use client'
import { useEffect, useMemo, useState } from 'react'
import { Star, Check, EyeOff, Trash2, User, Mail, Send, Loader2, RefreshCw, CheckCircle2, AlertCircle, Clock, DollarSign } from 'lucide-react'

const STATUS_STYLES = {
  approved: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  pending:  'text-amber-300 bg-amber-500/10 border-amber-500/30',
  hidden:   'text-white/50 bg-white/5 border-white/15',
  rejected: 'text-red-300 bg-red-500/10 border-red-500/30',
}

export default function ReviewsClient({ initial }) {
  const [tab, setTab] = useState('reviews') // 'reviews' | 'requests'
  const [reviews, setReviews] = useState(initial)
  const [statusFilter, setStatusFilter] = useState('all')
  const [starFilter, setStarFilter] = useState(0)

  // Review requests tab data
  const [requests, setRequests] = useState([])
  const [reqLoading, setReqLoading] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [feedback, setFeedback] = useState(null)

  const refresh = async () => {
    const r = await fetch('/api/admin/reviews', { cache: 'no-store' })
    if (r.ok) { const j = await r.json(); setReviews(j.reviews || []) }
  }

  const loadRequests = async () => {
    setReqLoading(true)
    try {
      const r = await fetch('/api/admin/review-requests', { cache: 'no-store' })
      if (r.ok) { const j = await r.json(); setRequests(j.orders || []) }
    } catch {}
    setReqLoading(false)
  }
  useEffect(() => { if (tab === 'requests') loadRequests() }, [tab])

  const notify = (type, text) => { setFeedback({ type, text }); setTimeout(() => setFeedback(null), 5000) }

  const setStatus = async (id, status) => {
    await fetch(`/api/admin/reviews/${id}`, { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ status }) })
    await refresh()
  }
  const remove = async (id) => {
    if (!confirm('Delete this review?')) return
    await fetch(`/api/admin/reviews/${id}`, { method: 'DELETE' })
    await refresh()
  }
  const sendRequest = async (orderId, orderCode) => {
    setBusyId(orderId)
    try {
      const r = await fetch(`/api/admin/orders/${orderId}/send-review-request`, { method: 'POST' })
      const j = await r.json()
      if (j.ok) notify('ok', `Review request emailed for ${orderCode}.`)
      else notify('error', j.error || 'Failed to send email')
      await loadRequests()
    } catch { notify('error', 'Network error') }
    setBusyId(null)
  }

  const filtered = useMemo(() => reviews.filter(r =>
    (statusFilter === 'all' || r.status === statusFilter) &&
    (starFilter === 0 || r.rating === starFilter)
  ), [reviews, statusFilter, starFilter])

  const requestsPending = requests.filter(r => !r.reviewSubmittedAt && (!r.reviewRequestSentAt || r.reviewRequestStatus === 'failed')).length

  return (
    <div>
      <div className="mb-6 flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Reviews</div>
          <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">
            {tab === 'reviews' ? `${reviews.length} customer review${reviews.length!==1?'s':''}` : `${requests.length} paid order${requests.length!==1?'s':''}`}
          </h1>
        </div>
        {tab === 'reviews' && (
          <div className="flex gap-2 flex-wrap items-center">
            <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs outline-none">
              <option value="all" className="bg-neutral-900">All statuses</option>
              <option value="pending" className="bg-neutral-900">Pending</option>
              <option value="approved" className="bg-neutral-900">Approved</option>
              <option value="hidden" className="bg-neutral-900">Hidden</option>
              <option value="rejected" className="bg-neutral-900">Rejected</option>
            </select>
            <select value={starFilter} onChange={e=>setStarFilter(Number(e.target.value))} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs outline-none">
              <option value={0} className="bg-neutral-900">All ratings</option>
              {[5,4,3,2,1].map(s => <option key={s} value={s} className="bg-neutral-900">{s} ★</option>)}
            </select>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="mb-5 inline-flex items-center gap-1 p-1 rounded-full bg-white/[0.04] border border-white/10">
        <button onClick={()=>setTab('reviews')}
          className={`px-4 py-1.5 rounded-full text-xs font-semibold tracking-widest uppercase transition ${tab==='reviews' ? 'bg-[#7A1028] text-white shadow' : 'text-white/60 hover:text-white'}`}>
          Reviews · {reviews.length}
        </button>
        <button onClick={()=>setTab('requests')}
          className={`px-4 py-1.5 rounded-full text-xs font-semibold tracking-widest uppercase transition inline-flex items-center gap-1.5 ${tab==='requests' ? 'bg-[#7A1028] text-white shadow' : 'text-white/60 hover:text-white'}`}>
          Review Requests
          {requestsPending > 0 && <span className="rounded-full bg-amber-500/25 text-amber-200 px-1.5 py-0.5 text-[10px] font-bold">{requestsPending}</span>}
        </button>
      </div>

      {feedback && (
        <div className={`mb-4 rounded-xl p-3 text-sm ${feedback.type==='ok'?'text-teal-300 bg-teal-500/5 border border-teal-500/30':'text-red-300 bg-red-500/5 border border-red-500/30'}`}>
          {feedback.text}
        </div>
      )}

      {tab === 'reviews' ? (
        filtered.length === 0 ? (
          <div className="nz-card p-10 text-center text-white/40 text-sm">No reviews match.</div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {filtered.map(r => (
              <div key={r.id} className="nz-card p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{background:'linear-gradient(135deg,#7A1028,#A52443)'}}><User className="w-3.5 h-3.5 text-black"/></div>
                    <div>
                      <div className="text-sm font-medium">{r.customerName}</div>
                      <div className="text-[10px] text-white/50 truncate max-w-[220px]">{r.customerEmail}</div>
                    </div>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full border ${STATUS_STYLES[r.status] || STATUS_STYLES.pending}`}>{r.status}</span>
                </div>
                <div className="flex items-center gap-0.5 text-[#A52443] mt-2">
                  {[1,2,3,4,5].map(i => <Star key={i} className={`w-3.5 h-3.5 ${i <= r.rating ? 'fill-current' : 'opacity-25'}`}/>)}
                </div>
                {r.imageDataUrl && <img src={r.imageDataUrl} alt="" className="w-full h-40 object-cover rounded-lg mt-3"/>}
                <p className="text-sm text-white/80 leading-relaxed mt-2">{r.text}</p>
                <div className="text-[10px] text-white/40 mt-1">
                  {new Date(r.createdAt).toLocaleString()}
                  {r.orderCode && <> · <span className="text-white/60">Order {r.orderCode}</span></>}
                </div>
                <div className="mt-3 flex gap-1 flex-wrap">
                  {r.status !== 'approved' && <button onClick={()=>setStatus(r.id, 'approved')} className="nz-ghost-btn rounded-full px-3 py-1.5 text-[11px] inline-flex items-center gap-1 text-emerald-300"><Check className="w-3 h-3"/>Approve</button>}
                  {r.status !== 'hidden'   && <button onClick={()=>setStatus(r.id, 'hidden')}   className="nz-ghost-btn rounded-full px-3 py-1.5 text-[11px] inline-flex items-center gap-1"><EyeOff className="w-3 h-3"/>Hide</button>}
                  {r.status !== 'rejected' && <button onClick={()=>setStatus(r.id, 'rejected')} className="nz-ghost-btn rounded-full px-3 py-1.5 text-[11px] inline-flex items-center gap-1 text-red-300"><AlertCircle className="w-3 h-3"/>Reject</button>}
                  <button onClick={()=>remove(r.id)} className="nz-ghost-btn rounded-full px-3 py-1.5 text-[11px] inline-flex items-center gap-1 text-red-300 hover:bg-red-500/10"><Trash2 className="w-3 h-3"/>Delete</button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        // REQUESTS TAB
        <div>
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs text-white/50">Paid orders with review-request status. Resend to any customer whose email failed or hasn&apos;t been sent yet.</p>
            <button onClick={loadRequests} className="nz-ghost-btn rounded-full px-3 py-1.5 text-[11px] inline-flex items-center gap-1"><RefreshCw className={`w-3 h-3 ${reqLoading ? 'animate-spin' : ''}`}/>Refresh</button>
          </div>
          {reqLoading ? (
            <div className="nz-card p-10 text-center text-white/40 text-sm"><Loader2 className="w-4 h-4 animate-spin inline mr-2"/>Loading paid orders…</div>
          ) : requests.length === 0 ? (
            <div className="nz-card p-10 text-center text-white/40 text-sm">No paid orders yet.</div>
          ) : (
            <div className="nz-card overflow-hidden">
              <div className="grid grid-cols-[1fr_1.4fr_1fr_1fr_140px] gap-3 px-4 py-2.5 text-[10px] uppercase tracking-widest text-white/50 border-b border-white/5 bg-white/[0.02]">
                <div>Order · Paid</div><div>Customer</div><div>Total</div><div>Request status</div><div className="text-right">Action</div>
              </div>
              <div className="divide-y divide-white/5 max-h-[640px] overflow-y-auto">
                {requests.map(r => {
                  const stat =
                    r.reviewSubmittedAt ? { text: 'Review received', style: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30', icon: CheckCircle2 }
                  : r.reviewRequestStatus === 'sent' ? { text: `Sent · ${new Date(r.reviewRequestSentAt).toLocaleDateString()}`, style: 'text-sky-300 bg-sky-500/10 border-sky-500/30', icon: Send }
                  : r.reviewRequestStatus === 'failed' ? { text: `Failed`, style: 'text-red-300 bg-red-500/10 border-red-500/30', icon: AlertCircle }
                  : { text: 'Not sent', style: 'text-white/60 bg-white/5 border-white/15', icon: Clock }
                  const Icon = stat.icon
                  return (
                    <div key={r.id} className="grid grid-cols-[1fr_1.4fr_1fr_1fr_140px] gap-3 px-4 py-3 items-center text-sm">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#A52443]">{r.code}</div>
                        <div className="text-[10px] text-white/40">{r.paidAt ? new Date(r.paidAt).toLocaleDateString() : '—'}</div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs truncate">{r.customerName || '—'}</div>
                        <div className="text-[10px] text-white/50 truncate flex items-center gap-1"><Mail className="w-3 h-3"/>{r.customerEmail || '—'}</div>
                      </div>
                      <div className="text-xs text-white/80 inline-flex items-center gap-1"><DollarSign className="w-3 h-3 text-white/40"/>{Number(r.totals?.total || 0).toFixed(2)}</div>
                      <div>
                        <span className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border ${stat.style}`}>
                          <Icon className="w-3 h-3"/>{stat.text}
                        </span>
                        {r.reviewRequestError && <div className="text-[10px] text-red-300/70 mt-1 truncate">{r.reviewRequestError}</div>}
                      </div>
                      <div className="text-right">
                        {r.reviewSubmittedAt ? (
                          <span className="text-[11px] text-emerald-300">— done —</span>
                        ) : !r.customerEmail ? (
                          <span className="text-[11px] text-white/40">no email</span>
                        ) : (
                          <button
                            disabled={busyId === r.id}
                            onClick={() => sendRequest(r.id, r.code)}
                            className="nz-orange-btn rounded-full px-3 py-1.5 text-[11px] inline-flex items-center gap-1 disabled:opacity-60">
                            {busyId === r.id ? <><Loader2 className="w-3 h-3 animate-spin"/>Sending…</> : <><Send className="w-3 h-3"/>{r.reviewRequestSentAt ? 'Resend' : 'Send'}</>}
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
