'use client'
import { useEffect, useState, useMemo, useRef } from 'react'
import Link from 'next/link'
import {
  Inbox, Send, Edit3, FileText, Archive, Trash2, RefreshCw, Search,
  Reply, ReplyAll, Forward, MoreHorizontal, ArrowLeft, ExternalLink, Loader2,
  Star, Clock, Mail, ClipboardList, Megaphone, Settings, CheckCircle2, ChevronDown,
  Paperclip, User, MapPin, Phone, ShoppingBag, X, Check, AlertCircle, HardDrive
} from 'lucide-react'

const TABS = [
  { key: 'inbox',     label: 'Inbox',        icon: Inbox,       href: '/admin/messages' },
  { key: 'sent',      label: 'Sent',         icon: Send,        href: '/admin/messages?tab=sent' },
  { key: 'compose',   label: 'Compose',      icon: Edit3,       href: '/admin/messages?tab=compose' },
  { key: 'blast',     label: 'Message Blast',icon: Megaphone,   href: '/admin/message-blast' },
  { key: 'templates', label: 'Templates',    icon: FileText,    href: '/admin/email-templates' },
  { key: 'drafts',    label: 'Drafts',       icon: FileText,    href: '/admin/messages?tab=drafts' },
  { key: 'logs',      label: 'Delivery Logs',icon: ClipboardList,href: '/admin/delivery-logs' },
  { key: 'settings',  label: 'Settings',     icon: Settings,    href: '/admin/email-settings' },
]

