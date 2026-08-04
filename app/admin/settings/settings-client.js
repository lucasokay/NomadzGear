'use client'
import { useState } from 'react'
import { Save, Check, Loader2 } from 'lucide-react'

export default function SettingsClient({ initial }) {
  const [s, setS] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const save = async () => {
    setSaving(true); setSaved(false)
    try {
      const r = await fetch('/api/admin/settings', { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify(s) })
      if (r.ok) { setSaved(true); setTimeout(()=>setSaved(false), 2000) }
    } finally { setSaving(false) }
  }

  const update = (k, v) => setS(prev => ({ ...prev, [k]: v }))
  const updateNested = (obj, k, v) => setS(prev => ({ ...prev, [obj]: { ...(prev[obj]||{}), [k]: v } }))

  return (
    <div>
      <div className="mb-8 flex items-end justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Settings</div>
          <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">Site & Payment</h1>
        </div>
        <button onClick={save} disabled={saving} className="nz-orange-btn px-5 py-2.5 rounded-full text-sm inline-flex items-center gap-2">
          {saving ? <><Loader2 className="w-4 h-4 animate-spin"/>Saving…</> : saved ? <><Check className="w-4 h-4"/>Saved</> : <><Save className="w-4 h-4"/>Save changes</>}
        </button>
      </div>

      <div className="space-y-4">
        <div className="nz-card p-5">
          <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Sales Tax</div>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={s.applySalesTax !== false}
              onChange={e => update('applySalesTax', e.target.checked)}
              className="mt-1 accent-[#7A1028] w-4 h-4"
            />
            <span>
              <span className="block text-sm font-semibold">Apply sales tax to checkouts</span>
              <span className="block text-[11px] text-white/50 mt-0.5">
                When ON, every Stripe checkout (main cart, quote pay links, custom mockups, custom checkout) uses <b>Stripe Tax</b> to add jurisdiction-correct sales tax on top of the totals. When OFF, no tax is charged.
              </span>
            </span>
          </label>
        </div>

        <div className="nz-card p-5">
          <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Payment recipients</div>
          <div className="grid md:grid-cols-3 gap-3">
            {['venmo','cashapp','zelle'].map(k => (
              <div key={k}>
                <label className="text-[11px] uppercase tracking-widest text-white/50">{k}</label>
                <input value={s[k]||''} onChange={e=>update(k, e.target.value)} className="mt-1 w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
              </div>
            ))}
          </div>
          <div className="text-[11px] text-white/40 mt-2">These appear on the customer checkout page for manual payment methods.</div>
        </div>

        <div className="nz-card p-5">
          <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Hero section</div>
          <div className="grid gap-3">
            <div>
              <label className="text-[11px] uppercase tracking-widest text-white/50">Headline</label>
              <input value={s.hero?.headline||''} onChange={e=>updateNested('hero','headline',e.target.value)} className="mt-1 w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
            </div>
            <div>
              <label className="text-[11px] uppercase tracking-widest text-white/50">Subheadline</label>
              <textarea value={s.hero?.subheadline||''} onChange={e=>updateNested('hero','subheadline',e.target.value)} rows={2} className="mt-1 w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
            </div>
          </div>
        </div>

        <div className="nz-card p-5">
          <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Business info</div>
          <div className="grid md:grid-cols-2 gap-3">
            {['phone','email','address','hours'].map(k => (
              <div key={k}>
                <label className="text-[11px] uppercase tracking-widest text-white/50">{k}</label>
                <input value={s.businessInfo?.[k]||''} onChange={e=>updateNested('businessInfo',k,e.target.value)} className="mt-1 w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
