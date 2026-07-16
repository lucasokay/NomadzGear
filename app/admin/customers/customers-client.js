'use client'
import { useState, useMemo } from 'react'
import { Users, Search, ShieldCheck, Mail, Phone, Calendar, DollarSign, Package } from 'lucide-react'

export default function CustomersClient({ initial }) {
  const [q, setQ] = useState('')
  const list = useMemo(() => {
    const term = q.trim().toLowerCase()
    if (!term) return initial
    return initial.filter(c =>
      (c.email || '').toLowerCase().includes(term) ||
      (c.name || '').toLowerCase().includes(term) ||
      (c.phone || '').toLowerCase().includes(term)
    )
  }, [q, initial])

  return (
    <div>
      <div className="mb-8 flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-[#ff8b3d]">Customers</div>
          <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">{initial.length} account{initial.length !== 1 ? 's' : ''}</h1>
          <p className="text-white/50 text-sm mt-1 inline-flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-teal-400"/>Passwords are hashed with bcrypt and never displayed here.</p>
        </div>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
          <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search by name, email, phone…" className="pl-10 bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#ff8b3d] w-72"/>
        </div>
      </div>

      <div className="nz-card overflow-hidden">
        {list.length === 0 ? (
          <div className="p-10 text-center text-white/40">No customers match.</div>
        ) : (
          <div className="divide-y divide-white/5">
            {list.map(c => (
              <div key={c.id} className="grid grid-cols-12 gap-3 px-5 py-3.5 items-center">
                <div className="col-span-4">
                  <div className="font-medium truncate">{c.name || 'Unnamed'}</div>
                  <div className="text-xs text-white/50 inline-flex items-center gap-1 truncate"><Mail className="w-3 h-3"/>{c.email}</div>
                </div>
                <div className="col-span-3 text-xs text-white/60 flex items-center gap-1 truncate">
                  {c.phone ? <><Phone className="w-3 h-3"/>{c.phone}</> : <span className="text-white/30">No phone</span>}
                </div>
                <div className="col-span-2 text-xs">
                  <div className="inline-flex items-center gap-1 text-white/70"><Package className="w-3 h-3"/>{c.activity?.orders || 0} order{c.activity?.orders !== 1 ? 's' : ''}</div>
                  <div className="inline-flex items-center gap-1 text-teal-300 mt-1"><DollarSign className="w-3 h-3"/>${(c.activity?.totalSpent || 0).toFixed(2)}</div>
                </div>
                <div className="col-span-3 text-xs text-white/50">
                  <div className="inline-flex items-center gap-1"><Calendar className="w-3 h-3"/>Joined {new Date(c.createdAt).toLocaleDateString()}</div>
                  {c.activity?.lastAt && <div className="text-white/40 mt-1">Last order {new Date(c.activity.lastAt).toLocaleDateString()}</div>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
