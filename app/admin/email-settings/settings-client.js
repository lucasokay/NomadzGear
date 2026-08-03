'use client'
import { useEffect, useState } from 'react'
import { Settings, RefreshCw, CheckCircle2, XCircle, Mail, Server, ShieldCheck, UserX } from 'lucide-react'

export default function SettingsClient() {
  const [health, setHealth] = useState(null)
  const [unsubs, setUnsubs] = useState([])
  const [testTo, setTestTo] = useState('')
  const [testMsg, setTestMsg] = useState(null)

  const load = async () => {
    const [h, u] = await Promise.all([fetch('/api/admin/email/health'), fetch('/api/admin/email/unsubscribes')])
    if (h.ok) setHealth(await h.json())
    if (u.ok) { const j = await u.json(); setUnsubs(j.unsubscribes || []) }
  }
  useEffect(() => { load() }, [])

  const sendTest = async () => {
    setTestMsg(null)
    if (!testTo) { setTestMsg({ok:false, text:'Enter a recipient'}); return }
    const r = await fetch('/api/admin/email/send', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ to: testTo, subject: 'Nomadz Gear — SMTP test', body: 'This is a test email sent from Admin > Email Settings. If you received this, SMTP is working correctly.' }),
    })
    const j = await r.json()
    setTestMsg({ ok: !!j.ok, text: j.ok ? `Sent (${j.messageId?.slice(0,32)}…)` : (j.skipped ? `Skipped: ${j.reason}` : (j.error || 'Failed')) })
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Communications</div>
          <h1 className="text-2xl font-semibold">Email Settings &amp; Diagnostics</h1>
        </div>
        <button onClick={load} className="nz-ghost-btn px-3 py-2 rounded-lg text-xs inline-flex items-center gap-2"><RefreshCw className="w-3.5 h-3.5"/>Refresh</button>
      </div>

      {health && (
        <div className="grid md:grid-cols-2 gap-4">
          <div className="nz-card p-5">
            <div className="flex items-center gap-3 mb-3"><Server className="w-4 h-4 text-[#A52443]"/><div className="text-sm font-semibold">SMTP (Hostinger)</div></div>
            <dl className="text-xs space-y-1.5">
              <Row k="Configured" v={<Pill ok={health.smtpConfigured}/>}/>
              <Row k="Authenticated" v={<Pill ok={health.smtpAuthenticated}/>}/>
              <Row k="Host" v={<code>{health.smtpHost}</code>}/>
              <Row k="Port" v={<code>{health.smtpPort}</code>}/>
              <Row k="TLS" v={<code>{String(health.smtpSecure)}</code>}/>
              <Row k="From" v={<code>{health.fromAddress}</code>}/>
              <Row k="Reply-To" v={<code>{health.replyTo}</code>}/>
              <Row k="Delivery mode" v={<span className={`font-mono ${health.deliveryMode==='live'?'text-emerald-300':'text-amber-300'}`}>{health.deliveryMode?.toUpperCase()}</span>}/>
              {health.smtpError && <Row k="Last error" v={<span className="text-red-300">{health.smtpError}</span>}/>}
            </dl>
          </div>
          <div className="nz-card p-5">
            <div className="flex items-center gap-3 mb-3"><Mail className="w-4 h-4 text-[#A52443]"/><div className="text-sm font-semibold">IMAP (Hostinger)</div></div>
            <dl className="text-xs space-y-1.5">
              <Row k="Configured" v={<Pill ok={health.imapConfigured}/>}/>
              <Row k="Last sent" v={health.lastSent ? <span className="text-white/70">{new Date(health.lastSent.at).toLocaleString()} → {health.lastSent.recipient}</span> : '—'}/>
              <Row k="Last failed" v={health.lastFailed ? <span className="text-red-300">{new Date(health.lastFailed.at).toLocaleString()} → {health.lastFailed.recipient} ({health.lastFailed.errorCode||'?'})</span> : <span className="text-white/50">None</span>}/>
              <Row k="Last skipped" v={health.lastSkipped ? <span className="text-amber-300">{new Date(health.lastSkipped.at).toLocaleString()} → {health.lastSkipped.recipient} ({health.lastSkipped.reason})</span> : <span className="text-white/50">None</span>}/>
            </dl>
          </div>
        </div>
      )}

      {/* Send test email */}
      <div className="nz-card p-5">
        <div className="flex items-center gap-3 mb-3"><ShieldCheck className="w-4 h-4 text-[#A52443]"/><div className="text-sm font-semibold">Send a test email</div></div>
        <div className="flex items-end gap-2 flex-wrap">
          <div className="flex-1 min-w-[220px]">
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Recipient</div>
            <input value={testTo} onChange={e=>setTestTo(e.target.value)} placeholder="you@example.com — blocked" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm"/>
          </div>
          <button onClick={sendTest} className="nz-orange-btn px-4 py-1.5 rounded-lg text-xs">Send test</button>
          {testMsg && <span className={`text-xs ${testMsg.ok?'text-emerald-300':'text-amber-300'}`}>{testMsg.text}</span>}
        </div>
        <div className="text-[10px] text-white/40 mt-2">Placeholder addresses (example.com, test.com, etc.) are automatically blocked — they will not reach SMTP.</div>
      </div>

      {/* Unsubscribe list */}
      <div className="nz-card p-5">
        <div className="flex items-center gap-3 mb-3"><UserX className="w-4 h-4 text-[#A52443]"/><div className="text-sm font-semibold">Unsubscribed customers</div><span className="text-[10px] text-white/50">({unsubs.length})</span></div>
        {unsubs.length === 0 ? (
          <div className="text-xs text-white/50">No customers have unsubscribed from marketing yet.</div>
        ) : (
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-xs">
              <thead><tr className="text-white/50 uppercase text-[10px] tracking-widest"><th className="text-left py-1 px-2">Email</th><th className="text-left py-1 px-2">Unsubscribed</th></tr></thead>
              <tbody>{unsubs.map((u, i) => (<tr key={i} className="border-t border-white/5"><td className="py-1.5 px-2 font-mono">{u.email}</td><td className="py-1.5 px-2 text-white/60">{new Date(u.unsubscribedAt).toLocaleString()}</td></tr>))}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

function Row({ k, v }) { return <div className="flex justify-between gap-3"><dt className="text-white/50">{k}</dt><dd>{v}</dd></div> }
function Pill({ ok }) {
  return <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border ${ok?'text-emerald-300 border-emerald-500/30 bg-emerald-500/10':'text-red-300 border-red-500/30 bg-red-500/10'}`}>{ok?<CheckCircle2 className="w-3 h-3"/>:<XCircle className="w-3 h-3"/>}{ok?'OK':'Missing'}</span>
}
