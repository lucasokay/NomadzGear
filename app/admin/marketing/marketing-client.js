'use client'
import { useEffect, useState } from 'react'
import { Tag, Gift, Users, DollarSign, Loader2, Check, X, Sparkles } from 'lucide-react'

export default function MarketingClient({ initial }) {
  const [data, setData] = useState(initial)

  const refresh = async () => {
    const r = await fetch('/api/admin/coupons', { cache: 'no-store' })
    if (r.ok) { const j = await r.json(); setData({ coupons: j.coupons, usages: j.usages, grants: j.grants }) }
  }

  useEffect(() => {
    const t = setInterval(refresh, 15000)
    return () => clearInterval(t)
  }, [])

  const totalDiscount = (data.usages || []).reduce((s, u) => s + (u.discountAmount || 0), 0)
  const usedGrants = (data.grants || []).filter(g => g.used).length
  const openGrants = (data.grants || []).filter(g => !g.used).length

  return (
    <div>
      <div className="mb-8">
        <div className="text-xs uppercase tracking-[0.2em] text-[#ff8b3d]">Marketing</div>
        <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">Coupons &amp; Promotions</h1>
        <p className="text-white/50 text-sm mt-1">Track promo code usage and welcome-gift grants.</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <div className="nz-card p-5">
          <div className="text-[10px] uppercase tracking-widest text-white/50">Active coupons</div>
          <div className="mt-1 text-3xl font-semibold">{(data.coupons || []).filter(c => c.active !== false).length}</div>
          <div className="text-[11px] text-white/40 mt-1">Configurable in DB</div>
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
          <div className="text-[10px] uppercase tracking-widest text-white/50">Welcome gifts</div>
          <div className="mt-1 text-3xl font-semibold">{usedGrants} / {usedGrants + openGrants}</div>
          <div className="text-[11px] text-white/40 mt-1">used / issued</div>
        </div>
      </div>

      <div className="nz-card overflow-hidden mb-6">
        <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-[#ff8b3d]"/>
            <div className="text-xs uppercase tracking-widest text-white/60">Coupons</div>
          </div>
        </div>
        {(data.coupons || []).length === 0 ? (
          <div className="p-6 text-center text-white/40 text-sm">No coupons yet.</div>
        ) : (
          <div className="divide-y divide-white/5">
            {(data.coupons || []).map(c => (
              <div key={c.code} className="px-5 py-3 grid grid-cols-12 items-center gap-3">
                <div className="col-span-3 flex items-center gap-2">
                  <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{background:'linear-gradient(135deg,#ff6b1a,#ff8b3d)'}}><Gift className="w-4 h-4 text-black"/></div>
                  <div>
                    <div className="font-semibold tracking-widest">{c.code}</div>
                    <div className="text-[10px] text-white/50">{c.active !== false ? 'Active' : 'Inactive'}</div>
                  </div>
                </div>
                <div className="col-span-5 text-sm text-white/70 truncate">{c.description || '—'}</div>
                <div className="col-span-2 text-sm">{Math.round((c.discountPct || 0) * 100)}% off</div>
                <div className="col-span-2 text-[11px] text-white/50">{c.perCustomer ? 'One per customer' : 'Unlimited'}</div>
              </div>
            ))}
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
            <Gift className="w-4 h-4 text-[#ff8b3d]"/>
            <div className="text-xs uppercase tracking-widest text-white/60">Welcome grants (WELCOME10)</div>
          </div>
          {(data.grants || []).length === 0 ? (
            <div className="p-6 text-center text-white/40 text-sm">No welcome grants issued yet.</div>
          ) : (
            <div className="max-h-[420px] overflow-y-auto divide-y divide-white/5">
              {(data.grants || []).map(g => (
                <div key={g.id} className="px-4 py-2.5 text-xs flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-white/80 truncate">{g.customerEmail}</div>
                    <div className="text-white/40 text-[10px]">Issued {g.issuedAt ? new Date(g.issuedAt).toLocaleString() : '—'}</div>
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
    </div>
  )
}
