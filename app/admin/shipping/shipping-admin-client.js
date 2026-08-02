'use client'
import { useEffect, useState } from 'react'
import { Loader2, Save, Package, Truck, Plus, Trash2, AlertTriangle, Check, X, Info, KeyRound, Settings2, Link as LinkIcon } from 'lucide-react'

const inputCls = 'w-full bg-black/50 border border-white/15 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443] transition'

export default function ShippingAdminClient() {
  const [tab, setTab] = useState('settings')
  const [loading, setLoading] = useState(true)
  const [settings, setSettings] = useState(null)
  const [profiles, setProfiles] = useState([])
  const [flash, setFlash] = useState(null)
  const [saving, setSaving] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const [s, p] = await Promise.all([
        fetch('/api/admin/shipping/settings', { credentials: 'include', cache: 'no-store' }).then(r => r.json()),
        fetch('/api/admin/shipping/profiles', { credentials: 'include', cache: 'no-store' }).then(r => r.json()),
      ])
      setSettings(s)
      setProfiles(p.profiles || [])
    } catch (e) { setFlash({ ok: false, msg: 'Failed to load: ' + e.message }) }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const saveSettings = async () => {
    setSaving(true)
    try {
      const r = await fetch('/api/admin/shipping/settings', {
        method: 'PUT', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Save failed')
      setSettings(j.settings)
      setFlash({ ok: true, msg: 'Shipping settings saved.' })
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setSaving(false); setTimeout(() => setFlash(null), 3500)
  }

  if (loading || !settings) return <div className="p-14 text-center text-white/50 text-sm inline-flex items-center gap-2 w-full justify-center"><Loader2 className="w-4 h-4 animate-spin"/> Loading…</div>

  const senderReady = !!(settings.sender && settings.sender.street1 && settings.sender.city && settings.sender.state && settings.sender.zip)

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Shipping · EasyPost</div>
          <h1 className="mt-1 text-3xl font-semibold">Shipping Settings</h1>
          <p className="text-sm text-white/60 mt-1">Manage the sender address, carriers, package defaults, and shipping profiles used across all physical products.</p>
        </div>
      </div>

      {/* Health strip */}
      <div className="nz-card p-4 flex items-center gap-4 flex-wrap">
        <StatusPill label="EasyPost API key" ok={settings.configured} bad="Missing"/>
        <StatusPill label={`Mode: ${settings.mode}`} ok={settings.mode === 'production' ? 'live' : 'test'} tone="neutral"/>
        <StatusPill label="Webhook secret" ok={settings.webhookSecretConfigured} bad="Missing"/>
        <StatusPill label="Sender address" ok={senderReady} bad="Incomplete"/>
        <StatusPill label="Mock rates in dev" ok={settings.mockAllowed} tone="neutral" trueLabel="Allowed" falseLabel="Off"/>
        <div className="ml-auto text-[10px] text-white/40">API keys are stored server-side only, in env vars.</div>
      </div>

      {!settings.configured && (
        <div className="nz-card p-4 border-amber-500/30 bg-amber-500/5">
          <div className="text-amber-300 text-sm inline-flex items-center gap-2"><AlertTriangle className="w-4 h-4"/> EasyPost is not configured.</div>
          <p className="text-xs text-white/70 mt-2 leading-relaxed">
            Add <code className="font-mono text-white/85">EASYPOST_TEST_API_KEY</code> (and later <code className="font-mono text-white/85">EASYPOST_PRODUCTION_API_KEY</code>) to your project environment variables. The webhook secret <code className="font-mono text-white/85">EASYPOST_WEBHOOK_SECRET</code> is already generated. While unconfigured, live rates are disabled — in dev, mock rates are shown clearly labelled.
          </p>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-white/5">
        <button onClick={() => setTab('settings')} className={`px-4 py-2.5 text-xs inline-flex items-center gap-1.5 border-b-2 -mb-px transition ${tab === 'settings' ? 'border-[#A52443] text-white' : 'border-transparent text-white/50 hover:text-white'}`}><Settings2 className="w-3.5 h-3.5"/> Settings</button>
        <button onClick={() => setTab('profiles')} className={`px-4 py-2.5 text-xs inline-flex items-center gap-1.5 border-b-2 -mb-px transition ${tab === 'profiles' ? 'border-[#A52443] text-white' : 'border-transparent text-white/50 hover:text-white'}`}><Package className="w-3.5 h-3.5"/> Shipping Profiles</button>
      </div>

      {flash && <div className={`rounded-lg border px-4 py-2.5 text-sm ${flash.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/10 border-red-500/30 text-red-300'}`}>{flash.msg}</div>}

      {tab === 'settings' && (
        <div className="space-y-5">
          {/* Sender */}
          <Section title="Sender Address" hint="Used as the origin address for every EasyPost shipment. Required before live rates or labels can be requested.">
            <div className="grid md:grid-cols-2 gap-3">
              <Field label="Sender Name"><input value={settings.sender?.name || ''} onChange={e => setSettings({ ...settings, sender: { ...(settings.sender || {}), name: e.target.value } })} className={inputCls}/></Field>
              <Field label="Company Name"><input value={settings.sender?.company || ''} onChange={e => setSettings({ ...settings, sender: { ...(settings.sender || {}), company: e.target.value } })} className={inputCls}/></Field>
              <Field label="Street Address 1"><input value={settings.sender?.street1 || ''} onChange={e => setSettings({ ...settings, sender: { ...(settings.sender || {}), street1: e.target.value } })} className={inputCls}/></Field>
              <Field label="Street Address 2"><input value={settings.sender?.street2 || ''} onChange={e => setSettings({ ...settings, sender: { ...(settings.sender || {}), street2: e.target.value } })} className={inputCls}/></Field>
              <Field label="City"><input value={settings.sender?.city || ''} onChange={e => setSettings({ ...settings, sender: { ...(settings.sender || {}), city: e.target.value } })} className={inputCls}/></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="State"><input value={settings.sender?.state || ''} onChange={e => setSettings({ ...settings, sender: { ...(settings.sender || {}), state: e.target.value.toUpperCase().slice(0,2) } })} className={`${inputCls} uppercase`} maxLength={2}/></Field>
                <Field label="ZIP"><input value={settings.sender?.zip || ''} onChange={e => setSettings({ ...settings, sender: { ...(settings.sender || {}), zip: e.target.value } })} className={inputCls}/></Field>
              </div>
              <Field label="Country"><input value={settings.sender?.country || 'US'} onChange={e => setSettings({ ...settings, sender: { ...(settings.sender || {}), country: e.target.value.toUpperCase().slice(0,2) } })} className={`${inputCls} uppercase`} maxLength={2}/></Field>
              <Field label="Phone"><input value={settings.sender?.phone || ''} onChange={e => setSettings({ ...settings, sender: { ...(settings.sender || {}), phone: e.target.value } })} className={inputCls}/></Field>
              <Field label="Email"><input value={settings.sender?.email || ''} onChange={e => setSettings({ ...settings, sender: { ...(settings.sender || {}), email: e.target.value } })} className={inputCls}/></Field>
            </div>
          </Section>

          <Section title="Package Defaults" hint="Fallback dimensions when a product/profile has none. Ounces + inches.">
            <div className="grid md:grid-cols-4 gap-3">
              <Field label="Default Length (in)"><input type="number" step="0.1" value={settings.defaults?.lengthIn ?? 12} onChange={e => setSettings({ ...settings, defaults: { ...(settings.defaults || {}), lengthIn: Number(e.target.value) } })} className={inputCls}/></Field>
              <Field label="Default Width (in)"><input type="number" step="0.1" value={settings.defaults?.widthIn ?? 10} onChange={e => setSettings({ ...settings, defaults: { ...(settings.defaults || {}), widthIn: Number(e.target.value) } })} className={inputCls}/></Field>
              <Field label="Default Height (in)"><input type="number" step="0.1" value={settings.defaults?.heightIn ?? 1} onChange={e => setSettings({ ...settings, defaults: { ...(settings.defaults || {}), heightIn: Number(e.target.value) } })} className={inputCls}/></Field>
              <Field label="Default Weight (oz)"><input type="number" step="0.1" value={settings.defaults?.weightOz ?? 8} onChange={e => setSettings({ ...settings, defaults: { ...(settings.defaults || {}), weightOz: Number(e.target.value) } })} className={inputCls}/></Field>
            </div>
            <div className="grid md:grid-cols-2 gap-3 mt-3">
              <Field label="Weight Unit">
                <select value={settings.defaults?.weightUnit || 'oz'} onChange={e => setSettings({ ...settings, defaults: { ...(settings.defaults || {}), weightUnit: e.target.value } })} className={inputCls}>
                  <option value="oz">Ounces (oz)</option><option value="lb">Pounds (lb)</option>
                </select>
              </Field>
              <Field label="Dimension Unit">
                <select value={settings.defaults?.dimensionUnit || 'in'} onChange={e => setSettings({ ...settings, defaults: { ...(settings.defaults || {}), dimensionUnit: e.target.value } })} className={inputCls}>
                  <option value="in">Inches (in)</option><option value="cm">Centimeters (cm)</option>
                </select>
              </Field>
            </div>
          </Section>

          <Section title="Carriers & Services" hint="Only enabled carriers appear in customer rate selection. Phase 5A supports USPS + UPS.">
            <div className="flex items-center flex-wrap gap-2">
              {['USPS', 'UPS', 'FedEx', 'DHL'].map(c => {
                const on = (settings.enabledCarriers || []).includes(c)
                return (
                  <button key={c} onClick={() => setSettings({ ...settings, enabledCarriers: on ? (settings.enabledCarriers || []).filter(x => x !== c) : [...(settings.enabledCarriers || []), c] })} className={`px-3 py-1.5 rounded-md text-xs border transition ${on ? 'bg-[#A52443]/20 border-[#A52443]/50 text-white' : 'bg-white/5 border-white/10 text-white/60 hover:bg-white/10'}`}>
                    {c}
                  </button>
                )
              })}
            </div>
          </Section>

          <Section title="Local Pickup">
            <label className="flex items-center gap-2 text-sm mb-3"><input type="checkbox" checked={settings.localPickupEnabled !== false} onChange={e => setSettings({ ...settings, localPickupEnabled: e.target.checked })} className="accent-[#A52443]"/> Enable local pickup at checkout</label>
            <Field label="Pickup Instructions"><textarea value={settings.localPickupInstructions || ''} onChange={e => setSettings({ ...settings, localPickupInstructions: e.target.value })} rows={3} className={inputCls}/></Field>
          </Section>

          <Section title="Label Options">
            <div className="grid md:grid-cols-2 gap-3">
              <Field label="Label Format">
                <select value={settings.labelFormat || 'PDF'} onChange={e => setSettings({ ...settings, labelFormat: e.target.value })} className={inputCls}>
                  <option>PDF</option><option>PNG</option><option>ZPL</option>
                </select>
              </Field>
              <Field label="Label Size">
                <select value={settings.labelSize || '4x6'} onChange={e => setSettings({ ...settings, labelSize: e.target.value })} className={inputCls}>
                  <option value="4x6">4×6</option><option value="8.5x11">8.5×11</option>
                </select>
              </Field>
            </div>
            <div className="grid md:grid-cols-2 gap-3 mt-3">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.autoEmailTracking !== false} onChange={e => setSettings({ ...settings, autoEmailTracking: e.target.checked })} className="accent-[#A52443]"/> Auto-email tracking when label is purchased</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.autoUpdateOrderStatus !== false} onChange={e => setSettings({ ...settings, autoUpdateOrderStatus: e.target.checked })} className="accent-[#A52443]"/> Auto-update order status from tracking events</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!settings.insuranceEnabled} onChange={e => setSettings({ ...settings, insuranceEnabled: e.target.checked })} className="accent-[#A52443]"/> Include insurance</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!settings.signatureRequired} onChange={e => setSettings({ ...settings, signatureRequired: e.target.checked })} className="accent-[#A52443]"/> Require signature on delivery</label>
            </div>
          </Section>

          <Section title="Markup & Free Shipping">
            <div className="grid md:grid-cols-3 gap-3">
              <Field label="Markup Type">
                <select value={settings.markupType || 'none'} onChange={e => setSettings({ ...settings, markupType: e.target.value })} className={inputCls}>
                  <option value="none">No Markup</option>
                  <option value="flat">Flat Amount ($)</option>
                  <option value="percentage">Percentage (%)</option>
                </select>
              </Field>
              <Field label="Markup Value"><input type="number" step="0.01" min="0" value={settings.markupValue || 0} onChange={e => setSettings({ ...settings, markupValue: Number(e.target.value) })} className={inputCls} disabled={(settings.markupType || 'none') === 'none'}/></Field>
              <Field label="Free Shipping Over ($)" hint={<span className="text-[10px] text-white/40">0 = disabled</span>}><input type="number" step="0.01" min="0" value={settings.freeShippingThreshold || 0} onChange={e => setSettings({ ...settings, freeShippingThreshold: Number(e.target.value) })} className={inputCls}/></Field>
            </div>
          </Section>

          <div className="flex items-center justify-end gap-2">
            <button onClick={saveSettings} disabled={saving} className="nz-primary-btn rounded-lg px-5 py-2.5 text-xs inline-flex items-center gap-1.5">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Save className="w-3.5 h-3.5"/>} Save Settings
            </button>
          </div>
        </div>
      )}

      {tab === 'profiles' && <ProfilesPanel profiles={profiles} reload={load} setFlash={setFlash}/>}
    </div>
  )
}

