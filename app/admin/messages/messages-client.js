'use client'
import { useEffect, useState } from 'react'
import { Send, Loader2, Users, User, Mail, Check, AlertCircle, MessageSquare } from 'lucide-react'

export default function MessagesClient() {
  const [customers, setCustomers] = useState([])
  const [target, setTarget] = useState('broadcast') // 'broadcast' | 'individual'
  const [customerId, setCustomerId] = useState('')
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [sendEmail, setSendEmail] = useState(true)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [history, setHistory] = useState([])

  const load = async () => {
    const [c, h] = await Promise.all([
      fetch('/api/admin/customers', { cache: 'no-store' }),
      fetch('/api/admin/messages/history', { cache: 'no-store' })
    ])
    if (c.ok) { const j = await c.json(); setCustomers(j.customers || []) }
    if (h.ok) { const j = await h.json(); setHistory(j.history || []) }
  }
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [])

  const send = async () => {
    setFeedback(null)
    if (!title.trim() || !message.trim()) { setFeedback({ type: 'error', text: 'Title and message required.' }); return }
    if (target === 'individual' && !customerId) { setFeedback({ type: 'error', text: 'Choose a customer.' }); return }
    setBusy(true)
    try {
      const r = await fetch('/api/admin/notifications', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({
          title, message, sendEmail,
          ...(target === 'individual' ? { customerId } : {})
        })
      })
      const j = await r.json()
      if (r.ok) {
        const emailInfo = sendEmail ? ` · ${j.emailStats?.sent || 0} emailed, ${j.emailStats?.failed || 0} failed` : ''
        setFeedback({ type: 'ok', text: `${j.deliveredNotifications} in-app notif${j.deliveredNotifications !== 1 ? 's' : ''} sent${emailInfo}` })
        setTitle(''); setMessage('')
        await load()
      } else setFeedback({ type: 'error', text: j.error || 'Send failed' })
    } catch { setFeedback({ type: 'error', text: 'Network error' }) }
    setBusy(false)
  }

  return (
    <div>
      <div className="mb-6">
        <div className="text-xs uppercase tracking-[0.2em] text-[#ff8b3d]">Messages</div>
        <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">Send messages to customers</h1>
        <p className="text-white/50 text-sm mt-1">Send in-app notifications + email in one shot. To broadcast, or to a specific customer.</p>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <div className="nz-card p-5">
          <div className="grid grid-cols-2 gap-2 mb-4">
            <button onClick={()=>setTarget('broadcast')} className={`rounded-xl px-3 py-3 text-sm inline-flex items-center gap-2 border ${target === 'broadcast' ? 'border-[#ff8b3d] bg-[#ff6b1a]/10' : 'border-white/10 bg-white/5'}`}>
              <Users className="w-4 h-4"/>Broadcast to everyone
            </button>
            <button onClick={()=>setTarget('individual')} className={`rounded-xl px-3 py-3 text-sm inline-flex items-center gap-2 border ${target === 'individual' ? 'border-[#ff8b3d] bg-[#ff6b1a]/10' : 'border-white/10 bg-white/5'}`}>
              <User className="w-4 h-4"/>To a specific customer
            </button>
          </div>

          {target === 'individual' && (
            <div className="mb-3">
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Customer</div>
              <select value={customerId} onChange={e=>setCustomerId(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#ff8b3d]">
                <option value="" className="bg-neutral-900">Choose a customer…</option>
                {customers.map(c => <option key={c.id} value={c.id} className="bg-neutral-900">{c.name || c.email} · {c.email}</option>)}
              </select>
            </div>
          )}

          <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Subject</div>
          <input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Your order is almost ready ✨" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#ff8b3d] mb-3"/>
          <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Message</div>
          <textarea value={message} onChange={e=>setMessage(e.target.value)} placeholder="Write a short update or promotional message…" rows={6} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#ff8b3d] mb-3"/>
          <label className="inline-flex items-center gap-2 text-xs text-white/70 mb-4 cursor-pointer">
            <input type="checkbox" checked={sendEmail} onChange={e=>setSendEmail(e.target.checked)} className="accent-[#ff6b1a]"/>
            <Mail className="w-3 h-3"/>Also send via email
          </label>
          {feedback && <div className={`text-xs mb-3 ${feedback.type==='ok'?'text-teal-300':'text-red-400'}`}>{feedback.text}</div>}
          <button onClick={send} disabled={busy} className="w-full nz-orange-btn py-3 rounded-full inline-flex items-center justify-center gap-2 text-sm">
            {busy ? <><Loader2 className="w-4 h-4 animate-spin"/>Sending…</> : <><Send className="w-4 h-4"/>{target === 'broadcast' ? `Send to ${customers.length} customer${customers.length !== 1 ? 's' : ''}` : 'Send'}</>}
          </button>
        </div>

        <div className="nz-card overflow-hidden">
          <div className="px-5 py-3 border-b border-white/5 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#ff8b3d]"/>
            <div className="text-xs uppercase tracking-widest text-white/60">Sent history</div>
          </div>
          {history.length === 0 ? (
            <div className="p-6 text-center text-white/40 text-sm">No messages sent yet.</div>
          ) : (
            <div className="max-h-[560px] overflow-y-auto divide-y divide-white/5">
              {history.map(h => (
                <div key={h.id} className="px-4 py-3">
                  <div className="flex items-center justify-between">
                    <div className="font-medium text-sm truncate">{h.title}</div>
                    <div className="text-[10px] text-white/50">{new Date(h.sentAt).toLocaleString()}</div>
                  </div>
                  <div className="text-xs text-white/60 truncate mt-1">{h.message}</div>
                  <div className="text-[10px] text-white/40 mt-1 inline-flex items-center gap-2">
                    <span>{h.target?.broadcast ? `Broadcast · ${h.target?.count || 0}` : `To ${h.target?.email || h.target?.customerId}`}</span>
                    {h.emailStats && (
                      <span className="text-teal-300 inline-flex items-center gap-0.5"><Check className="w-2.5 h-2.5"/>{h.emailStats.sent} emailed</span>
                    )}
                    {h.emailStats?.failed > 0 && (
                      <span className="text-red-300 inline-flex items-center gap-0.5"><AlertCircle className="w-2.5 h-2.5"/>{h.emailStats.failed} failed</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
