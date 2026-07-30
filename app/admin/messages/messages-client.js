'use client'
import { useEffect, useMemo, useState } from 'react'
import { Send, Loader2, Users, User, Mail, Check, AlertCircle, MessageSquare, Search, X, Paperclip, Upload, Inbox, Archive, ArrowLeft, FileText, ShoppingCart } from 'lucide-react'

export default function MessagesClient() {
  const [view, setView] = useState('compose') // 'compose' | 'threads'
  const [preselectedEmail, setPreselectedEmail] = useState(null)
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
      <div className="mb-6 flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Messages</div>
          <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">{view === 'compose' ? 'Send messages to customers' : 'Customer conversations'}</h1>
          <p className="text-white/50 text-sm mt-1">{view === 'compose' ? 'Broadcast to everyone or pick specific recipients — including guests & quote-form customers.' : 'CRM-style inbox — one thread per customer email. Reply, link quotes/orders, mark read/archived.'}</p>
        </div>
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-white/[0.04] border border-white/10">
          <button onClick={()=>setView('compose')} className={`px-4 py-1.5 rounded-full text-xs font-semibold tracking-widest uppercase transition inline-flex items-center gap-1.5 ${view==='compose' ? 'bg-[#7A1028] text-white' : 'text-white/60 hover:text-white'}`}>
            <Send className="w-3.5 h-3.5"/>Compose
          </button>
          <button onClick={()=>setView('threads')} className={`px-4 py-1.5 rounded-full text-xs font-semibold tracking-widest uppercase transition inline-flex items-center gap-1.5 ${view==='threads' ? 'bg-[#7A1028] text-white' : 'text-white/60 hover:text-white'}`}>
            <Inbox className="w-3.5 h-3.5"/>Threads
          </button>
        </div>
      </div>

      {view === 'threads' ? <ThreadsInbox initialEmail={preselectedEmail} clearInitial={()=>setPreselectedEmail(null)}/> : (
      <>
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
              {history.map(h => {
                // Determine the recipient email that would open a thread for
                const emailFor = h.target?.email || (h.target?.guests?.length === 1 ? h.target.guests[0] : null)
                const clickable = !!emailFor
                const Cmp = clickable ? 'button' : 'div'
                return (
                  <Cmp
                    key={h.id}
                    onClick={clickable ? () => { setPreselectedEmail(emailFor); setView('threads') } : undefined}
                    className={`w-full text-left px-4 py-3 ${clickable ? 'hover:bg-white/[0.04] cursor-pointer transition' : ''}`}
                  >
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
                      {clickable && <span className="text-[#A52443] ml-auto">Open thread →</span>}
                    </div>
                  </Cmp>
                )
              })}
            </div>
          )}
        </div>
      </div>
      </>
      )}
    </div>
  )
}