export default function InboxClient() {
  const [tab, setTab] = useState('inbox')
  const [threads, setThreads] = useState([])
  const [openEmail, setOpenEmail] = useState(null)
  const [openMessages, setOpenMessages] = useState([])
  const [openCustomer, setOpenCustomer] = useState(null)
  const [openOrders, setOpenOrders] = useState([])
  const [loading, setLoading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [q, setQ] = useState('')
  const [replyBody, setReplyBody] = useState('')
  const [replySubject, setReplySubject] = useState('')
  const [replying, setReplying] = useState(false)
  const [health, setHealth] = useState(null)
  const [drafts, setDrafts] = useState([])

  // Compose state
  const [composeTo, setComposeTo] = useState('')
  const [composeSubject, setComposeSubject] = useState('')
  const [composeBody, setComposeBody] = useState('')
  const [composeSending, setComposeSending] = useState(false)
  const [composeMsg, setComposeMsg] = useState(null)

  const loadThreads = async () => {
    setLoading(true)
    try { const r = await fetch('/api/admin/threads'); if (r.ok) { const j = await r.json(); setThreads(j.threads || []) } } finally { setLoading(false) }
  }
  const loadHealth = async () => { try { const r = await fetch('/api/admin/email/health'); if (r.ok) setHealth(await r.json()) } catch(_){ /* noop */ } }
  const loadDrafts = async () => { try { const r = await fetch('/api/admin/email/drafts'); if (r.ok) { const j = await r.json(); setDrafts(j.drafts || []) } } catch(_){ /* noop */ } }

  useEffect(() => { loadThreads(); loadHealth(); loadDrafts() }, [])
  useEffect(() => { const t = setInterval(() => { loadThreads(); loadHealth() }, 60000); return () => clearInterval(t) }, [])

  const sync = async () => {
    setSyncing(true)
    try {
      const r = await fetch('/api/admin/threads/sync-inbox', { method: 'POST', headers: {'Content-Type':'application/json'}, body: '{}' })
      if (r.ok) await loadThreads()
    } finally { setSyncing(false) }
  }

  const openThread = async (email) => {
    setOpenEmail(email); setOpenMessages([]); setOpenCustomer(null); setOpenOrders([])
    const [r1, r2] = await Promise.all([
      fetch(`/api/admin/threads/${encodeURIComponent(email)}`),
      fetch(`/api/admin/customers?search=${encodeURIComponent(email)}`).catch(() => null),
    ])
    if (r1.ok) {
      const j = await r1.json()
      setOpenMessages(j.messages || [])
      setOpenCustomer(j.customer || null)
      // Prefill reply subject from last inbound
      const lastIn = [...(j.messages || [])].reverse().find(m => m.direction === 'inbound')
      const s = lastIn?.subject || j.messages?.[0]?.subject || ''
      setReplySubject(s.startsWith('Re:') ? s : (s ? `Re: ${s}` : ''))
    }
    // Load related orders
    try {
      const r3 = await fetch(`/api/admin/orders?email=${encodeURIComponent(email)}&limit=5`)
      if (r3?.ok) { const j = await r3.json(); setOpenOrders(j.orders || []) }
    } catch(_) { /* noop */ }
  }

  const [forwardMode, setForwardMode] = useState(false)
  const [forwardTo, setForwardTo] = useState('')
  const [deleting, setDeleting] = useState(false)

  const startForward = () => {
    const first = openMessages[0]
    const originalSubject = first?.subject || ''
    setReplySubject(originalSubject.startsWith('Fwd:') ? originalSubject : `Fwd: ${originalSubject}`)
    const quoted = openMessages.map(m => `\n\n--- ${m.direction === 'outbound' ? 'Sent' : 'Received'} on ${new Date(m.sentAt).toLocaleString()} from ${m.threadEmail} ---\n${m.body || ''}`).join('\n')
    setReplyBody(quoted)
    setForwardTo('')
    setForwardMode(true)
    setTimeout(() => document.getElementById('forward-to-input')?.focus(), 50)
  }
  const sendForward = async () => {
    if (!forwardTo || !replyBody.trim()) return
    setReplying(true)
    try {
      const r = await fetch('/api/admin/email/send', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ to: forwardTo, subject: replySubject, body: replyBody }),
      })
      const j = await r.json()
      if (j.ok) { setForwardMode(false); setReplyBody(''); setForwardTo(''); await loadThreads(); alert('Forwarded successfully.') }
      else if (j.skipped) alert('Forward blocked: ' + j.reason)
      else alert('Forward failed: ' + (j.error || 'unknown'))
    } finally { setReplying(false) }
  }
  const deleteThread = async () => {
    if (!openEmail) return
    if (!confirm(`Move this conversation with ${openEmail} to Archive?`)) return
    setDeleting(true)
    try {
      // Archive locally (thread level).  Uses existing PATCH endpoint that supports {archived}.
      const r = await fetch(`/api/admin/threads/${encodeURIComponent(openEmail)}`, {
        method: 'PATCH', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ archived: true }),
      })
      if (r.ok) { setOpenEmail(null); await loadThreads() }
      else alert('Delete failed. It may still be shown until the next IMAP sync.')
    } finally { setDeleting(false) }
  }

  const sendReply = async () => {
    if (!openEmail || !replyBody.trim()) return
    setReplying(true)
    try {
      const r = await fetch(`/api/admin/threads/${encodeURIComponent(openEmail)}`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ subject: replySubject, body: replyBody }) })
      const j = await r.json()
      if (r.ok) { setReplyBody(''); await openThread(openEmail); await loadThreads() }
      else { alert('Send failed: ' + (j.error || 'unknown')) }
    } finally { setReplying(false) }
  }

  const sendCompose = async () => {
    if (!composeTo || !composeSubject || !composeBody) { setComposeMsg({ok:false,text:'Fill in all fields'}); return }
    setComposeSending(true); setComposeMsg(null)
    try {
      const r = await fetch('/api/admin/email/send', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ to: composeTo, subject: composeSubject, body: composeBody }) })
      const j = await r.json()
      if (j.ok) { setComposeMsg({ok:true,text:'Email sent successfully'}); setComposeTo(''); setComposeSubject(''); setComposeBody(''); await loadThreads() }
      else if (j.skipped) { setComposeMsg({ok:false,text:`Skipped: ${j.reason}`}) }
      else { setComposeMsg({ok:false,text:j.error || 'Send failed'}) }
    } finally { setComposeSending(false) }
  }

  const saveDraft = async () => {
    if (!composeTo && !composeSubject && !composeBody) return
    const r = await fetch('/api/admin/email/drafts', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ to: composeTo, subject: composeSubject, body: composeBody }) })
    if (r.ok) { setComposeMsg({ok:true,text:'Draft saved'}); await loadDrafts() }
  }

  const inboxCount = threads.reduce((n, t) => n + (t.unread || 0), 0)
  const sentCount = openMessages.filter(m => m.direction === 'outbound').length

  const [sentMessages, setSentMessages] = useState([])
  const loadSent = async () => {
    try {
      const r = await fetch('/api/admin/email/log?status=sent&limit=200')
      if (r.ok) { const j = await r.json(); setSentMessages(j.rows || []) }
    } catch(_){ /* noop */ }
  }
  useEffect(() => { if (tab === 'sent') loadSent() }, [tab])

  const filtered = useMemo(() => threads.filter(t => {
    if (!q) return true
    const qq = q.toLowerCase()
    return [t.email, t.name, t.lastSubject, t.lastBody].some(v => String(v || '').toLowerCase().includes(qq))
  }), [threads, q])

  return (
    <div className="space-y-4">
      {/* Page header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Communications</div>
          <h1 className="text-3xl font-semibold">{tab === 'inbox' ? 'Inbox' : tab === 'sent' ? 'Sent' : tab === 'compose' ? 'Compose' : tab === 'drafts' ? 'Drafts' : 'Communications'}</h1>
          <div className="text-sm text-white/60 mt-1">Manage your emails, replies and customer conversations.</div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => { setTab('compose'); setOpenEmail(null) }} className="nz-ghost-btn px-4 py-2 rounded-lg text-xs inline-flex items-center gap-2"><Edit3 className="w-3.5 h-3.5"/>Test Email</button>
        </div>
      </div>

      {/* Top tab strip */}
      <div className="flex items-center gap-1 border-b border-white/10 overflow-x-auto pb-0">
        {TABS.map(t => {
          const isLocal = ['inbox','sent','compose','drafts'].includes(t.key)
          const active = isLocal && tab === t.key
          const Cmp = isLocal ? 'button' : Link
          const props = isLocal ? { onClick: () => setTab(t.key) } : { href: t.href }
          return (
            <Cmp key={t.key} {...props} className={`px-4 py-3 text-sm inline-flex items-center gap-2 border-b-2 whitespace-nowrap ${active ? 'border-[#A52443] text-white' : 'border-transparent text-white/60 hover:text-white'}`}>
              <t.icon className="w-4 h-4"/>{t.label}
            </Cmp>
          )
        })}
      </div>

      {/* Main 3-column grid */}
      {(tab === 'inbox' || tab === 'sent') && (
        <div className="grid grid-cols-12 gap-4 h-[calc(100vh-260px)] min-h-[560px]">
          {/* Left: mailboxes */}
          <aside className="col-span-2 nz-card p-3 flex flex-col gap-2 min-w-0">
            <button onClick={() => setTab('compose')} className="nz-orange-btn w-full py-2.5 rounded-lg text-sm inline-flex items-center justify-center gap-2"><Edit3 className="w-4 h-4"/>Compose</button>
            <div className="text-[10px] uppercase tracking-widest text-white/40 mt-3 px-2">Mailboxes</div>
            <MailboxBtn active={tab==='inbox'} onClick={() => setTab('inbox')} icon={Inbox} label="Inbox" count={inboxCount || null}/>
            <MailboxBtn active={tab==='sent'} onClick={() => setTab('sent')} icon={Send} label="Sent"/>
            <MailboxBtn onClick={() => setTab('drafts')} icon={FileText} label="Drafts" count={drafts.length || null}/>
            <MailboxBtn icon={Archive} label="Archive"/>
            <MailboxBtn icon={Trash2} label="Trash"/>
            <div className="mt-auto rounded-lg border border-white/10 bg-white/[0.03] p-3">
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1 inline-flex items-center gap-1.5"><HardDrive className="w-3 h-3"/>Hostinger IMAP</div>
              <div className={`text-xs font-semibold inline-flex items-center gap-1.5 ${health?.imapConfigured ? 'text-emerald-300' : 'text-amber-300'}`}>{health?.imapConfigured ? <><CheckCircle2 className="w-3 h-3"/>Connected</> : <><AlertCircle className="w-3 h-3"/>Not connected</>}</div>
              <div className="text-[10px] text-white/50 mt-1">Mode: <span className={`font-mono ${health?.deliveryMode==='live'?'text-emerald-300':'text-amber-300'}`}>{(health?.deliveryMode || '?').toUpperCase()}</span></div>
            </div>
          </aside>

          {/* Middle: email list */}
          <div className="col-span-4 nz-card overflow-hidden flex flex-col min-w-0">
            <div className="px-3 py-2 border-b border-white/10 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-white/40 absolute left-2.5 top-2.5"/>
                <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search emails…" className="w-full pl-8 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
              </div>
              <button onClick={sync} disabled={syncing} className="p-2 rounded-lg hover:bg-white/5 disabled:opacity-50" title="Sync Hostinger inbox">{syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <RefreshCw className="w-3.5 h-3.5"/>}</button>
            </div>
            <div className="px-3 py-1.5 border-b border-white/5 text-[10px] text-white/50 flex items-center justify-between">
              <span>{filtered.length} conversations</span>
              {loading && <Loader2 className="w-3 h-3 animate-spin"/>}
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-white/5">
              {tab === 'sent' ? (
                // Sent view — only outbound emails logged via sendEmail
                sentMessages.length === 0 ? (<div className="p-8 text-center text-white/40 text-sm">No sent emails yet.</div>) :
                sentMessages.map((m, i) => (
                  <button key={i} onClick={() => { setOpenEmail(m.recipient); openThread(m.recipient) }} className="w-full text-left px-3 py-3 hover:bg-white/[0.04] transition">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-full bg-[#7A1028]/30 border border-[#A52443]/40 flex items-center justify-center text-[10px] font-semibold shrink-0">AS</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-medium text-sm truncate">To: {m.recipient}</div>
                          <div className="text-[10px] text-white/50 whitespace-nowrap">{new Date(m.createdAt).toLocaleDateString(undefined, { month:'short', day:'numeric' })}</div>
                        </div>
                        <div className="text-xs text-white/80 truncate mt-0.5 font-medium">{m.subject || '(no subject)'}</div>
                        <div className="text-xs text-white/50 truncate mt-0.5 font-mono">{m.emailType || 'transactional'} · {m.status}</div>
                      </div>
                    </div>
                  </button>
                ))
              ) : (
                <>
              {filtered.length === 0 && !loading && (<div className="p-8 text-center text-white/40 text-sm">No conversations yet.</div>)}
              {filtered.map(t => (
                <button key={t.email} onClick={() => openThread(t.email)} className={`w-full text-left px-3 py-3 hover:bg-white/[0.04] transition ${openEmail === t.email ? 'bg-white/[0.05]' : ''}`}>
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-full bg-[#7A1028]/30 border border-[#A52443]/40 flex items-center justify-center text-[10px] font-semibold shrink-0">{(t.name || t.email).slice(0,2).toUpperCase()}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-medium text-sm truncate">{t.name || t.email.split('@')[0]}</div>
                        <div className="text-[10px] text-white/50 whitespace-nowrap">{new Date(t.lastAt).toLocaleDateString(undefined, { month:'short', day:'numeric' })}</div>
                      </div>
                      <div className="text-xs text-white/80 truncate mt-0.5 font-medium">{t.lastSubject || '(no subject)'}</div>
                      <div className="text-xs text-white/50 truncate mt-0.5">{(t.lastBody || '').slice(0, 90)}</div>
                      <div className="flex items-center gap-1 mt-1">
                        {t.unread > 0 && <span className="w-2 h-2 rounded-full bg-[#A52443]"/>}
                        {t.count > 1 && <span className="text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-white/10 text-white/60">{t.count}</span>}
                      </div>
                    </div>
                  </div>
                </button>
              ))}
                </>
              )}
            </div>
            <div className="px-3 py-1.5 border-t border-white/5 text-[10px] text-white/40 flex items-center justify-between">
              <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"/>Updated just now</span>
              <span>Connected to Hostinger IMAP</span>
            </div>
          </div>

          {/* Right: message viewer */}
          <div className="col-span-6 nz-card overflow-hidden flex flex-col min-w-0">
            {!openEmail ? (
              <div className="flex-1 flex items-center justify-center text-white/40 text-sm p-8">Select an email to read.</div>
            ) : (
              <>
                {/* Actions bar */}
                <div className="px-4 py-2 border-b border-white/10 flex items-center gap-1 flex-wrap">
                  <button onClick={() => setOpenEmail(null)} className="px-2 py-1 rounded hover:bg-white/5 text-xs inline-flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5"/>Back</button>
                  <div className="h-4 w-px bg-white/10 mx-1"/>
                  <ActionBtn icon={Reply} label="Reply" onClick={() => { setForwardMode(false); document.getElementById('reply-textarea')?.focus() }}/>
                  <ActionBtn icon={Forward} label="Forward" onClick={startForward}/>
                  <ActionBtn icon={Archive} label="Archive" onClick={deleteThread}/>
                  <ActionBtn icon={Trash2} label="Delete" onClick={deleteThread}/>
                </div>
                {/* Thread content */}
                <div className="flex-1 flex">
                  <div className="flex-1 overflow-y-auto p-4 space-y-4">
                    <div>
                      <h2 className="text-xl font-semibold">{openMessages[0]?.subject || '(no subject)'}</h2>
                    </div>
                    {openMessages.map(m => (
                      <div key={m.id} className={`rounded-xl border p-4 ${m.direction === 'outbound' ? 'border-[#A52443]/30 bg-[#7A1028]/10' : 'border-white/10 bg-white/[0.02]'}`}>
                        <div className="flex items-start justify-between mb-2">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-full bg-[#7A1028]/30 flex items-center justify-center text-[10px] font-semibold">{m.direction === 'outbound' ? 'AS' : (openCustomer?.name || m.threadEmail || 'C').slice(0,2).toUpperCase()}</div>
                            <div>
                              <div className="text-sm font-medium">{m.direction === 'outbound' ? 'Ashley (you)' : (openCustomer?.name || m.imap?.fromName || m.threadEmail)}</div>
                              <div className="text-[10px] text-white/50">{m.direction === 'outbound' ? `To: ${m.threadEmail}` : `From: ${m.threadEmail}`}</div>
                            </div>
                          </div>
                          <div className="text-[10px] text-white/50">{new Date(m.sentAt).toLocaleString()}</div>
                        </div>
                        <div className="text-sm text-white/90 whitespace-pre-wrap leading-relaxed">{m.body}</div>
                        {m.attachments?.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {m.attachments.map((a, i) => (<span key={i} className="text-[11px] px-2 py-1 rounded bg-white/10 inline-flex items-center gap-1"><Paperclip className="w-3 h-3"/>{a.filename}</span>))}
                          </div>
                        )}
                        {m.direction === 'outbound' && m.deliveryStatus && (
                          <div className="mt-2 text-[10px] text-white/50 inline-flex items-center gap-1">
                            {m.deliveryStatus === 'sent' ? <><CheckCircle2 className="w-3 h-3 text-emerald-400"/>Delivered</> : <><AlertCircle className="w-3 h-3 text-red-400"/>Failed: {m.deliveryError}</>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {/* Right context panel */}
                  <aside className="w-64 border-l border-white/10 p-4 space-y-4 overflow-y-auto shrink-0 hidden lg:block">
                    <div>
                      <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Contact</div>
                      <div className="font-medium text-sm">{openCustomer?.name || openMessages[0]?.imap?.fromName || openEmail}</div>
                      <div className="text-xs text-white/60 mt-1 flex items-center gap-1.5"><Mail className="w-3 h-3"/>{openEmail}</div>
                      {openCustomer?.phone && <div className="text-xs text-white/60 mt-1 flex items-center gap-1.5"><Phone className="w-3 h-3"/>{openCustomer.phone}</div>}
                      {openCustomer && <Link href={`/admin/customers?open=${openCustomer.id}`} className="text-[11px] text-[#A52443] hover:underline mt-2 inline-block">View customer profile</Link>}
                    </div>
                    {openOrders.length > 0 && (
                      <div>
                        <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Recent orders</div>
                        <div className="space-y-1.5">
                          {openOrders.slice(0,5).map(o => (
                            <Link key={o.id} href={`/admin/orders?open=${o.id}`} className="block rounded-lg border border-white/10 bg-white/[0.02] p-2 hover:bg-white/[0.05]">
                              <div className="flex items-center justify-between">
                                <div className="text-xs font-medium">{o.code}</div>
                                <span className={`text-[9px] px-1.5 py-0.5 rounded ${o.status === 'delivered' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-white/60'}`}>{o.status}</span>
                              </div>
                              <div className="text-[10px] text-white/50 mt-0.5">${(o.totals?.total || 0).toFixed(2)} · {new Date(o.createdAt).toLocaleDateString()}</div>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </aside>
                </div>
                {/* Reply / Forward composer */}
                <div className="border-t border-white/10 p-3 space-y-2">
                  {forwardMode && (
                    <div>
                      <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Forward to</div>
                      <input id="forward-to-input" value={forwardTo} onChange={e=>setForwardTo(e.target.value)} placeholder="recipient@example.com" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm"/>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <input value={replySubject} onChange={e=>setReplySubject(e.target.value)} placeholder="Subject" className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm"/>
                  </div>
                  <textarea id="reply-textarea" value={replyBody} onChange={e=>setReplyBody(e.target.value)} rows={forwardMode ? 8 : 4} placeholder={forwardMode ? 'Add a note above the forwarded message…' : 'Type your reply…'} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm"/>
                  <div className="flex items-center justify-between">
                    <div className="text-[10px] text-white/50">Sending from <b>ashley@nomadzgear.com</b> via Hostinger SMTP</div>
                    <div className="flex items-center gap-2">
                      {forwardMode && <button onClick={()=>setForwardMode(false)} className="nz-ghost-btn px-3 py-1.5 rounded-lg text-xs">Cancel</button>}
                      <button onClick={forwardMode ? sendForward : sendReply} disabled={replying || !replyBody.trim() || (forwardMode && !forwardTo)} className="nz-orange-btn px-5 py-1.5 rounded-lg text-xs inline-flex items-center gap-2 disabled:opacity-50">
                        {replying ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Sending…</> : <><Send className="w-3.5 h-3.5"/>{forwardMode ? 'Send Forward' : 'Send Reply'}</>}
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Compose tab */}
      {tab === 'compose' && (
        <div className="nz-card p-6 max-w-3xl">
          <h2 className="text-lg font-semibold mb-4">New message</h2>
          <div className="space-y-3">
            <div>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">To</div>
              <input value={composeTo} onChange={e=>setComposeTo(e.target.value)} placeholder="customer@example.com" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm"/>
              <div className="text-[10px] text-white/40 mt-1">Sending from <b>ashley@nomadzgear.com</b>. Placeholder domains (example.com, test.com) are blocked automatically.</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Subject</div>
              <input value={composeSubject} onChange={e=>setComposeSubject(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm"/>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Message</div>
              <textarea value={composeBody} onChange={e=>setComposeBody(e.target.value)} rows={12} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm"/>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={sendCompose} disabled={composeSending} className="nz-orange-btn px-5 py-2 rounded-lg text-xs inline-flex items-center gap-2">{composeSending ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Sending…</> : <><Send className="w-3.5 h-3.5"/>Send</>}</button>
              <button onClick={saveDraft} className="nz-ghost-btn px-4 py-2 rounded-lg text-xs">Save Draft</button>
              {composeMsg && (<span className={`text-xs inline-flex items-center gap-1 ${composeMsg.ok?'text-emerald-300':'text-amber-300'}`}>{composeMsg.ok?<Check className="w-3 h-3"/>:<X className="w-3 h-3"/>}{composeMsg.text}</span>)}
            </div>
          </div>
        </div>
      )}

      {/* Drafts tab */}
      {tab === 'drafts' && (
        <div className="nz-card p-4">
          <div className="text-sm font-semibold mb-3">Drafts ({drafts.length})</div>
          {drafts.length === 0 ? (<div className="text-white/40 text-sm py-8 text-center">No drafts yet.</div>) : (
            <div className="divide-y divide-white/5">
              {drafts.map(d => (
                <button key={d.id} onClick={() => { setComposeTo(d.to || ''); setComposeSubject(d.subject || ''); setComposeBody(d.body || ''); setTab('compose') }} className="w-full text-left py-3 px-2 hover:bg-white/[0.03]">
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-medium">{d.subject || '(no subject)'}</div>
                    <div className="text-[10px] text-white/50">{new Date(d.updatedAt).toLocaleString()}</div>
                  </div>
                  <div className="text-xs text-white/60">To: {d.to || '—'}</div>
                  <div className="text-xs text-white/50 truncate mt-1">{(d.body || '').slice(0,120)}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function MailboxBtn({ icon: Icon, label, count, active, onClick }) {
  return (
    <button onClick={onClick} className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm ${active ? 'bg-[#7A1028]/20 border border-[#A52443]/40 text-white' : 'hover:bg-white/[0.04] text-white/80'}`}>
      <span className="inline-flex items-center gap-2"><Icon className="w-4 h-4"/>{label}</span>
      {count != null && <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/70">{count}</span>}
    </button>
  )
}
function ActionBtn({ icon: Icon, label, onClick }) {
  return (
    <button onClick={onClick} className="px-2 py-1 rounded hover:bg-white/5 text-xs inline-flex items-center gap-1 text-white/70 hover:text-white">
      <Icon className="w-3.5 h-3.5"/>{label}
    </button>
  )
}