function ProfilesPanel({ profiles, reload, setFlash }) {
  const [newP, setNewP] = useState({ key: '', name: '', weightOz: 8, lengthIn: 12, widthIn: 10, heightIn: 1, packageType: 'Parcel', shipsSeparately: false })
  const [busy, setBusy] = useState(false)

  const add = async () => {
    if (!newP.name || !newP.key) { setFlash({ ok: false, msg: 'Name and key are required.' }); return }
    setBusy(true)
    try {
      const r = await fetch('/api/admin/shipping/profiles', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(newP) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      setNewP({ key: '', name: '', weightOz: 8, lengthIn: 12, widthIn: 10, heightIn: 1, packageType: 'Parcel', shipsSeparately: false })
      setFlash({ ok: true, msg: 'Profile added.' })
      await reload()
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setBusy(false); setTimeout(() => setFlash(null), 3500)
  }
  const patch = async (id, updates) => {
    try {
      const r = await fetch(`/api/admin/shipping/profiles/${id}`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updates) })
      if (!r.ok) throw new Error((await r.json()).error || 'Failed')
      await reload()
    } catch (e) { setFlash({ ok: false, msg: e.message }); setTimeout(() => setFlash(null), 3000) }
  }
  const remove = async (id) => {
    if (!confirm('Delete this profile?')) return
    try {
      const r = await fetch(`/api/admin/shipping/profiles/${id}`, { method: 'DELETE', credentials: 'include' })
      if (!r.ok) throw new Error((await r.json()).error || 'Failed')
      await reload()
    } catch (e) { setFlash({ ok: false, msg: e.message }); setTimeout(() => setFlash(null), 3000) }
  }

  return (
    <div className="space-y-4">
      <Section title="New Profile" hint="Profiles standardize weight and dimensions for a product type. Product-level fields override the profile.">
        <div className="grid md:grid-cols-4 gap-3">
          <Field label="Key (slug)"><input value={newP.key} onChange={e => setNewP({ ...newP, key: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })} className={`${inputCls} font-mono`} placeholder="beanie"/></Field>
          <Field label="Name"><input value={newP.name} onChange={e => setNewP({ ...newP, name: e.target.value })} className={inputCls} placeholder="Beanie"/></Field>
          <Field label="Weight (oz)"><input type="number" step="0.1" value={newP.weightOz} onChange={e => setNewP({ ...newP, weightOz: Number(e.target.value) })} className={inputCls}/></Field>
          <Field label="Package Type">
            <select value={newP.packageType} onChange={e => setNewP({ ...newP, packageType: e.target.value })} className={inputCls}>
              <option>Parcel</option><option>Envelope</option><option>Flat</option><option>Rectangular</option>
            </select>
          </Field>
          <Field label="Length (in)"><input type="number" step="0.1" value={newP.lengthIn} onChange={e => setNewP({ ...newP, lengthIn: Number(e.target.value) })} className={inputCls}/></Field>
          <Field label="Width (in)"><input type="number" step="0.1" value={newP.widthIn} onChange={e => setNewP({ ...newP, widthIn: Number(e.target.value) })} className={inputCls}/></Field>
          <Field label="Height (in)"><input type="number" step="0.1" value={newP.heightIn} onChange={e => setNewP({ ...newP, heightIn: Number(e.target.value) })} className={inputCls}/></Field>
          <div className="flex items-end pb-2.5">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={newP.shipsSeparately} onChange={e => setNewP({ ...newP, shipsSeparately: e.target.checked })} className="accent-[#A52443]"/> Ships separately</label>
          </div>
        </div>
        <div className="mt-3 flex justify-end">
          <button onClick={add} disabled={busy} className="nz-primary-btn rounded-lg px-4 py-2 text-xs inline-flex items-center gap-1.5">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Plus className="w-3.5 h-3.5"/>} Add Profile
          </button>
        </div>
      </Section>

      <div className="nz-card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="text-[10px] uppercase tracking-widest text-white/50 border-b border-white/5">
            <tr>
              <th className="text-left px-3 py-3">Profile</th>
              <th className="text-left px-3 py-3">Weight</th>
              <th className="text-left px-3 py-3">Dimensions</th>
              <th className="text-left px-3 py-3">Package</th>
              <th className="text-left px-3 py-3">Ships Sep.</th>
              <th className="text-left px-3 py-3">Active</th>
              <th className="px-3 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {profiles.length === 0 && <tr><td colSpan={7} className="p-14 text-center text-white/60 text-sm">No profiles yet. Defaults auto-seed on first use.</td></tr>}
            {profiles.map(p => (
              <tr key={p.id} className="border-b border-white/5 last:border-none hover:bg-white/5">
                <td className="px-3 py-3">
                  <div className="font-medium">{p.name}</div>
                  <div className="text-[10px] text-white/40 font-mono">{p.key}</div>
                </td>
                <td className="px-3 py-3">
                  <input type="number" step="0.1" defaultValue={p.weightOz} onBlur={e => Number(e.target.value) !== p.weightOz && patch(p.id, { weightOz: Number(e.target.value) })} className="w-20 bg-transparent border border-white/10 rounded px-2 py-1 text-xs"/> oz
                </td>
                <td className="px-3 py-3 text-xs">
                  <input type="number" step="0.1" defaultValue={p.lengthIn} onBlur={e => Number(e.target.value) !== p.lengthIn && patch(p.id, { lengthIn: Number(e.target.value) })} className="w-14 bg-transparent border border-white/10 rounded px-1.5 py-1"/> ×
                  <input type="number" step="0.1" defaultValue={p.widthIn}  onBlur={e => Number(e.target.value) !== p.widthIn  && patch(p.id, { widthIn:  Number(e.target.value) })} className="w-14 bg-transparent border border-white/10 rounded px-1.5 py-1 mx-1"/> ×
                  <input type="number" step="0.1" defaultValue={p.heightIn} onBlur={e => Number(e.target.value) !== p.heightIn && patch(p.id, { heightIn: Number(e.target.value) })} className="w-14 bg-transparent border border-white/10 rounded px-1.5 py-1"/> in
                </td>
                <td className="px-3 py-3 text-xs text-white/70">{p.packageType}</td>
                <td className="px-3 py-3"><input type="checkbox" checked={!!p.shipsSeparately} onChange={e => patch(p.id, { shipsSeparately: e.target.checked })} className="accent-[#A52443]"/></td>
                <td className="px-3 py-3"><input type="checkbox" checked={p.active !== false} onChange={e => patch(p.id, { active: e.target.checked })} className="accent-[#A52443]"/></td>
                <td className="px-3 py-3 text-right">
                  <button onClick={() => remove(p.id)} className="w-7 h-7 inline-flex items-center justify-center rounded hover:bg-red-500/15 text-red-400 hover:text-red-300"><Trash2 className="w-3.5 h-3.5"/></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Section({ title, hint, children }) {
  return (
    <div className="nz-card p-5">
      <div className="mb-4">
        <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">{title}</div>
        {hint && <p className="text-xs text-white/50 mt-1">{hint}</p>}
      </div>
      {children}
    </div>
  )
}
function Field({ label, hint, children }) {
  return (
    <label className="block">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] uppercase tracking-widest text-white/60">{label}</span>
        {hint}
      </div>
      {children}
    </label>
  )
}
function StatusPill({ label, ok, bad = 'Missing', trueLabel = 'Configured', falseLabel = null, tone = 'default' }) {
  const isOk = !!ok
  const cls = tone === 'neutral'
    ? 'bg-white/5 border-white/10 text-white/70'
    : (isOk ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' : 'bg-red-500/15 border-red-500/30 text-red-300')
  const icon = tone === 'neutral' ? <Info className="w-3 h-3"/> : (isOk ? <Check className="w-3 h-3"/> : <X className="w-3 h-3"/>)
  const rightLabel = tone === 'neutral' ? (typeof ok === 'string' ? ok : (ok ? trueLabel : (falseLabel || bad))) : (isOk ? trueLabel : bad)
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full border text-[10px] uppercase tracking-widest font-semibold ${cls}`}>
      {icon} {label} · {rightLabel}
    </span>
  )
}
