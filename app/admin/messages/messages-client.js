'use client'
import { useEffect, useState } from 'react'
import { Send, Loader2, Users, User, Mail, Check, AlertCircle, MessageSquare, Search, X, Paperclip, Upload } from 'lucide-react'

export default function MessagesClient() {
  const [target, setTarget] = useState('broadcast') // 'broadcast' | 'individual'
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [sendEmail, setSendEmail] = useState(true)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [history, setHistory] = useState([])

  // NEW · unified recipient search (registered + guest + quote + contact form)
  const [recipients, setRecipients] = useState([])
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedRecipients, setSelectedRecipients] = useState([]) // list of { email, name, phone, sources, orderCodes }
  const [customEmail, setCustomEmail] = useState('')  // NEW · arbitrary email input (not from DB)

  // NEW · attachments (uploaded to Cloudinary → URLs sent with the message)
  const [attachments, setAttachments] = useState([]) // { url, filename, mime, bytes }
  const [uploadingFiles, setUploadingFiles] = useState(false)

  const loadHistory = async () => {
    const h = await fetch('/api/admin/messages/history', { cache: 'no-store' })
    if (h.ok) { const j = await h.json(); setHistory(j.history || []) }
  }
  const searchRecipients = async (q = '') => {
    setSearching(true)
    try {
      const r = await fetch(`/api/admin/recipients/search?q=${encodeURIComponent(q)}`, { cache: 'no-store' })
      if (r.ok) { const j = await r.json(); setRecipients(j.recipients || []) }
    } finally { setSearching(false) }
  }
  useEffect(() => { loadHistory(); searchRecipients('') }, [])
  useEffect(() => { const t = setTimeout(() => searchRecipients(query), 300); return () => clearTimeout(t) }, [query])

  const toggleRecipient = (r) => {
    setSelectedRecipients(prev => prev.some(x => x.email === r.email) ? prev.filter(x => x.email !== r.email) : [...prev, r])
  }

  const isValidEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((e || '').trim())
  const addCustomEmail = () => {
    const raw = customEmail.trim().toLowerCase()
    if (!isValidEmail(raw)) { setFeedback({ type: 'error', text: 'Enter a valid email address.' }); return }
    if (selectedRecipients.some(x => x.email === raw)) { setCustomEmail(''); return }
    setSelectedRecipients(prev => [...prev, { email: raw, name: '', phone: '', sources: ['custom'], orderCodes: [] }])
    setCustomEmail('')
    setFeedback(null)
  }

  const uploadAttachments = async (files) => {
    setUploadingFiles(true)
    try {
      for (const f of files) {
        if (f.size > 15 * 1024 * 1024) { setFeedback({ type: 'error', text: `${f.name}: too large (max 15MB)` }); continue }
        const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f) })
        const rsp = await fetch('/api/upload-mockup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dataUrl }) })
        const j = await rsp.json()
        if (!rsp.ok) { setFeedback({ type: 'error', text: j.error || 'Upload failed' }); continue }
        setAttachments(prev => [...prev, { url: j.url, filename: f.name, mime: f.type, bytes: f.size }])
      }
    } finally { setUploadingFiles(false) }
  }

  const send = async () => {
    setFeedback(null)
    if (!title.trim() || !message.trim()) { setFeedback({ type: 'error', text: 'Title and message required.' }); return }
    if (target === 'individual' && selectedRecipients.length === 0) { setFeedback({ type: 'error', text: 'Pick at least one recipient.' }); return }
    setBusy(true)
    try {
      // Group by source type — send registered as customerId, guests as guestEmails
      let deliveredNotifs = 0, emailSent = 0, emailFailed = 0
      if (target === 'broadcast') {
        const r = await fetch('/api/admin/notifications', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, message, sendEmail, attachments })
        })
        const j = await r.json()
        if (!r.ok) throw new Error(j.error || 'Send failed')
        deliveredNotifs += j.deliveredNotifications || 0
        emailSent += j.emailStats?.sent || 0; emailFailed += j.emailStats?.failed || 0
      } else {
        // For each selected recipient — if they have a registered customer id we don't know it; use email as guest
        const guestEmails = selectedRecipients.map(r => r.email)
        const r = await fetch('/api/admin/notifications', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, message, sendEmail, guestEmails, attachments })
        })
        const j = await r.json()
        if (!r.ok) throw new Error(j.error || 'Send failed')
        deliveredNotifs += j.deliveredNotifications || 0
        emailSent += j.emailStats?.sent || 0; emailFailed += j.emailStats?.failed || 0
      }
      const emailInfo = sendEmail ? ` · ${emailSent} emailed, ${emailFailed} failed` : ''
      setFeedback({ type: 'ok', text: `${deliveredNotifs} in-app notif${deliveredNotifs !== 1 ? 's' : ''} sent${emailInfo}` })
      setTitle(''); setMessage(''); setAttachments([]); setSelectedRecipients([])
      await loadHistory()
    } catch (e) { setFeedback({ type: 'error', text: e.message || 'Network error' }) }
    setBusy(false)
  }

  const sourceLabel = (s) => ({ registered: 'Registered', guest_order: 'Guest', quote: 'Quote', contact_form: 'Contact', previous_order: 'Order', custom: 'Custom' }[s] || s)
  const sourceColor = (s) => ({ registered: 'bg-emerald-500/20 text-emerald-300', guest_order: 'bg-amber-500/20 text-amber-300', quote: 'bg-sky-500/20 text-sky-300', contact_form: 'bg-purple-500/20 text-purple-300', previous_order: 'bg-rose-500/20 text-rose-300', custom: 'bg-fuchsia-500/20 text-fuchsia-300' }[s] || 'bg-white/10 text-white/70')

  return (
    <div>
      <div className="mb-6">
        <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Messages</div>
        <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">Send messages to customers</h1>
        <p className="text-white/50 text-sm mt-1">Broadcast to everyone or pick specific recipients — including guests & quote-form customers. Attachments are stored securely on Cloudinary.</p>
      </div>

      <div className="grid lg:grid-cols-[1fr_1.1fr] gap-5">
        <div className="nz-card p-5 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button onClick={()=>setTarget('broadcast')} className={`rounded-xl px-3 py-3 text-sm inline-flex items-center gap-2 border ${target === 'broadcast' ? 'border-[#A52443] bg-[#7A1028]/10' : 'border-white/10 bg-white/5'}`}>
              <Users className="w-4 h-4"/>Broadcast to registered
            </button>
            <button onClick={()=>setTarget('individual')} className={`rounded-xl px-3 py-3 text-sm inline-flex items-center gap-2 border ${target === 'individual' ? 'border-[#A52443] bg-[#7A1028]/10' : 'border-white/10 bg-white/5'}`}>
              <User className="w-4 h-4"/>Pick specific recipients
            </button>
          </div>

          {target === 'individual' && (
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-white/40 absolute left-2.5 top-2.5"/>
                <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search by name, email, phone or order code…" className="w-full pl-8 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
              </div>
              {selectedRecipients.length > 0 && (
                <div className="flex flex-wrap gap-1.5 p-2 rounded-lg bg-white/[0.03] border border-white/5">
                  {selectedRecipients.map(r => (
                    <span key={r.email} className="inline-flex items-center gap-1 text-[11px] bg-[#7A1028]/25 text-[#A52443] rounded-full px-2 py-0.5">
                      {r.email}
                      <button onClick={()=>toggleRecipient(r)} className="hover:text-white"><X className="w-2.5 h-2.5"/></button>
                    </span>
                  ))}
                </div>
              )}
              <div className="max-h-48 overflow-y-auto rounded-lg bg-black/20 border border-white/5">
                {searching ? <div className="p-3 text-xs text-white/50"><Loader2 className="w-3 h-3 animate-spin inline mr-1"/>Searching…</div> : recipients.length === 0 ? <div className="p-3 text-xs text-white/50">No matches</div> : recipients.slice(0, 30).map(r => {
                  const on = selectedRecipients.some(x => x.email === r.email)
                  return (
                    <button key={r.email} onClick={()=>toggleRecipient(r)} className={`w-full flex items-center gap-2 px-3 py-2 border-b border-white/5 text-left hover:bg-white/5 ${on ? 'bg-[#7A1028]/15' : ''}`}>
                      <div className={`w-4 h-4 rounded border ${on ? 'bg-[#A52443] border-[#A52443]' : 'border-white/30'} flex items-center justify-center flex-shrink-0`}>{on && <Check className="w-3 h-3 text-white"/>}</div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-medium truncate">{r.name || r.email}</div>
                        <div className="text-[10px] text-white/50 truncate">{r.email}{r.phone && ` · ${r.phone}`}</div>
                      </div>
                      <div className="flex gap-1 flex-shrink-0">
                        {r.sources.slice(0, 3).map(s => <span key={s} className={`text-[8px] uppercase tracking-widest px-1.5 py-0.5 rounded ${sourceColor(s)}`}>{sourceLabel(s)}</span>)}
                      </div>
                    </button>
                  )
                })}
              </div>

              {/* NEW · Add a custom email address that's not in the DB */}
              <div className="rounded-lg border border-dashed border-white/15 bg-black/20 p-2.5">
                <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1.5 inline-flex items-center gap-1"><Mail className="w-3 h-3"/>Add a custom email (not in database)</div>
                <div className="flex gap-1.5">
                  <input
                    type="email"
                    value={customEmail}
                    onChange={e=>setCustomEmail(e.target.value)}
                    onKeyDown={e=>{ if (e.key === 'Enter') { e.preventDefault(); addCustomEmail() } }}
                    placeholder="lead@example.com"
                    className="flex-1 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-[#A52443]"
                  />
                  <button onClick={addCustomEmail} disabled={!customEmail.trim()} className="nz-ghost-btn px-3 py-1.5 rounded-lg text-[11px] inline-flex items-center gap-1 disabled:opacity-40"><Send className="w-3 h-3"/>Add</button>
                </div>
                <div className="mt-1 text-[9px] text-white/40">Perfect for manual leads or contacts outside the system.</div>
              </div>
            </div>
          )}

          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Subject</div>
            <input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Your order is almost ready ✨" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Message</div>
            <textarea value={message} onChange={e=>setMessage(e.target.value)} placeholder="Write a short update or promotional message…" rows={5} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1 inline-flex items-center gap-1.5"><Paperclip className="w-3 h-3"/>Attachments ({attachments.length})</div>
            <label className="block relative rounded-lg border border-dashed border-white/15 hover:border-[#A52443] bg-black/20 p-3 text-center cursor-pointer text-xs text-white/60 transition">
              {uploadingFiles ? <><Loader2 className="w-3 h-3 animate-spin inline mr-1"/>Uploading…</> : <><Upload className="w-3 h-3 inline mr-1"/>Click to attach PNG · JPG · WEBP · SVG · PDF (max 15MB each)</>}
              <input type="file" multiple accept="image/*,application/pdf,image/svg+xml" className="absolute inset-0 opacity-0 cursor-pointer" disabled={uploadingFiles} onChange={e=>{ uploadAttachments(Array.from(e.target.files || [])); e.target.value='' }}/>
            </label>
            {attachments.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {attachments.map((a, i) => (
                  <span key={i} className="inline-flex items-center gap-1 text-[10px] bg-white/5 border border-white/10 rounded px-2 py-1">
                    <Paperclip className="w-2.5 h-2.5 text-[#A52443]"/>{a.filename} · {Math.round(a.bytes/1024)}KB
                    <button onClick={()=>setAttachments(prev => prev.filter((_, idx) => idx !== i))} className="text-red-400 hover:text-red-300"><X className="w-2.5 h-2.5"/></button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-white/70 cursor-pointer">
            <input type="checkbox" checked={sendEmail} onChange={e=>setSendEmail(e.target.checked)} className="accent-[#7A1028]"/>
            <Mail className="w-3 h-3"/>Also send via email
          </label>
          {feedback && <div className={`text-xs ${feedback.type==='ok'?'text-teal-300':'text-red-400'}`}>{feedback.text}</div>}
          <button onClick={send} disabled={busy} className="w-full nz-orange-btn py-3 rounded-full inline-flex items-center justify-center gap-2 text-sm">
            {busy ? <><Loader2 className="w-4 h-4 animate-spin"/>Sending…</> : <><Send className="w-4 h-4"/>{target === 'broadcast' ? 'Broadcast to registered customers' : `Send to ${selectedRecipients.length} recipient${selectedRecipients.length !== 1 ? 's' : ''}`}</>}
          </button>
        </div>

        <div className="nz-card overflow-hidden">
          <div className="px-5 py-3 border-b border-white/5 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#A52443]"/>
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
                  <div className="text-[10px] text-white/40 mt-1 inline-flex items-center gap-2 flex-wrap">
                    <span>{h.target?.broadcast ? `Broadcast · ${h.target?.count || 0}` : h.target?.guests ? `Guests · ${h.target.guests.length}` : `To ${h.target?.email || h.target?.customerId}`}</span>
                    {h.attachments?.length > 0 && <span className="inline-flex items-center gap-0.5 text-[#A52443]"><Paperclip className="w-2.5 h-2.5"/>{h.attachments.length}</span>}
                    {h.emailStats && <span className="text-teal-300 inline-flex items-center gap-0.5"><Check className="w-2.5 h-2.5"/>{h.emailStats.sent} emailed</span>}
                    {h.emailStats?.failed > 0 && <span className="text-red-300 inline-flex items-center gap-0.5"><AlertCircle className="w-2.5 h-2.5"/>{h.emailStats.failed} failed</span>}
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
