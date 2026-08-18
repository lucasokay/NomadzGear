'use client'
import { useEffect, useState } from 'react'
import { Loader2, Save, Package, Truck, Plus, Trash2, AlertTriangle, Check, X, Info, KeyRound, Settings2, Link as LinkIcon, Send, ShieldCheck, ExternalLink, Copy, Printer } from 'lucide-react'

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
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Shipping · Shippo</div>
          <h1 className="mt-1 text-3xl font-semibold">Shipping Settings</h1>
          <p className="text-sm text-white/60 mt-1">Manage the sender address, carriers, package defaults, and shipping profiles used across all physical products.</p>
        </div>
      </div>

      {/* Health strip */}
      <div className="nz-card p-4 flex items-center gap-4 flex-wrap">
        <StatusPill label="Shippo API token" ok={settings.configured} bad="Missing"/>
        <StatusPill label={`Mode: ${settings.mode}`} ok={settings.mode === 'live' ? 'live' : 'test'} tone="neutral"/>
        <StatusPill label="Webhook secret" ok={settings.webhookSecretConfigured} bad="Missing" trueLabel="Configured"/>
        <StatusPill label="Sender address" ok={senderReady} bad="Incomplete"/>
        <div className="ml-auto text-[10px] text-white/40">API tokens are stored server-side only, in env vars.</div>
      </div>

      {!settings.configured && (
        <div className="nz-card p-4 border-amber-500/30 bg-amber-500/5">
          <div className="text-amber-300 text-sm inline-flex items-center gap-2"><AlertTriangle className="w-4 h-4"/> Shippo is not configured.</div>
          <p className="text-xs text-white/70 mt-2 leading-relaxed">
            Add <code className="font-mono text-white/85">SHIPPO_TEST_TOKEN</code> (development / preview) and <code className="font-mono text-white/85">SHIPPO_LIVE_TOKEN</code> (production) to project environment variables. Optionally set <code className="font-mono text-white/85">SHIPPO_WEBHOOK_SECRET</code> for verified webhook events. Live rates are always fetched from Shippo — no mock rates are served.
          </p>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-white/5 flex-wrap">
        <button onClick={() => setTab('settings')} className={`px-4 py-2.5 text-xs inline-flex items-center gap-1.5 border-b-2 -mb-px transition ${tab === 'settings' ? 'border-[#A52443] text-white' : 'border-transparent text-white/50 hover:text-white'}`}><Settings2 className="w-3.5 h-3.5"/> Settings</button>
        <button onClick={() => setTab('profiles')} className={`px-4 py-2.5 text-xs inline-flex items-center gap-1.5 border-b-2 -mb-px transition ${tab === 'profiles' ? 'border-[#A52443] text-white' : 'border-transparent text-white/50 hover:text-white'}`}><Package className="w-3.5 h-3.5"/> Shipping Profiles</button>
        <button onClick={() => setTab('manual')} className={`px-4 py-2.5 text-xs inline-flex items-center gap-1.5 border-b-2 -mb-px transition ${tab === 'manual' ? 'border-[#A52443] text-white' : 'border-transparent text-white/50 hover:text-white'}`}><Truck className="w-3.5 h-3.5"/> Manual Label</button>
      </div>

      {flash && <div className={`rounded-lg border px-4 py-2.5 text-sm ${flash.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/10 border-red-500/30 text-red-300'}`}>{flash.msg}</div>}

      {tab === 'settings' && (
        <div className="space-y-5">
          {/* Sender */}
          <Section title="Sender Address" hint="Used as the origin address for every Shippo shipment. Required before live rates or labels can be requested.">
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

          <Section title="Carriers & Services" hint="Only enabled carriers appear in customer rate selection. Shippo supports USPS, UPS, FedEx, and DHL.">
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

      {tab === 'manual' && <ManualLabelPanel settings={settings} profiles={profiles} setFlash={setFlash}/>}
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

// ============================================================
// Manual Shipping Label workflow — for shipments that did NOT come from
// a website order (in-person / social sales / replacements / giveaways).
// Uses the admin-only /api/admin/shipping/manual/* endpoints which reuse
// the existing Shippo helpers but never apply storefront markup.
// ============================================================
function ManualLabelPanel({ settings, profiles, setFlash }) {
  const senderReady = !!(settings.sender && settings.sender.street1 && settings.sender.city && settings.sender.state && settings.sender.zip)
  const defaults = settings.defaults || {}

  const [recipient, setRecipient] = useState({
    name: '', company: '', street1: '', street2: '',
    city: '', state: '', zip: '', country: 'US', phone: '', email: '',
  })
  const [parcel, setParcel] = useState({
    weight: defaults.weight || 8, massUnit: (defaults.massUnit || 'oz'),
    length: defaults.length || 10, width: defaults.width || 8, height: defaults.height || 2,
  })
  const [selectedProfile, setSelectedProfile] = useState('')
  const [verifyState, setVerifyState] = useState(null) // { verified, suggested }
  const [busy, setBusy] = useState(null) // 'verify' | 'rates' | 'buy'
  const [rates, setRates] = useState([])
  const [shipmentId, setShipmentId] = useState(null)
  const [pickedRateId, setPickedRateId] = useState(null)
  const [result, setResult] = useState(null) // successful purchase
  const [historyLoading, setHistoryLoading] = useState(false)
  const [history, setHistory] = useState([])

  const activeProfiles = (profiles || []).filter(p => p.active !== false)

  const applyProfile = (key) => {
    setSelectedProfile(key)
    const p = activeProfiles.find(x => x.key === key || x.id === key)
    if (!p) return
    setParcel(prev => ({
      ...prev,
      weight: Number(p.weightOz) || prev.weight,
      massUnit: 'oz',
      length: Number(p.lengthIn) || prev.length,
      width:  Number(p.widthIn)  || prev.width,
      height: Number(p.heightIn) || prev.height,
    }))
  }

  const loadHistory = async () => {
    setHistoryLoading(true)
    try {
      const r = await fetch('/api/admin/shipping/manual/shipments?limit=20', { credentials: 'include', cache: 'no-store' })
      const j = await r.json()
      setHistory(j.shipments || [])
    } catch (e) { /* ignore */ }
    setHistoryLoading(false)
  }
  useEffect(() => { loadHistory() }, []) // eslint-disable-line

  const verifyAddress = async () => {
    setBusy('verify'); setVerifyState(null)
    try {
      // Reuse the existing address-verification endpoint; it only calls
      // Shippo's validate service and is safe for both admin & customers.
      const vr = await fetch('/api/shipping/verify-address', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(recipient),
      })
      const vj = await vr.json()
      if (!vr.ok) throw new Error(vj.error || 'Verification failed')
      setVerifyState({ verified: !!vj.verified, suggested: vj.suggested || null })
      setFlash({ ok: !!vj.verified, msg: vj.verified ? 'Address verified.' : 'Address is deliverable but Shippo suggested corrections.' })
    } catch (e) {
      setFlash({ ok: false, msg: e.message })
    }
    setBusy(null); setTimeout(() => setFlash(null), 3500)
  }
  const applySuggested = () => {
    if (!verifyState?.suggested) return
    setRecipient(prev => ({ ...prev, ...verifyState.suggested }))
    setVerifyState({ ...verifyState, verified: true, suggested: null })
    setFlash({ ok: true, msg: 'Suggested address applied.' }); setTimeout(() => setFlash(null), 2500)
  }

  const getRates = async () => {
    setBusy('rates'); setRates([]); setPickedRateId(null); setResult(null)
    try {
      const r = await fetch('/api/admin/shipping/manual/rates', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipient, parcel }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.detail ? `${j.error} (${j.detail})` : j.error || 'Rate request failed')
      setRates(j.rates || []); setShipmentId(j.shipmentId || null)
      if (!(j.rates || []).length) setFlash({ ok: false, msg: 'No live rates returned for this destination.' })
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setBusy(null); setTimeout(() => setFlash(null), 4500)
  }

  const purchaseLabel = async () => {
    const rate = rates.find(r => r.rateId === pickedRateId)
    if (!rate) { setFlash({ ok: false, msg: 'Please select a rate first.' }); return }
    const money = `${rate.currency === 'USD' ? '$' : ''}${rate.amount.toFixed(2)}${rate.currency !== 'USD' ? ' ' + rate.currency : ''}`
    if (!confirm(`Purchase ${rate.carrier} ${rate.service} label for ${money}?`)) return
    setBusy('buy')
    try {
      const r = await fetch('/api/admin/shipping/manual/purchase', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rateId: pickedRateId, shipmentId,
          recipient, parcel,
          carrier: rate.carrier, service: rate.service, amount: rate.amount,
        }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.detail ? `${j.error} (${j.detail})` : j.error || 'Purchase failed')
      setResult(j.shipment)
      setFlash({ ok: true, msg: 'Label purchased successfully.' })
      loadHistory()
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setBusy(null); setTimeout(() => setFlash(null), 4500)
  }

  const resetAll = () => {
    setRecipient({ name: '', company: '', street1: '', street2: '', city: '', state: '', zip: '', country: 'US', phone: '', email: '' })
    setParcel({ weight: defaults.weight || 8, massUnit: 'oz', length: defaults.length || 10, width: defaults.width || 8, height: defaults.height || 2 })
    setSelectedProfile(''); setVerifyState(null); setRates([]); setShipmentId(null); setPickedRateId(null); setResult(null)
  }

  const copyTracking = () => {
    if (!result?.trackingCode) return
    try { navigator.clipboard.writeText(result.trackingCode); setFlash({ ok: true, msg: 'Tracking number copied.' }) } catch (_) { /* ignore */ }
    setTimeout(() => setFlash(null), 2000)
  }

  if (!senderReady) {
    return (
      <div className="nz-card p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-300 mt-0.5"/>
          <div>
            <div className="text-sm font-semibold text-amber-200">Complete Sender Address first</div>
            <p className="text-xs text-white/60 mt-1">Manual labels require a valid sender address. Fill in Shipping Settings → Sender Address before creating a manual shipment.</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Success card */}
      {result && (
        <Section title="Label Ready" hint="Manual shipment purchased successfully — nothing was emailed to the customer.">
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
            <div className="grid md:grid-cols-2 gap-3 text-xs">
              <div><span className="text-white/50">Carrier:</span> <span className="text-white">{result.carrier} {result.service}</span></div>
              <div><span className="text-white/50">Postage:</span> <span className="text-white">${result.postageCost.toFixed(2)} {result.currency}</span></div>
              <div><span className="text-white/50">Recipient:</span> <span className="text-white">{result.recipient.name} · {result.recipient.city}, {result.recipient.state}</span></div>
              <div><span className="text-white/50">Tracking:</span> <span className="text-white font-mono">{result.trackingCode || '—'}</span></div>
              <div><span className="text-white/50">Format:</span> <span className="text-white">{result.labelFormat}</span></div>
              <div><span className="text-white/50">Purchased:</span> <span className="text-white">{new Date(result.createdAt).toLocaleString()}</span></div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href={result.thermalLabelUrl || result.labelUrl} target="_blank" rel="noopener noreferrer" className="nz-primary-btn rounded-lg px-4 py-2 text-xs inline-flex items-center gap-1.5"><Printer className="w-3.5 h-3.5"/>Open / Print Label (4×6)</a>
              {result.originalLabelUrl && result.thermalLabelUrl && (
                <a href={result.originalLabelUrl} target="_blank" rel="noopener noreferrer" className="nz-ghost-btn rounded-lg px-4 py-2 text-xs inline-flex items-center gap-1.5" title="Original Shippo label (unmodified)">Original Shippo PDF</a>
              )}
              {result.trackingUrl && (
                <a href={result.trackingUrl} target="_blank" rel="noopener noreferrer" className="nz-ghost-btn rounded-lg px-4 py-2 text-xs inline-flex items-center gap-1.5"><ExternalLink className="w-3.5 h-3.5"/>Track</a>
              )}
              {result.trackingCode && (
                <button onClick={copyTracking} className="nz-ghost-btn rounded-lg px-4 py-2 text-xs inline-flex items-center gap-1.5"><Copy className="w-3.5 h-3.5"/>Copy Tracking</button>
              )}
              <button onClick={resetAll} className="nz-ghost-btn rounded-lg px-4 py-2 text-xs inline-flex items-center gap-1.5"><Plus className="w-3.5 h-3.5"/>Create Another Label</button>
            </div>
          </div>
        </Section>
      )}

      {/* Recipient */}
      <Section title="1 · Recipient" hint="Enter the destination for this manual shipment. Optional Verify Address checks the ZIP + street against Shippo.">
        <div className="grid md:grid-cols-2 gap-3">
          <Field label="Full Name *"><input value={recipient.name} onChange={e => setRecipient({...recipient, name: e.target.value})} className={inputCls}/></Field>
          <Field label="Company"><input value={recipient.company} onChange={e => setRecipient({...recipient, company: e.target.value})} className={inputCls}/></Field>
          <Field label="Street Address 1 *"><input value={recipient.street1} onChange={e => setRecipient({...recipient, street1: e.target.value})} className={inputCls}/></Field>
          <Field label="Street Address 2"><input value={recipient.street2} onChange={e => setRecipient({...recipient, street2: e.target.value})} className={inputCls}/></Field>
          <Field label="City *"><input value={recipient.city} onChange={e => setRecipient({...recipient, city: e.target.value})} className={inputCls}/></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="State *"><input value={recipient.state} onChange={e => setRecipient({...recipient, state: e.target.value.toUpperCase().slice(0,2)})} className={`${inputCls} uppercase`} maxLength={2}/></Field>
            <Field label="ZIP *"><input value={recipient.zip} onChange={e => setRecipient({...recipient, zip: e.target.value})} className={inputCls}/></Field>
          </div>
          <Field label="Country"><input value={recipient.country} onChange={e => setRecipient({...recipient, country: e.target.value.toUpperCase().slice(0,2)})} className={`${inputCls} uppercase`} maxLength={2}/></Field>
          <Field label="Phone (optional)"><input value={recipient.phone} onChange={e => setRecipient({...recipient, phone: e.target.value})} className={inputCls}/></Field>
          <Field label="Email (optional)"><input value={recipient.email} onChange={e => setRecipient({...recipient, email: e.target.value})} className={inputCls}/></Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button onClick={verifyAddress} disabled={busy==='verify'} className="nz-ghost-btn rounded-lg px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-50">
            {busy==='verify' ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <ShieldCheck className="w-3.5 h-3.5"/>}
            Verify Address
          </button>
          {verifyState?.verified && <span className="text-[11px] text-emerald-300 inline-flex items-center gap-1"><Check className="w-3.5 h-3.5"/>Verified</span>}
          {verifyState?.suggested && (
            <button onClick={applySuggested} className="nz-ghost-btn rounded-lg px-3 py-1.5 text-[11px] text-blue-300 border-blue-500/30 hover:bg-blue-500/10">
              Apply suggested: {verifyState.suggested.street1}, {verifyState.suggested.city}, {verifyState.suggested.state} {verifyState.suggested.zip}
            </button>
          )}
        </div>
      </Section>

      {/* Parcel */}
      <Section title="2 · Package" hint="Weight and dimensions of the package. You can prefill from an existing Shipping Profile.">
        {activeProfiles.length > 0 && (
          <div className="mb-3">
            <div className="text-[11px] uppercase tracking-widest text-white/50 mb-1.5">Prefill from Profile</div>
            <select value={selectedProfile} onChange={e => applyProfile(e.target.value)} className={inputCls}>
              <option value="">— select a profile (optional) —</option>
              {activeProfiles.map(p => (
                <option key={p.key || p.id} value={p.key || p.id}>{p.name} — {p.weightOz}oz · {p.lengthIn}×{p.widthIn}×{p.heightIn}in</option>
              ))}
            </select>
          </div>
        )}
        <div className="grid md:grid-cols-3 gap-3">
          <Field label="Weight *"><input type="number" step="0.1" min="0.1" value={parcel.weight} onChange={e => setParcel({...parcel, weight: Number(e.target.value)})} className={inputCls}/></Field>
          <Field label="Weight Unit">
            <select value={parcel.massUnit} onChange={e => setParcel({...parcel, massUnit: e.target.value})} className={inputCls}>
              <option value="oz">oz</option>
              <option value="lb">lb</option>
            </select>
          </Field>
          <Field label="Dimension Unit">
            <select value="in" disabled className={`${inputCls} opacity-60`}>
              <option value="in">in</option>
            </select>
          </Field>
          <Field label="Length (in) *"><input type="number" step="0.1" min="0.1" value={parcel.length} onChange={e => setParcel({...parcel, length: Number(e.target.value)})} className={inputCls}/></Field>
          <Field label="Width (in) *"><input type="number" step="0.1" min="0.1" value={parcel.width} onChange={e => setParcel({...parcel, width: Number(e.target.value)})} className={inputCls}/></Field>
          <Field label="Height (in) *"><input type="number" step="0.1" min="0.1" value={parcel.height} onChange={e => setParcel({...parcel, height: Number(e.target.value)})} className={inputCls}/></Field>
        </div>
        <div className="mt-4">
          <button onClick={getRates} disabled={busy==='rates'} className="nz-primary-btn rounded-lg px-4 py-2.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50">
            {busy==='rates' ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Truck className="w-3.5 h-3.5"/>}
            Get Shipping Rates
          </button>
        </div>
      </Section>

      {/* Rates */}
      {rates.length > 0 && (
        <Section title="3 · Select a Rate" hint="Live rates directly from Shippo — no storefront markup applied.">
          <div className="space-y-2">
            {rates.map(r => (
              <label key={r.rateId} className={`flex items-center gap-3 rounded-xl border p-3 cursor-pointer transition ${pickedRateId===r.rateId ? 'border-[#A52443] bg-[#7A1028]/10' : 'border-white/10 hover:border-white/25'}`}>
                <input type="radio" name="rate" checked={pickedRateId===r.rateId} onChange={()=>setPickedRateId(r.rateId)} className="accent-[#A52443]"/>
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-white">{r.carrier} · {r.service}</div>
                  <div className="text-[11px] text-white/50">
                    {r.estimatedDays ? `~${r.estimatedDays} day${r.estimatedDays===1?'':'s'}` : ''}
                    {r.durationTerms ? ` — ${r.durationTerms}` : ''}
                  </div>
                </div>
                <div className="text-lg font-semibold text-white tabular-nums">${r.amount.toFixed(2)}<span className="text-[10px] text-white/40 ml-1">{r.currency}</span></div>
              </label>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={purchaseLabel} disabled={!pickedRateId || busy==='buy'} className="nz-primary-btn rounded-lg px-4 py-2.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50">
              {busy==='buy' ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Send className="w-3.5 h-3.5"/>}
              Purchase Label
            </button>
            <button onClick={()=>{setRates([]);setPickedRateId(null);setShipmentId(null)}} className="nz-ghost-btn rounded-lg px-4 py-2.5 text-xs">Clear rates</button>
          </div>
        </Section>
      )}

      {/* History */}
      <Section title="Recent Manual Labels" hint="Newest first — 20 most recent manual shipments purchased through this workflow.">
        {historyLoading ? (
          <div className="text-xs text-white/50 inline-flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin"/>Loading…</div>
        ) : history.length === 0 ? (
          <div className="text-xs text-white/40">No manual labels yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-white/50 border-b border-white/5">
                  <th className="px-2 py-2 font-normal">Date</th>
                  <th className="px-2 py-2 font-normal">Recipient</th>
                  <th className="px-2 py-2 font-normal">Carrier</th>
                  <th className="px-2 py-2 font-normal text-right">Cost</th>
                  <th className="px-2 py-2 font-normal">Tracking</th>
                  <th className="px-2 py-2 font-normal">Label</th>
                </tr>
              </thead>
              <tbody>
                {history.map(row => (
                  <tr key={row.id} className="border-b border-white/5 last:border-0">
                    <td className="px-2 py-2 text-white/70">{new Date(row.createdAt).toLocaleDateString()}</td>
                    <td className="px-2 py-2 text-white">{row.recipient?.name} — {row.recipient?.city}, {row.recipient?.state}</td>
                    <td className="px-2 py-2 text-white/80">{row.carrier} {row.service}</td>
                    <td className="px-2 py-2 text-white text-right tabular-nums">${(row.postageCost||0).toFixed(2)}</td>
                    <td className="px-2 py-2 text-white/70 font-mono">
                      {row.trackingUrl ? <a href={row.trackingUrl} target="_blank" rel="noopener noreferrer" className="text-blue-300 hover:underline">{row.trackingCode || '—'}</a> : (row.trackingCode || '—')}
                    </td>
                    <td className="px-2 py-2">
                      {row.thermalLabelUrl
                        ? <a href={row.thermalLabelUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#A52443] hover:underline"><ExternalLink className="w-3 h-3"/>Open 4×6</a>
                        : row.labelUrl
                          ? <a href={row.labelUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#A52443] hover:underline"><ExternalLink className="w-3 h-3"/>Open</a>
                          : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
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