// ============================================================
// THREADS INBOX — CRM-style view of all email conversations
// ============================================================
function ThreadsInbox({ initialEmail, clearInitial }) {
  const [threads, setThreads] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [openEmail, setOpenEmail] = useState(initialEmail || null)
  const [filterUnread, setFilterUnread] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [syncMsg, setSyncMsg] = useState(null)

  useEffect(() => { if (initialEmail) { setOpenEmail(initialEmail); clearInitial && clearInitial() } }, [initialEmail])

  const load = async () => {
    setLoading(true)
    const r = await fetch('/api/admin/threads', { cache: 'no-store' })
    if (r.ok) { const j = await r.json(); setThreads(j.threads || []) }
    setLoading(false)
  }
  useEffect(() => { load(); syncInbox() }, [])

  const syncInbox = async () => {
    setSyncing(true); setSyncMsg(null)
    try {
      const r = await fetch('/api/admin/threads/sync-inbox', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Sync failed')
      setSyncMsg({ ok: true, text: j.imported > 0 ? `Pulled ${j.imported} new email${j.imported!==1?'s':''} from Hostinger inbox ✓` : 'Inbox is up to date — no new replies yet' })
      await load()
    } catch (e) { setSyncMsg({ ok: false, text: `Sync failed: ${e.message}` }) }
    setSyncing(false)
    setTimeout(()=>setSyncMsg(null), 6000)
  }

  const filtered = useMemo(() => threads.filter(t => {
    if (filterUnread && !t.unread) return false
    if (!q) return true
    const qq = q.toLowerCase()
    return [t.email, t.name || '', t.lastSubject || '', t.lastBody || ''].some(v => String(v).toLowerCase().includes(qq))
  }), [threads, q, filterUnread])

  if (openEmail) return <ThreadDetail email={openEmail} onBack={()=>{ setOpenEmail(null); load() }}/>

  return (
    <div className="nz-card overflow-hidden">
      <div className="px-4 py-3 border-b border-white/5 flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-white/40 absolute left-2.5 top-2.5"/>
          <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search conversations by name, email, subject…" className="w-full pl-8 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
        </div>
        <label className="inline-flex items-center gap-2 text-xs text-white/70 cursor-pointer">
          <input type="checkbox" checked={filterUnread} onChange={e=>setFilterUnread(e.target.checked)} className="accent-[#7A1028]"/>Unread only
        </label>
        <button onClick={syncInbox} disabled={syncing} className="nz-ghost-btn px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1.5 disabled:opacity-50">
          {syncing ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Syncing…</> : <><Inbox className="w-3.5 h-3.5"/>Sync Hostinger inbox</>}
        </button>
        <div className="text-xs text-white/50">{filtered.length} of {threads.length}</div>
      </div>
      {syncMsg && (
        <div className={`px-4 py-2 text-xs border-b border-white/5 ${syncMsg.ok ? 'bg-emerald-500/10 text-emerald-300' : 'bg-red-500/10 text-red-300'}`}>
          {syncMsg.ok ? <Check className="w-3 h-3 inline mr-1"/> : <AlertCircle className="w-3 h-3 inline mr-1"/>}
          {syncMsg.text}
        </div>
      )}
      {loading ? (
        <div className="p-8 text-center text-white/50 text-sm"><Loader2 className="w-4 h-4 animate-spin inline mr-2"/>Loading…</div>
      ) : filtered.length === 0 ? (
        <div className="p-10 text-center text-white/40 text-sm">No conversations yet. Threads appear here after you send messages from the <b className="text-white/70">Compose</b> tab.</div>
      ) : (
        <div className="divide-y divide-white/5 max-h-[600px] overflow-y-auto">
          {filtered.map(t => (
            <button key={t.email} onClick={()=>setOpenEmail(t.email)} className="w-full px-4 py-3 hover:bg-white/[0.04] text-left flex items-start gap-3">
              <div className={`mt-1 w-2 h-2 rounded-full shrink-0 ${t.unread > 0 ? 'bg-[#A52443]' : 'bg-white/20'}`}/>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-medium truncate">{t.name || t.email}</div>
                  <div className="text-[10px] text-white/50 whitespace-nowrap">{new Date(t.lastAt).toLocaleDateString()}</div>
                </div>
                <div className="text-xs text-white/60 truncate">{t.email}</div>
                <div className="text-xs text-white/80 truncate mt-0.5"><b>{t.lastSubject}</b> · {t.lastBody}</div>
                <div className="mt-1 flex items-center gap-2 flex-wrap">
                  <span className="text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-white/10 text-white/60">{t.count} msg</span>
                  {t.turn === 'your_turn' ? (
                    <span className="text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-[#A52443] text-white font-bold animate-pulse">Your turn</span>
                  ) : (
                    <span className="text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-white/10 text-white/50">Waiting on customer</span>
                  )}
                  {t.unread > 0 && <span className="text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-[#7A1028] text-white">{t.unread} unread</span>}
                  {t.quotes?.length > 0 && <span className="text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 inline-flex items-center gap-0.5"><FileText className="w-2.5 h-2.5"/>{t.quotes.length} quote{t.quotes.length!==1?'s':''}</span>}
                  {t.orders?.length > 0 && <span className="text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 inline-flex items-center gap-0.5"><ShoppingCart className="w-2.5 h-2.5"/>{t.orders.length} order{t.orders.length!==1?'s':''}</span>}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function ThreadDetail({ email, onBack }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [attachments, setAttachments] = useState([])
  const [uploading, setUploading] = useState(false)
  const [showLogReply, setShowLogReply] = useState(false)
  const [inSubject, setInSubject] = useState('')
  const [inBody, setInBody] = useState('')
  const [inReceivedAt, setInReceivedAt] = useState('')
  const [loggingIn, setLoggingIn] = useState(false)
  const [showInboundInfo, setShowInboundInfo] = useState(true)

  const load = async () => {
    setLoading(true)
    const r = await fetch(`/api/admin/threads/${encodeURIComponent(email)}`, { cache: 'no-store' })
    if (r.ok) { const j = await r.json(); setData(j) }
    setLoading(false)
  }
  useEffect(() => { load() }, [email])

  const uploadFiles = async (files) => {
    setUploading(true)
    try {
      for (const f of files) {
        if (f.size > 15 * 1024 * 1024) { setFeedback({ type: 'error', text: `${f.name}: too large (15MB max)` }); continue }
        const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f) })
        const rsp = await fetch('/api/upload-mockup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dataUrl }) })
        const j = await rsp.json()
        if (!rsp.ok) { setFeedback({ type: 'error', text: j.error || 'Upload failed' }); continue }
        setAttachments(prev => [...prev, { url: j.url, filename: f.name, mime: f.type, bytes: f.size }])
      }
    } finally { setUploading(false) }
  }

  const send = async () => {
    if (!subject.trim() || !body.trim()) { setFeedback({ type: 'error', text: 'Subject & body required' }); return }
    setSending(true); setFeedback(null)
    try {
      const r = await fetch(`/api/admin/threads/${encodeURIComponent(email)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, body, attachments }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      setSubject(''); setBody(''); setAttachments([])
      setFeedback({
        type: j.deliveryStatus === 'sent' ? 'ok' : 'warn',
        text: j.deliveryStatus === 'sent'
          ? `Email delivered to ${email} — thread updated ✓`
          : `Saved to thread, but SMTP delivery failed: ${j.message?.deliveryError || 'unknown error'}`,
      })
      await load()
    } catch (e) { setFeedback({ type: 'error', text: e.message }) }
    setSending(false)
  }

  const logInboundReply = async () => {
    if (!inBody.trim()) { setFeedback({ type: 'error', text: 'Paste the customer\'s reply first' }); return }
    setLoggingIn(true); setFeedback(null)
    try {
      const r = await fetch(`/api/admin/threads/${encodeURIComponent(email)}/log-inbound`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: inSubject || 'Customer reply', body: inBody, receivedAt: inReceivedAt || null }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      setInSubject(''); setInBody(''); setInReceivedAt(''); setShowLogReply(false)
      setFeedback({ type: 'ok', text: 'Customer reply logged to thread ✓' })
      await load()
    } catch (e) { setFeedback({ type: 'error', text: e.message }) }
    setLoggingIn(false)
  }

  return (
    <div className="nz-card overflow-hidden">
      <div className="px-4 py-3 border-b border-white/5 flex items-center justify-between">
        <button onClick={onBack} className="text-xs text-white/70 hover:text-white inline-flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5"/>Back to inbox</button>
        <div className="flex items-center gap-2">
          {data?.turn === 'your_turn' && (
            <span className="text-[10px] uppercase tracking-widest px-2 py-1 rounded-full bg-[#A52443] text-white font-bold animate-pulse">Your turn to reply</span>
          )}
          {data?.turn === 'waiting_customer' && (
            <span className="text-[10px] uppercase tracking-widest px-2 py-1 rounded-full bg-white/10 text-white/60">Waiting on customer</span>
          )}
          <div className="text-xs text-white/50">{email}</div>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-white/50 text-sm"><Loader2 className="w-4 h-4 animate-spin inline mr-2"/>Loading conversation…</div>
      ) : !data ? (
        <div className="p-8 text-center text-red-300 text-sm">Failed to load thread.</div>
      ) : (
        <div className="grid md:grid-cols-[1fr_260px] gap-0">
          {/* Messages */}
          <div className="p-4 space-y-3 max-h-[620px] overflow-y-auto">
            {/* Persistent delivery banner */}
            {feedback && (
              <div className={`px-3 py-2.5 rounded-xl border flex items-start justify-between gap-2 ${
                feedback.type === 'ok'    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200' :
                feedback.type === 'warn'  ? 'bg-amber-500/15 border-amber-500/40 text-amber-200' :
                                             'bg-red-500/15 border-red-500/40 text-red-200'
              }`}>
                <div className="text-xs font-medium flex-1">
                  {feedback.type === 'ok'   && <><Check className="w-3.5 h-3.5 inline mr-1"/>{feedback.text}</>}
                  {feedback.type === 'warn' && <><AlertCircle className="w-3.5 h-3.5 inline mr-1"/>{feedback.text}</>}
                  {feedback.type === 'error'&& <><X className="w-3.5 h-3.5 inline mr-1"/>{feedback.text}</>}
                </div>
                <button onClick={()=>setFeedback(null)} className="opacity-60 hover:opacity-100"><X className="w-3.5 h-3.5"/></button>
              </div>
            )}

            {/* One-time info about inbound replies */}
            {showInboundInfo && (
              <div className="px-3 py-2.5 rounded-xl border border-white/10 bg-white/[0.02] text-[11px] text-white/70 flex items-start gap-2">
                <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#A52443]"/>
                <div className="flex-1">
                  <div className="font-semibold text-white text-xs mb-0.5">Two-way messaging via Hostinger</div>
                  <div>Your replies go out via SMTP (with delivery status shown on each message). Customer replies arriving at <b>ashley@nomadzgear.com</b> are pulled in via IMAP — click <b>Sync Hostinger inbox</b> from the thread list any time to refresh. Everything is stored here permanently.</div>
                </div>
                <button onClick={()=>setShowInboundInfo(false)} className="opacity-60 hover:opacity-100"><X className="w-3.5 h-3.5"/></button>
              </div>
            )}

            {data.messages.length === 0 ? (
              <div className="text-center text-white/40 text-sm py-8">No messages yet.</div>
            ) : data.messages.map(m => (
              <div key={m.id} className={`p-3 rounded-xl ${m.direction === 'outbound' ? 'bg-[#7A1028]/15 border border-[#7A1028]/30 ml-6' : 'bg-emerald-500/10 border border-emerald-500/30 mr-6'}`}>
                <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-widest">
                  <span className={m.direction === 'outbound' ? 'text-[#A52443] font-semibold' : 'text-emerald-300 font-semibold'}>{m.direction === 'outbound' ? 'You → ' + email : email + ' → You'}</span>
                  <span className="text-white/40">{new Date(m.sentAt).toLocaleString()}</span>
                </div>
                {m.subject && <div className="mt-1 font-semibold text-sm">{m.subject}</div>}
                <div className="mt-1 text-sm whitespace-pre-wrap text-white/85">{m.body}</div>
                {m.attachments?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {m.attachments.map((a, i) => (
                      <a key={i} href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[10px] bg-white/5 border border-white/10 rounded px-2 py-1 hover:border-[#A52443] transition">
                        <Paperclip className="w-2.5 h-2.5 text-[#A52443]"/>{a.filename}
                      </a>
                    ))}
                  </div>
                )}
                <div className="mt-1.5 flex items-center gap-2 flex-wrap text-[9px]">
                  {m.direction === 'outbound' && m.deliveryStatus === 'sent'   && <span className="text-emerald-300"><Check className="w-2.5 h-2.5 inline"/> Delivered</span>}
                  {m.direction === 'outbound' && m.deliveryStatus === 'failed' && <span className="text-red-400">Delivery failed{m.deliveryError ? `: ${m.deliveryError}` : ''}</span>}
                  {m.direction === 'inbound'  && m.source === 'manual_log'     && <span className="text-white/40 italic">Manually logged</span>}
                  {m.fromLog && <span className="text-white/40 italic">From blast history</span>}
                </div>
              </div>
            ))}

            {/* Reply composer */}
            <div className="mt-4 pt-3 border-t border-white/5 space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-[10px] uppercase tracking-widest text-white/50">Reply to {email}</div>
                <button onClick={()=>setShowLogReply(v => !v)} className="text-[10px] text-[#A52443] hover:underline inline-flex items-center gap-1">
                  <Inbox className="w-3 h-3"/>{showLogReply ? 'Cancel' : 'Log customer reply'}
                </button>
              </div>

              {showLogReply ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2">
                  <div className="text-[10px] text-emerald-300 uppercase tracking-widest font-semibold">Paste the customer&apos;s reply from your inbox</div>
                  <input value={inSubject} onChange={e=>setInSubject(e.target.value)} placeholder="Subject (optional)" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-emerald-400"/>
                  <textarea rows={4} value={inBody} onChange={e=>setInBody(e.target.value)} placeholder="Copy/paste what the customer said…" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-emerald-400"/>
                  <div className="flex items-center gap-2">
                    <label className="text-[10px] uppercase tracking-widest text-white/50">Received at</label>
                    <input type="datetime-local" value={inReceivedAt} onChange={e=>setInReceivedAt(e.target.value)} className="bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-xs outline-none focus:border-emerald-400"/>
                    <span className="text-[9px] text-white/40">leave blank = now</span>
                  </div>
                  <button onClick={logInboundReply} disabled={loggingIn} className="px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50">
                    {loggingIn ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Saving…</> : <><Check className="w-3.5 h-3.5"/>Log this reply</>}
                  </button>
                </div>
              ) : (
                <>
                  <input value={subject} onChange={e=>setSubject(e.target.value)} placeholder="Subject" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
                  <textarea rows={4} value={body} onChange={e=>setBody(e.target.value)} placeholder="Write your message… (will be emailed to the customer + saved here)" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
                  {/* Attachments */}
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs text-white/70 hover:text-white cursor-pointer">
                      {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Paperclip className="w-3.5 h-3.5"/>}
                      <span>{uploading ? 'Uploading…' : 'Attach image / file'}</span>
                      <input type="file" multiple accept="image/*,application/pdf,image/svg+xml" className="hidden" disabled={uploading} onChange={e=>{ uploadFiles(Array.from(e.target.files||[])); e.target.value='' }}/>
                    </label>
                    {attachments.length > 0 && (
                      <div className="flex flex-wrap gap-1 justify-end">
                        {attachments.map((a, i) => (
                          <span key={i} className="inline-flex items-center gap-1 text-[10px] bg-white/5 border border-white/10 rounded px-2 py-0.5">
                            <Paperclip className="w-2.5 h-2.5 text-[#A52443]"/>{a.filename.length > 20 ? a.filename.slice(0, 18)+'…' : a.filename}
                            <button onClick={()=>setAttachments(prev => prev.filter((_, idx) => idx !== i))}><X className="w-2.5 h-2.5"/></button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <button onClick={send} disabled={sending || uploading} className="nz-orange-btn px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5">
                    {sending ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Sending…</> : <><Send className="w-3.5 h-3.5"/>Send reply to {email}</>}
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Right rail — customer + linked records */}
          <div className="border-l border-white/5 p-4 space-y-4 bg-white/[0.02]">
            <div>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Customer</div>
              <div className="font-medium">{data.customer?.name || '—'}</div>
              <div className="text-xs text-white/60 break-all">{email}</div>
              {data.customer?.phone && <div className="text-xs text-white/60">{data.customer.phone}</div>}
            </div>
            {data.quotes.length > 0 && (
              <div>
                <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1.5 inline-flex items-center gap-1"><FileText className="w-3 h-3"/>Quotes ({data.quotes.length})</div>
                <div className="space-y-1.5">
                  {data.quotes.map(q => (
                    <a key={q.code} href={`/admin/orders?tab=quotes`} className="block p-2 rounded-lg bg-white/[0.03] border border-white/5 hover:border-[#A52443]/40 transition text-xs">
                      <div className="flex justify-between items-center gap-1">
                        <span className="font-medium text-[#A52443]">{q.code}</span>
                        <span>${(q.total||0).toFixed(2)}</span>
                      </div>
                      <div className="text-[10px] text-white/50 mt-0.5">{q.status} · {new Date(q.createdAt).toLocaleDateString()}</div>
                    </a>
                  ))}
                </div>
              </div>
            )}
            {data.orders.length > 0 && (
              <div>
                <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1.5 inline-flex items-center gap-1"><ShoppingCart className="w-3 h-3"/>Orders ({data.orders.length})</div>
                <div className="space-y-1.5">
                  {data.orders.map(o => (
                    <a key={o.code} href={`/admin/orders?open=${o.id}`} className="block p-2 rounded-lg bg-white/[0.03] border border-white/5 hover:border-[#A52443]/40 transition text-xs">
                      <div className="flex justify-between items-center gap-1">
                        <span className="font-medium text-emerald-300">{o.code}</span>
                        <span>${(o.total||0).toFixed(2)}</span>
                      </div>
                      <div className="text-[10px] text-white/50 mt-0.5">{o.status} · {(o.method||'').toUpperCase()}</div>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

