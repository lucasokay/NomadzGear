'use client'
import { useEffect, useState } from 'react'
import { Megaphone, Send, Users, ShieldCheck, Loader2, Check, X, AlertTriangle } from 'lucide-react'

export default function BlastClient() {
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [segment, setSegment] = useState('subscribed')
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState(null)
  const [customers, setCustomers] = useState([])
  const [selectedIds, setSelectedIds] = useState([])
  const [health, setHealth] = useState(null)

  useEffect(() => {
    (async () => {
      const [r1, r2] = await Promise.all([
        fetch('/api/admin/customers?limit=500'),
        fetch('/api/admin/email/health'),
      ])
      if (r1.ok) { const j = await r1.json(); setCustomers(j.customers || j.rows || []) }
      if (r2.ok) setHealth(await r2.json())
    })()
  }, [])

  const send = async () => {
    if (!subject || !body) { setResult({ok:false, text:'Subject and body are required'}); return }
    if (segment === 'selected' && selectedIds.length === 0) { setResult({ok:false, text:'Select at least one customer'}); return }
    if (!confirm(`Send blast to ${segment==='selected' ? selectedIds.length : segment} customers?`)) return
    setSending(true); setResult(null)
    try {
      const r = await fetch('/api/admin/messages/blast', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ subject, body, segment, customerIds: segment==='selected' ? selectedIds : undefined }),
      })
      const j = await r.json()
      setResult(j)
    } finally { setSending(false) }
  }

  const eligible = customers.filter(c => c.email && c.marketingConsent !== false)

  return (
    <div className="space-y-6">
      <div>
        <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Communications</div>
        <h1 className="text-2xl font-semibold">Message Blast</h1>
        <div className="text-sm text-white/60 mt-1">Send a marketing email to a segment of your customers. Placeholder recipients and unsubscribed customers are always excluded automatically. Transactional order emails are separate.</div>
      </div>

      {health && !health.smtpAuthenticated && (
        <div className="nz-card p-4 border-amber-500/30 bg-amber-500/5 text-amber-300 text-sm inline-flex items-center gap-2"><AlertTriangle className="w-4 h-4"/>Hostinger SMTP is not currently authenticated. Blasts will not send until this is fixed.</div>
      )}

      <div className="grid md:grid-cols-3 gap-4">
        <div className="md:col-span-2 nz-card p-5 space-y-4">
          <div>
            <div className="text-[11px] uppercase tracking-widest text-white/50 mb-1">Subject</div>
            <input value={subject} onChange={e=>setSubject(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm" placeholder="e.g. New drop this weekend"/>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-widest text-white/50 mb-1">Body (HTML)</div>
            <textarea value={body} onChange={e=>setBody(e.target.value)} rows={12} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm font-mono" placeholder="<p>Hi {{customerFirstName}},</p><p>Come check out the new drop...</p>"/>
            <div className="text-[10px] text-white/40 mt-1">Supports: <code>{`{{customerFirstName}}`}</code> and <code>{`{{customerEmail}}`}</code>. Unsubscribe link + <code>List-Unsubscribe</code> header are appended automatically.</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-widest text-white/50 mb-2">Recipient segment</div>
            <div className="flex flex-wrap gap-2">
              <SegBtn active={segment==='subscribed'} onClick={()=>setSegment('subscribed')} label="All opted-in subscribers" hint={`${eligible.length} customers`}/>
              <SegBtn active={segment==='orders'} onClick={()=>setSegment('orders')} label="Paid customers" hint="customers who completed 1+ order"/>
              <SegBtn active={segment==='selected'} onClick={()=>setSegment('selected')} label="Selected only" hint={`${selectedIds.length} chosen`}/>
            </div>
          </div>
          {segment === 'selected' && (
            <div className="max-h-64 overflow-y-auto rounded-lg border border-white/10 divide-y divide-white/5">
              {customers.map(c => c.email && (
                <label key={c.id} className="flex items-center gap-2 px-3 py-2 hover:bg-white/[0.03]">
                  <input type="checkbox" checked={selectedIds.includes(c.id)} onChange={e=>setSelectedIds(v => e.target.checked ? [...v, c.id] : v.filter(x=>x!==c.id))}/>
                  <span className="text-sm">{c.name || c.email.split('@')[0]}</span>
                  <span className="text-xs text-white/50">{c.email}</span>
                </label>
              ))}
            </div>
          )}
          <div className="flex items-center gap-3">
            <button onClick={send} disabled={sending} className="nz-orange-btn px-5 py-2 rounded-lg text-sm inline-flex items-center gap-2 disabled:opacity-50">
              {sending ? <><Loader2 className="w-4 h-4 animate-spin"/>Sending…</> : <><Send className="w-4 h-4"/>Send Blast</>}
            </button>
            {result && (
              <div className={`text-sm inline-flex items-center gap-1 ${result.ok?'text-emerald-300':'text-amber-300'}`}>
                {result.ok ? <><Check className="w-4 h-4"/>Sent: {result.sent}, Skipped: {result.skipped}, Failed: {result.failed}{result.stopped ? ' (stopped early)' : ''}</> : <><X className="w-4 h-4"/>{result.error || result.text || 'Failed'}</>}
              </div>
            )}
          </div>
        </div>

        <div className="nz-card p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="w-4 h-4 text-[#A52443]"/>Safety filters</div>
          <ul className="text-xs text-white/70 space-y-1.5 list-disc list-inside">
            <li>Placeholder domains (example.com, test.com, localhost) auto-excluded</li>
            <li>Malformed addresses excluded</li>
            <li>Unsubscribed customers excluded</li>
            <li>Duplicate addresses deduplicated</li>
            <li>Batched 10 at a time with 800ms delay</li>
            <li>Stops safely if a full batch fails</li>
            <li>Every send logged to Delivery Logs</li>
          </ul>
          {result?.skippedReasons?.length > 0 && (
            <div className="mt-3 pt-3 border-t border-white/10">
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Skipped in last blast</div>
              <div className="text-[10px] max-h-40 overflow-y-auto">{result.skippedReasons.map((s,i)=>(<div key={i} className="font-mono py-0.5">{s.email} → {s.reason}</div>))}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function SegBtn({ active, onClick, label, hint }) {
  return (
    <button onClick={onClick} className={`text-left rounded-lg border p-3 min-w-[220px] transition ${active ? 'border-[#A52443] bg-[#7A1028]/15' : 'border-white/10 bg-white/[0.02] hover:bg-white/5'}`}>
      <div className="text-sm font-medium">{label}</div>
      <div className="text-[10px] text-white/50 mt-0.5">{hint}</div>
    </button>
  )
}
