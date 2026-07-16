'use client'
import { useMemo, useState } from 'react'
import { Star, Check, EyeOff, Trash2, Filter, User } from 'lucide-react'

const STATUS_STYLES = {
  approved: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  pending:  'text-yellow-300 bg-yellow-500/10 border-yellow-500/30',
  hidden:   'text-white/50 bg-white/5 border-white/15',
  rejected: 'text-red-300 bg-red-500/10 border-red-500/30',
}

export default function ReviewsClient({ initial }) {
  const [reviews, setReviews] = useState(initial)
  const [statusFilter, setStatusFilter] = useState('all')
  const [starFilter, setStarFilter] = useState(0)

  const refresh = async () => {
    const r = await fetch('/api/admin/reviews', { cache: 'no-store' })
    if (r.ok) { const j = await r.json(); setReviews(j.reviews || []) }
  }

  const setStatus = async (id, status) => {
    await fetch(`/api/admin/reviews/${id}`, { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ status }) })
    await refresh()
  }
  const remove = async (id) => {
    if (!confirm('Delete this review?')) return
    await fetch(`/api/admin/reviews/${id}`, { method: 'DELETE' })
    await refresh()
  }

  const filtered = useMemo(() => {
    return reviews.filter(r =>
      (statusFilter === 'all' || r.status === statusFilter) &&
      (starFilter === 0 || r.rating === starFilter)
    )
  }, [reviews, statusFilter, starFilter])

  return (
    <div>
      <div className="mb-6 flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-[#ff8b3d]">Reviews</div>
          <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">{reviews.length} customer review{reviews.length!==1?'s':''}</h1>
        </div>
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
      </div>

      {filtered.length === 0 ? (
        <div className="nz-card p-10 text-center text-white/40 text-sm">No reviews match.</div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map(r => (
            <div key={r.id} className="nz-card p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{background:'linear-gradient(135deg,#ff6b1a,#ff8b3d)'}}><User className="w-3.5 h-3.5 text-black"/></div>
                  <div>
                    <div className="text-sm font-medium">{r.customerName}</div>
                    <div className="text-[10px] text-white/50 truncate max-w-[220px]">{r.customerEmail}</div>
                  </div>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded-full border ${STATUS_STYLES[r.status] || STATUS_STYLES.pending}`}>{r.status}</span>
              </div>
              <div className="flex items-center gap-0.5 text-[#ff8b3d] mt-2">
                {[1,2,3,4,5].map(i => <Star key={i} className={`w-3.5 h-3.5 ${i <= r.rating ? 'fill-current' : 'opacity-25'}`}/>)}
              </div>
              {r.imageDataUrl && <img src={r.imageDataUrl} alt="" className="w-full h-40 object-cover rounded-lg mt-3"/>}
              <p className="text-sm text-white/80 leading-relaxed mt-2">{r.text}</p>
              <div className="text-[10px] text-white/40 mt-1">{new Date(r.createdAt).toLocaleString()}</div>
              <div className="mt-3 flex gap-1 flex-wrap">
                {r.status !== 'approved' && <button onClick={()=>setStatus(r.id, 'approved')} className="nz-ghost-btn rounded-full px-3 py-1.5 text-[11px] inline-flex items-center gap-1 text-emerald-300"><Check className="w-3 h-3"/>Approve</button>}
                {r.status !== 'hidden'   && <button onClick={()=>setStatus(r.id, 'hidden')}   className="nz-ghost-btn rounded-full px-3 py-1.5 text-[11px] inline-flex items-center gap-1"><EyeOff className="w-3 h-3"/>Hide</button>}
                <button onClick={()=>remove(r.id)} className="nz-ghost-btn rounded-full px-3 py-1.5 text-[11px] inline-flex items-center gap-1 text-red-300 hover:bg-red-500/10"><Trash2 className="w-3 h-3"/>Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
