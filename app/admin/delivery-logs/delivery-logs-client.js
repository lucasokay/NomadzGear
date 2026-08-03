'use client'
import { useEffect, useState } from 'react'
import { Mail, RefreshCw, Filter, CheckCircle2, XCircle, MinusCircle, AlertTriangle, Send, Settings, FileText, Users } from 'lucide-react'
import Link from 'next/link'

const STATUS_ICONS = {
  sent:    { icon: CheckCircle2, tone: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10' },
  failed:  { icon: XCircle,      tone: 'text-red-400 border-red-500/30 bg-red-500/10' },
  skipped: { icon: MinusCircle,  tone: 'text-amber-400 border-amber-500/30 bg-amber-500/10' },
  bounced: { icon: AlertTriangle,tone: 'text-red-400 border-red-500/40 bg-red-500/15' },
  queued:  { icon: RefreshCw,    tone: 'text-white/50 border-white/10 bg-white/5' },
}

export default function DeliveryLogsClient() {
  const [rows, setRows] = useState([])
  const [summary, setSummary] = useState({})
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [emailType, setEmailType] = useState('')
  const [recipient, setRecipient] = useState('')
  const [orderCode, setOrderCode] = useState('')
  const [health, setHealth] = useState(null)

  const load = async () => {
    setBusy(true)
    try {
      const url = new URL('/api/admin/email/log', window.location.origin)
      if (status) url.searchParams.set('status', status)
      if (emailType) url.searchParams.set('emailType', emailType)
      if (recipient) url.searchParams.set('recipient', recipient)
      if (orderCode) url.searchParams.set('orderCode', orderCode)
      url.searchParams.set('limit', '200')
      const r = await fetch(url.toString())
      const j = await r.json()
      if (r.ok) { setRows(j.rows || []); setSummary(j.summary || {}) }
    } finally { setBusy(false) }
  }
  const loadHealth = async () => {
    try { const r = await fetch('/api/admin/email/health'); if (r.ok) setHealth(await r.json()) } catch {}
  }
  useEffect(() => { load(); loadHealth() }, [])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Communications</div>
          <h1 className="text-2xl font-semibold">Delivery Logs</h1>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/admin/messages" className="nz-ghost-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5"><Send className="w-3.5 h-3.5"/>Threads &amp; Compose</Link>
          <Link href="/admin/email-templates" className="nz-ghost-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5"><FileText className="w-3.5 h-3.5"/>Templates</Link>
          <Link href="/admin/email-settings" className="nz-ghost-btn px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5"><Settings className="w-3.5 h-3.5"/>Settings</Link>
        </div>
      </div>

      {/* Health strip */}
      {health && (
        <div className="nz-card p-4 flex items-center gap-6 flex-wrap">
          <Pill ok={health.smtpConfigured} label="SMTP configured"/>
          <Pill ok={health.smtpAuthenticated} label="SMTP authenticated" fail={health.smtpError}/>
          <Pill ok={health.imapConfigured} label="IMAP configured"/>
          <div className="text-[11px] text-white/70">Mode: <span className={`font-mono ${health.deliveryMode==='live'?'text-emerald-300':'text-amber-300'}`}>{health.deliveryMode?.toUpperCase()}</span></div>
          <div className="text-[11px] text-white/70">From: <span className="font-mono">{health.fromAddress || '—'}</span></div>
          {health.smtpError && <div className="text-[11px] text-red-300 basis-full">SMTP error: {health.smtpError}</div>}
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Stat label="Sent" value={summary.sent || 0} tone="good"/>
        <Stat label="Skipped" value={summary.skipped || 0} tone="warn"/>
        <Stat label="Failed" value={summary.failed || 0} tone="bad"/>
        <Stat label="Bounced" value={summary.bounced || 0} tone="bad"/>
        <Stat label="Queued" value={summary.queued || 0}/>
      </div>

      {/* Filters */}
      <div className="nz-card p-4">
        <div className="flex items-end gap-2 flex-wrap">
          <FilterField label="Status">
            <select value={status} onChange={e=>setStatus(e.target.value)} className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs">
              <option value="">Any</option>
              <option value="sent">Sent</option>
              <option value="failed">Failed</option>
              <option value="skipped">Skipped</option>
              <option value="bounced">Bounced</option>
              <option value="queued">Queued</option>
            </select>
          </FilterField>
          <FilterField label="Email type">
            <input value={emailType} onChange={e=>setEmailType(e.target.value)} placeholder="order_confirmation…" className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs"/>
          </FilterField>
          <FilterField label="Recipient">
            <input value={recipient} onChange={e=>setRecipient(e.target.value)} placeholder="@customer.com" className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs"/>
          </FilterField>
          <FilterField label="Order code">
            <input value={orderCode} onChange={e=>setOrderCode(e.target.value)} placeholder="NZO-…" className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs"/>
          </FilterField>
          <button onClick={load} disabled={busy} className="nz-orange-btn px-4 py-1.5 rounded-lg text-xs inline-flex items-center gap-2">
            <Filter className="w-3.5 h-3.5"/>{busy?'Loading…':'Apply'}
          </button>
          <button onClick={()=>{setStatus('');setEmailType('');setRecipient('');setOrderCode('');setTimeout(load,10)}} className="nz-ghost-btn px-3 py-1.5 rounded-lg text-xs">Reset</button>
        </div>
      </div>

      {/* Table */}
      <div className="nz-card overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-white/50 uppercase text-[10px] tracking-widest bg-white/[0.02]">
              <th className="text-left py-2 px-3">When</th>
              <th className="text-left py-2 px-3">Status</th>
              <th className="text-left py-2 px-3">Type</th>
              <th className="text-left py-2 px-3">Recipient</th>
              <th className="text-left py-2 px-3">Subject</th>
              <th className="text-left py-2 px-3">Order</th>
              <th className="text-left py-2 px-3">Info</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (<tr><td colSpan={7} className="text-center py-8 text-white/40">No log entries match.</td></tr>)}
            {rows.map((r, i) => {
              const cfg = STATUS_ICONS[r.status] || STATUS_ICONS.queued
              const Icon = cfg.icon
              return (
                <tr key={i} className="border-t border-white/5 hover:bg-white/[0.02]">
                  <td className="py-2 px-3 text-white/70 whitespace-nowrap">{new Date(r.createdAt).toLocaleString()}</td>
                  <td className="py-2 px-3"><span className={`inline-flex items-center gap-1 border rounded-full px-2 py-0.5 text-[10px] ${cfg.tone}`}><Icon className="w-3 h-3"/>{r.status}</span></td>
                  <td className="py-2 px-3 text-white/70 font-mono text-[10px]">{r.emailType || '—'}</td>
                  <td className="py-2 px-3">{r.recipient}</td>
                  <td className="py-2 px-3 text-white/70 max-w-xs truncate">{r.subject || '—'}</td>
                  <td className="py-2 px-3">{r.orderCode ? <Link href="/admin/orders" className="text-[#A52443] hover:underline">{r.orderCode}</Link> : '—'}</td>
                  <td className="py-2 px-3 text-white/60 text-[10px]">
                    {r.reason && <span className="font-mono">{r.reason}</span>}
                    {r.errorCode && <span className="font-mono ml-1">[{r.errorCode}]</span>}
                    {r.nodeErrorCode && <span className="font-mono ml-1 text-amber-300">{r.nodeErrorCode}</span>}
                    {r.permanent && <span className="ml-1 text-red-300 font-semibold">PERM</span>}
                    {r.retryAttempt > 0 && <span className="ml-1 text-amber-300">retry#{r.retryAttempt}</span>}
                    {r.providerResponse && <span className="block text-emerald-200/70 mt-0.5 max-w-md truncate font-mono" title={r.providerResponse}>{r.providerResponse}</span>}
                    {r.errorMessage && <span className="block text-white/40 mt-0.5 max-w-md truncate">{r.errorMessage}</span>}
                    {r.providerMessageId && <span className="block font-mono text-white/30 text-[9px] truncate max-w-md">{r.providerMessageId}</span>}
                    {r.dkimSigned && <span className="text-[9px] text-emerald-300 ml-1">DKIM</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Pill({ ok, label, fail }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-full border ${ok?'text-emerald-300 border-emerald-500/30 bg-emerald-500/10':'text-red-300 border-red-500/30 bg-red-500/10'}`}>{ok?<CheckCircle2 className="w-3 h-3"/>:<XCircle className="w-3 h-3"/>}{label}</span>
  )
}
function Stat({ label, value, tone }) {
  const c = tone==='good'?'text-emerald-300':tone==='warn'?'text-amber-300':tone==='bad'?'text-red-300':''
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-3">
      <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${c}`}>{value}</div>
    </div>
  )
}
function FilterField({ label, children }) {
  return (<div><div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">{label}</div>{children}</div>)
}
