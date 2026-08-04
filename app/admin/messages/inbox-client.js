'use client'
import { useEffect, useState, useMemo, useCallback } from 'react'
import Link from 'next/link'
import { CreateQuoteModal } from '@/app/admin/quotes/quotes-client'
import {
  Inbox, Send, Edit3, FileText, Archive, Trash2, RefreshCw, Search,
  Reply, Forward, ArrowLeft, Loader2,
  Mail, ClipboardList, Megaphone, Settings, CheckCircle2,
  Paperclip, Phone, X, Check, AlertCircle, HardDrive, RotateCcw
} from 'lucide-react'

// Top tabs. Local-state tabs (inbox/sent/drafts/trash/compose) toggle in-page.
// Non-local tabs open the dedicated page.
const TABS = [
  { key: 'inbox',     label: 'Inbox',        icon: Inbox },
  { key: 'sent',      label: 'Sent',         icon: Send },
  { key: 'compose',   label: 'Compose',      icon: Edit3 },
  { key: 'drafts',    label: 'Drafts',       icon: FileText },
  { key: 'trash',     label: 'Trash',        icon: Trash2 },
  { key: 'blast',     label: 'Message Blast',icon: Megaphone, href: '/admin/message-blast' },
  { key: 'templates', label: 'Templates',    icon: FileText,  href: '/admin/email-templates' },
  { key: 'logs',      label: 'Delivery Logs',icon: ClipboardList, href: '/admin/delivery-logs' },
  { key: 'settings',  label: 'Settings',     icon: Settings,  href: '/admin/email-settings' },
]

export default function InboxClient() {
  const [tab, setTab] = useState('inbox')
  const [threads, setThreads] = useState([])
  const [folderMessages, setFolderMessages] = useState([])   // for sent / trash / drafts
  const [openMessageId, setOpenMessageId] = useState(null)   // single-message view for sent/trash
  const [openMessage, setOpenMessage] = useState(null)
  const [openEmail, setOpenEmail] = useState(null)           // active thread email (for inbox)
  const [openMessages, setOpenMessages] = useState([])
  const [openCustomer, setOpenCustomer] = useState(null)
  const [openOrders, setOpenOrders] = useState([])
  const [threadQuotes, setThreadQuotes] = useState([])       // quotes for the active thread
  const [quoteModal, setQuoteModal] = useState(null)         // { mode: 'create'|'edit', quoteId? }
  const [quoteBusy, setQuoteBusy] = useState(null)           // quoteId currently mid-action
  const [loading, setLoading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [syncResult, setSyncResult] = useState(null)
  const [q, setQ] = useState('')
  const [replyBody, setReplyBody] = useState('')
  const [replySubject, setReplySubject] = useState('')
  const [replying, setReplying] = useState(false)
  const [health, setHealth] = useState(null)
  const [drafts, setDrafts] = useState([])
  const [banner, setBanner] = useState(null) // { ok:bool, text:string }

  // Compose
  const [composeTo, setComposeTo] = useState('')
  const [composeSubject, setComposeSubject] = useState('')
  const [composeBody, setComposeBody] = useState('')
  const [composeSending, setComposeSending] = useState(false)

  // Forward
  const [forwardMode, setForwardMode] = useState(false)
  const [forwardTo, setForwardTo] = useState('')

  const showBanner = (ok, text) => { setBanner({ ok, text }); setTimeout(() => setBanner(null), 4500) }

  const loadThreads = useCallback(async () => {
    setLoading(true)
    try { const r = await fetch('/api/admin/threads'); if (r.ok) { const j = await r.json(); setThreads(j.threads || []) } }
    finally { setLoading(false) }
  }, [])
  const loadFolder = useCallback(async (folder) => {
    setLoading(true)
    try {
      const r = await fetch(`/api/admin/messages/folder?folder=${folder}&limit=200${q ? '&q=' + encodeURIComponent(q) : ''}`)
      if (r.ok) { const j = await r.json(); setFolderMessages(j.messages || []) }
    } finally { setLoading(false) }
  }, [q])
  const loadHealth = useCallback(async () => { try { const r = await fetch('/api/admin/email/health'); if (r.ok) setHealth(await r.json()) } catch(_){ /* noop */ } }, [])
  const loadDrafts = useCallback(async () => { try { const r = await fetch('/api/admin/email/drafts'); if (r.ok) { const j = await r.json(); setDrafts(j.drafts || []) } } catch(_){ /* noop */ } }, [])

  useEffect(() => { loadThreads(); loadHealth(); loadDrafts() }, [loadThreads, loadHealth, loadDrafts])
  useEffect(() => { const t = setInterval(() => { loadThreads(); loadHealth() }, 60000); return () => clearInterval(t) }, [loadThreads, loadHealth])
  useEffect(() => { if (tab === 'sent' || tab === 'trash') loadFolder(tab); else if (tab === 'drafts') loadDrafts() }, [tab, loadFolder, loadDrafts])

  const sync = async () => {
    setSyncing(true); setSyncResult(null)
    try {
      const r = await fetch('/api/admin/threads/sync-inbox', { method: 'POST', headers: {'Content-Type':'application/json'}, body: '{}' })
      const j = await r.json()
      setSyncResult(j)
      if (r.ok) { await loadThreads(); if (tab === 'sent' || tab === 'trash') await loadFolder(tab) }
      showBanner(r.ok, r.ok ? `Synced · inbox ${j.inbox?.imported||0}, sent ${j.sent?.imported||0}, trash ${j.trash?.imported||0}` : (j.error || 'Sync failed'))
    } catch (e) { showBanner(false, 'Sync error: ' + e.message) }
    finally { setSyncing(false) }
  }

  const loadThreadQuotes = useCallback(async (email) => {
    if (!email) { setThreadQuotes([]); return }
    try {
      const r = await fetch(`/api/admin/threads/${encodeURIComponent(email)}/quotes`, { cache: 'no-store' })
      if (r.ok) { const j = await r.json(); setThreadQuotes(j.quotes || []) }
      else setThreadQuotes([])
    } catch { setThreadQuotes([]) }
  }, [])

  const openThread = async (email) => {
    setOpenMessageId(null); setOpenMessage(null)
    setOpenEmail(email); setOpenMessages([]); setOpenCustomer(null); setOpenOrders([]); setThreadQuotes([])
    const [r1, r3] = await Promise.all([
      fetch(`/api/admin/threads/${encodeURIComponent(email)}`),
      fetch(`/api/admin/orders?email=${encodeURIComponent(email)}&limit=5`).catch(() => null),
    ])
    if (r1.ok) {
      const j = await r1.json()
      setOpenMessages(j.messages || [])
      setOpenCustomer(j.customer || null)
      const lastIn = [...(j.messages || [])].reverse().find(m => m.direction === 'inbound')
      const s = lastIn?.subject || j.messages?.[0]?.subject || ''
      setReplySubject(s.startsWith('Re:') ? s : (s ? `Re: ${s}` : ''))
    }
    if (r3?.ok) { const j = await r3.json(); setOpenOrders(j.orders || []) }
    loadThreadQuotes(email)
  }
  const openSingle = async (id) => {
    setOpenEmail(null); setOpenMessages([]); setOpenCustomer(null); setOpenOrders([])
    setOpenMessageId(id); setOpenMessage(null)
    const r = await fetch(`/api/admin/messages/${id}`)
    if (r.ok) { const j = await r.json(); setOpenMessage(j.message); setOpenCustomer(j.customer || null); setOpenOrders(j.orders || []) }
  }

  const startForward = () => {
    const src = openMessage || (openMessages && openMessages[0])
    if (!src) return
    const originalSubject = src.subject || '(no subject)'
    setReplySubject(originalSubject.startsWith('Fwd:') ? originalSubject : `Fwd: ${originalSubject}`)
    setReplyBody('')
    setForwardTo('')
    setForwardMode(true)
    setTimeout(() => document.getElementById('forward-to-input')?.focus(), 60)
  }
  const sendForward = async () => {
    const src = openMessage || (openMessages && openMessages.find(m => m.direction === 'inbound')) || (openMessages && openMessages[0])
    if (!src || !forwardTo.trim()) { showBanner(false, 'Enter a valid recipient'); return }
    setReplying(true)
    try {
      const r = await fetch(`/api/admin/messages/${src.id}/forward`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: forwardTo.trim(), note: replyBody, subject: replySubject }),
      })
      const j = await r.json()
      if (j.forwarded) {
        showBanner(true, `Forwarded to ${forwardTo}`)
        setForwardMode(false); setForwardTo(''); setReplyBody('')
        await loadThreads()
        if (tab === 'sent') await loadFolder('sent')
      } else {
        showBanner(false, j.error || j.reason || 'Forward failed')
      }
    } catch (e) { showBanner(false, 'Forward error: ' + e.message) }
    finally { setReplying(false) }
  }

  const deleteMessage = async () => {
    const src = openMessage || (openMessages && openMessages[0])
    if (!src) return
    if (!confirm(`Move this message to Trash?\n\n"${src.subject || '(no subject)'}"`)) return
    try {
      const r = await fetch(`/api/admin/messages/${src.id}`, { method: 'DELETE' })
      const j = await r.json()
      if (j.ok) {
        showBanner(true, j.imapMoved ? 'Moved to Trash (synced with Hostinger)' : 'Moved to local Trash (IMAP move failed — will retry next sync)')
        setOpenEmail(null); setOpenMessages([]); setOpenMessageId(null); setOpenMessage(null)
        await loadThreads()
        if (tab === 'sent' || tab === 'trash') await loadFolder(tab)
      } else { showBanner(false, j.error || 'Delete failed') }
    } catch (e) { showBanner(false, 'Delete error: ' + e.message) }
  }

  const restoreMessage = async (id) => {
    try {
      const r = await fetch(`/api/admin/messages/${id}/restore`, { method: 'POST' })
      const j = await r.json()
      if (j.ok) { showBanner(true, 'Restored'); await loadFolder('trash'); await loadThreads() }
      else showBanner(false, j.error || 'Restore failed')
    } catch (e) { showBanner(false, 'Restore error: ' + e.message) }
  }

  const sendReply = async () => {
    if (!openEmail || !replyBody.trim()) return
    setReplying(true)
    try {
      const r = await fetch(`/api/admin/threads/${encodeURIComponent(openEmail)}`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ subject: replySubject, body: replyBody }) })
      const j = await r.json()
      if (r.ok) { setReplyBody(''); showBanner(true, 'Reply sent'); await openThread(openEmail); await loadThreads() }
      else { showBanner(false, 'Send failed: ' + (j.error || 'unknown')) }
    } finally { setReplying(false) }
  }

  const sendCompose = async () => {
    if (!composeTo || !composeSubject || !composeBody) { showBanner(false, 'Fill in all fields'); return }
    setComposeSending(true)
    try {
      const r = await fetch('/api/admin/email/send', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ to: composeTo, subject: composeSubject, body: composeBody }) })
      const j = await r.json()
      if (j.ok) { showBanner(true, 'Email sent'); setComposeTo(''); setComposeSubject(''); setComposeBody(''); await loadThreads() }
      else if (j.skipped) { showBanner(false, `Skipped: ${j.reason}`) }
      else { showBanner(false, j.error || 'Send failed') }
    } finally { setComposeSending(false) }
  }

  const saveDraft = async () => {
    if (!composeTo && !composeSubject && !composeBody) return
    const r = await fetch('/api/admin/email/drafts', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ to: composeTo, subject: composeSubject, body: composeBody }) })
    if (r.ok) { showBanner(true, 'Draft saved'); await loadDrafts() }
  }

  const inboxUnread = threads.reduce((n, t) => n + (t.unread || 0), 0)

  const filteredThreads = useMemo(() => threads.filter(t => {
    if (!q) return true
    const qq = q.toLowerCase()
    return [t.email, t.name, t.lastSubject, t.lastBody].some(v => String(v || '').toLowerCase().includes(qq))
  }), [threads, q])

  const filteredFolder = useMemo(() => folderMessages.filter(m => {
    if (!q) return true
    const qq = q.toLowerCase()
    return [m.threadEmail, m.contactName, m.subject, m.preview].some(v => String(v || '').toLowerCase().includes(qq))
  }), [folderMessages, q])

  const listMode = tab === 'inbox' ? 'threads' : (tab === 'sent' || tab === 'trash' ? 'folder' : 'none')

  return (
    <div className="space-y-4">
      {/* Page header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Communications</div>
          <h1 className="text-3xl font-semibold">
            {tab === 'inbox' ? 'Inbox' : tab === 'sent' ? 'Sent' : tab === 'compose' ? 'Compose' : tab === 'drafts' ? 'Drafts' : tab === 'trash' ? 'Trash' : 'Communications'}
          </h1>
          <div className="text-sm text-white/60 mt-1">Single source of truth: Hostinger IMAP mailbox mirrored 1:1.</div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => { setTab('compose'); setOpenEmail(null) }} className="nz-ghost-btn px-4 py-2 rounded-lg text-xs inline-flex items-center gap-2"><Edit3 className="w-3.5 h-3.5"/>New email</button>
        </div>
      </div>

      {/* Banner */}
      {banner && (
        <div className={`px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2 ${banner.ok ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300' : 'bg-amber-500/10 border border-amber-500/30 text-amber-300'}`}>
          {banner.ok ? <Check className="w-4 h-4"/> : <AlertCircle className="w-4 h-4"/>}
          {banner.text}
        </div>
      )}

      {/* Top tab strip */}
      <div className="flex items-center gap-1 border-b border-white/10 overflow-x-auto pb-0">
        {TABS.map(t => {
          const isLocal = !t.href
          const active = isLocal && tab === t.key
          if (isLocal) {
            return (
              <button key={t.key} onClick={() => { setTab(t.key); setOpenEmail(null); setOpenMessageId(null); setOpenMessage(null); setForwardMode(false) }} className={`px-4 py-3 text-sm inline-flex items-center gap-2 border-b-2 whitespace-nowrap ${active ? 'border-[#A52443] text-white' : 'border-transparent text-white/60 hover:text-white'}`}>
                <t.icon className="w-4 h-4"/>{t.label}
              </button>
            )
          }
          return (
            <Link key={t.key} href={t.href} className="px-4 py-3 text-sm inline-flex items-center gap-2 border-b-2 border-transparent text-white/60 hover:text-white whitespace-nowrap">
              <t.icon className="w-4 h-4"/>{t.label}
            </Link>
          )
        })}
      </div>

      {/* Main grid */}
      {listMode !== 'none' && (
        <div className="grid grid-cols-12 gap-4 h-[calc(100vh-260px)] min-h-[560px]">
          {/* Left: mailboxes */}
          <aside className="col-span-2 nz-card p-3 flex flex-col gap-2 min-w-0">
            <button onClick={() => { setTab('compose'); setOpenEmail(null); setOpenMessageId(null) }} className="nz-orange-btn w-full py-2.5 rounded-lg text-sm inline-flex items-center justify-center gap-2"><Edit3 className="w-4 h-4"/>Compose</button>
            <div className="text-[10px] uppercase tracking-widest text-white/40 mt-3 px-2">Mailboxes</div>
            <MailboxBtn active={tab==='inbox'} onClick={() => setTab('inbox')} icon={Inbox} label="Inbox" count={inboxUnread || null}/>
            <MailboxBtn active={tab==='sent'} onClick={() => setTab('sent')} icon={Send} label="Sent"/>
            <MailboxBtn active={tab==='drafts'} onClick={() => setTab('drafts')} icon={FileText} label="Drafts" count={drafts.length || null}/>
            <MailboxBtn active={tab==='trash'} onClick={() => setTab('trash')} icon={Trash2} label="Trash"/>
            <div className="mt-auto rounded-lg border border-white/10 bg-white/[0.03] p-3">
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1 inline-flex items-center gap-1.5"><HardDrive className="w-3 h-3"/>Hostinger IMAP</div>
              <div className={`text-xs font-semibold inline-flex items-center gap-1.5 ${health?.imapConfigured ? 'text-emerald-300' : 'text-amber-300'}`}>{health?.imapConfigured ? <><CheckCircle2 className="w-3 h-3"/>Connected</> : <><AlertCircle className="w-3 h-3"/>Not connected</>}</div>
              <div className="text-[10px] text-white/50 mt-1">Mode: <span className={`font-mono ${health?.deliveryMode==='live'?'text-emerald-300':'text-amber-300'}`}>{(health?.deliveryMode || '?').toUpperCase()}</span></div>
              {syncResult?.sent?.imported > 0 && <div className="text-[10px] text-emerald-300 mt-1">Sent +{syncResult.sent.imported}</div>}
            </div>
          </aside>

          {/* Middle: list */}
          <div className="col-span-4 nz-card overflow-hidden flex flex-col min-w-0">
            <div className="px-3 py-2 border-b border-white/10 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-white/40 absolute left-2.5 top-2.5"/>
                <input value={q} onChange={e=>setQ(e.target.value)} placeholder={`Search ${tab}…`} className="w-full pl-8 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#A52443]"/>
              </div>
              <button onClick={sync} disabled={syncing} className="p-2 rounded-lg hover:bg-white/5 disabled:opacity-50" title="Sync Hostinger mailbox">{syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <RefreshCw className="w-3.5 h-3.5"/>}</button>
            </div>
            <div className="px-3 py-1.5 border-b border-white/5 text-[10px] text-white/50 flex items-center justify-between">
              <span>{listMode === 'threads' ? `${filteredThreads.length} conversations` : `${filteredFolder.length} messages`}</span>
              {loading && <Loader2 className="w-3 h-3 animate-spin"/>}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-white/5">
              {listMode === 'threads' ? (
                filteredThreads.length === 0 && !loading ? (
                  <div className="p-8 text-center text-white/40 text-sm">No conversations.</div>
                ) : filteredThreads.map(t => (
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
                ))
              ) : (
                filteredFolder.length === 0 && !loading ? (
                  <div className="p-8 text-center text-white/40 text-sm">
                    {tab === 'sent' ? 'No sent messages yet.' : tab === 'trash' ? 'Trash is empty.' : 'No messages.'}
                  </div>
                ) : filteredFolder.map(m => (
                  <button key={m.id} onClick={() => openSingle(m.id)} className={`w-full text-left px-3 py-3 hover:bg-white/[0.04] transition ${openMessageId === m.id ? 'bg-white/[0.05]' : ''}`}>
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-full bg-[#7A1028]/30 border border-[#A52443]/40 flex items-center justify-center text-[10px] font-semibold shrink-0">
                        {m.direction === 'outbound' ? 'AS' : (m.contactName || m.threadEmail).slice(0,2).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-medium text-sm truncate">
                            {m.direction === 'outbound' ? <>To: {m.threadEmail}</> : <>From: {m.contactName || m.threadEmail}</>}
                          </div>
                          <div className="text-[10px] text-white/50 whitespace-nowrap">{new Date(m.sentAt).toLocaleDateString(undefined, { month:'short', day:'numeric' })}</div>
                        </div>
                        <div className="text-xs text-white/80 truncate mt-0.5 font-medium">{m.subject || '(no subject)'}</div>
                        <div className="text-xs text-white/50 truncate mt-0.5">{m.preview}</div>
                        <div className="flex items-center gap-1.5 mt-1">
                          {m.deliveryStatus === 'sent' && <span className="text-[9px] text-emerald-300 inline-flex items-center gap-1"><CheckCircle2 className="w-2.5 h-2.5"/>Delivered</span>}
                          {m.deliveryStatus === 'failed' && <span className="text-[9px] text-red-300 inline-flex items-center gap-1"><AlertCircle className="w-2.5 h-2.5"/>Failed</span>}
                          {m.hasAttachments && <span className="text-[9px] text-white/40 inline-flex items-center gap-1"><Paperclip className="w-2.5 h-2.5"/>Attachment</span>}
                        </div>
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
            <div className="px-3 py-1.5 border-t border-white/5 text-[10px] text-white/40 flex items-center justify-between">
              <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"/>Connected · Hostinger IMAP</span>
              <span>{tab === 'sent' ? 'Sent folder' : tab === 'trash' ? 'Trash folder' : tab === 'inbox' ? 'INBOX' : ''}</span>
            </div>
          </div>

          {/* Right: viewer */}
          <div className="col-span-6 nz-card overflow-hidden flex flex-col min-w-0">
            {!openEmail && !openMessage ? (
              <div className="flex-1 flex items-center justify-center text-white/40 text-sm p-8">
                {tab === 'trash' ? 'Select a trashed message to view or restore.' : 'Select an email to read.'}
              </div>
            ) : openMessage ? (
              // Single message view (sent / trash)
              <>
                <div className="px-4 py-2 border-b border-white/10 flex items-center gap-1 flex-wrap">
                  <button onClick={() => { setOpenMessageId(null); setOpenMessage(null) }} className="px-2 py-1 rounded hover:bg-white/5 text-xs inline-flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5"/>Back</button>
                  <div className="h-4 w-px bg-white/10 mx-1"/>
                  {openMessage.direction === 'inbound' && <ActionBtn icon={Reply} label="Reply" onClick={() => { openThread(openMessage.threadEmail); setForwardMode(false) }}/>}
                  <ActionBtn icon={Forward} label="Forward" onClick={startForward}/>
                  {tab === 'trash' ? (
                    <ActionBtn icon={RotateCcw} label="Restore" onClick={() => restoreMessage(openMessage.id)}/>
                  ) : (
                    <ActionBtn icon={Trash2} label="Delete" onClick={deleteMessage}/>
                  )}
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  <div>
                    <h2 className="text-xl font-semibold">{openMessage.subject || '(no subject)'}</h2>
                    <div className="text-xs text-white/50 mt-2 space-y-0.5">
                      <div><b>{openMessage.direction === 'outbound' ? 'To:' : 'From:'}</b> {openMessage.threadEmail}</div>
                      <div><b>Sent:</b> {new Date(openMessage.sentAt).toLocaleString()}</div>
                      {openMessage.deliveryStatus && <div><b>Status:</b> <span className={openMessage.deliveryStatus==='sent'?'text-emerald-300':'text-red-300'}>{openMessage.deliveryStatus}</span></div>}
                      {openMessage.outMessageId && <div className="font-mono text-[10px]"><b>Message-ID:</b> {openMessage.outMessageId}</div>}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-sm text-white/90 whitespace-pre-wrap leading-relaxed">
                    {openMessage.body || '(empty)'}
                  </div>
                  {openMessage.attachments?.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {openMessage.attachments.map((a, i) => (
                        <span key={i} className="text-[11px] px-2 py-1 rounded bg-white/10 inline-flex items-center gap-1"><Paperclip className="w-3 h-3"/>{a.filename}</span>
                      ))}
                    </div>
                  )}
                </div>
                {forwardMode && (
                  <ForwardComposer forwardTo={forwardTo} setForwardTo={setForwardTo} replySubject={replySubject} setReplySubject={setReplySubject} replyBody={replyBody} setReplyBody={setReplyBody} onSend={sendForward} onCancel={() => setForwardMode(false)} sending={replying}/>
                )}
              </>
            ) : (
              // Thread (inbox) view
              <>
                <div className="px-4 py-2 border-b border-white/10 flex items-center gap-1 flex-wrap">
                  <button onClick={() => { setOpenEmail(null); setForwardMode(false) }} className="px-2 py-1 rounded hover:bg-white/5 text-xs inline-flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5"/>Back</button>
                  <div className="h-4 w-px bg-white/10 mx-1"/>
                  <ActionBtn icon={Reply} label="Reply" onClick={() => { setForwardMode(false); document.getElementById('reply-textarea')?.focus() }}/>
                  <ActionBtn icon={Forward} label="Forward" onClick={startForward}/>
                  <ActionBtn icon={Trash2} label="Delete" onClick={deleteMessage}/>
                  <div className="h-4 w-px bg-white/10 mx-1"/>
                  <button onClick={() => setQuoteModal({ mode: 'create' })} className="px-3 py-1 rounded text-xs inline-flex items-center gap-1 bg-[#7A1028] hover:bg-[#A52443] text-white font-semibold" title="Create a new customer quote linked to this thread"><FileText className="w-3.5 h-3.5"/>Create Quote</button>
                </div>
                <div className="flex-1 flex overflow-hidden">
                  <div className="flex-1 overflow-y-auto p-4 space-y-4">
                    <h2 className="text-xl font-semibold">{openMessages[0]?.subject || '(no subject)'}</h2>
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
                            {m.deliveryStatus === 'sent' ? <><CheckCircle2 className="w-3 h-3 text-emerald-400"/>Delivered</> : <><AlertCircle className="w-3 h-3 text-red-400"/>Failed{m.deliveryError ? `: ${m.deliveryError}` : ''}</>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <aside className="w-64 border-l border-white/10 p-4 space-y-4 overflow-y-auto shrink-0 hidden lg:block">
                    <div>
                      <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Contact</div>
                      <div className="font-medium text-sm">{openCustomer?.name || openMessages[0]?.imap?.fromName || openEmail}</div>
                      <div className="text-xs text-white/60 mt-1 flex items-center gap-1.5"><Mail className="w-3 h-3"/>{openEmail}</div>
                      {openCustomer?.phone && <div className="text-xs text-white/60 mt-1 flex items-center gap-1.5"><Phone className="w-3 h-3"/>{openCustomer.phone}</div>}
                    </div>
                    {openOrders.length > 0 && (
                      <div>
                        <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Recent orders</div>
                        <div className="space-y-1.5">
                          {openOrders.slice(0,5).map(o => (
                            <Link key={o.id || o.code} href={`/admin/orders?open=${o.id}`} className="block rounded-lg border border-white/10 bg-white/[0.02] p-2 hover:bg-white/[0.05]">
                              <div className="flex items-center justify-between">
                                <div className="text-xs font-medium">{o.code}</div>
                                <span className={`text-[9px] px-1.5 py-0.5 rounded ${o.status === 'delivered' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-white/60'}`}>{o.status}</span>
                              </div>
                              <div className="text-[10px] text-white/50 mt-0.5">${(o.totals?.total || 0).toFixed(2)}</div>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                    {/* ── Quote history for this thread ─────────────────────── */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <div className="text-[10px] uppercase tracking-widest text-white/50">Quote history</div>
                        <button onClick={() => setQuoteModal({ mode: 'create' })} className="text-[10px] text-[#A52443] hover:text-white inline-flex items-center gap-0.5"><FileText className="w-3 h-3"/>New</button>
                      </div>
                      {threadQuotes.length === 0 ? (
                        <div className="text-[11px] text-white/40">No quotes yet.  Click <b>Create Quote</b> to build one prefilled with this customer&apos;s info.</div>
                      ) : (
                        <div className="space-y-1.5">
                          {threadQuotes.slice(0, 8).map(q => {
                            const statusColor = {
                              draft:    'bg-white/10 text-white/70',
                              sent:     'bg-sky-500/20 text-sky-300',
                              viewed:   'bg-indigo-500/20 text-indigo-300',
                              accepted: 'bg-emerald-500/20 text-emerald-300',
                              paid:     'bg-emerald-500/25 text-emerald-200',
                              declined: 'bg-red-500/20 text-red-300',
                              expired:  'bg-orange-500/20 text-orange-300',
                            }[q.status] || 'bg-white/10 text-white/70'
                            const busy = quoteBusy === q.id
                            const publicUrl = `/quotes/${q.id}`
                            return (
                              <div key={q.id} className="rounded-lg border border-white/10 bg-white/[0.02] p-2">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-semibold truncate">{q.code}</div>
                                    <div className="text-[9.5px] text-white/50 truncate">${(q.totals?.total || 0).toFixed(2)} · {new Date(q.createdAt).toLocaleDateString()}{q.expiresAt ? ` · exp ${new Date(q.expiresAt).toLocaleDateString()}` : ''}</div>
                                  </div>
                                  <span className={`text-[9px] px-1.5 py-0.5 rounded ${statusColor} flex-shrink-0`}>{q.status}</span>
                                </div>
                                <div className="flex items-center gap-0.5 mt-1.5 text-[9.5px] flex-wrap">
                                  <button onClick={() => setQuoteModal({ mode: 'edit', quoteId: q.id })} className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-white/80">Edit</button>
                                  <button disabled={busy} onClick={async () => {
                                    setQuoteBusy(q.id)
                                    const r = await fetch(`/api/admin/quotes/${q.id}/resend`, { method: 'POST' })
                                    const j = await r.json().catch(() => ({}))
                                    setQuoteBusy(null)
                                    if (j.ok) { await loadThreadQuotes(openEmail) } else { alert('Resend failed: ' + (j.error || 'unknown')) }
                                  }} className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-white/80 disabled:opacity-50">{busy ? '…' : 'Resend'}</button>
                                  <button disabled={busy} onClick={async () => {
                                    if (!confirm('Duplicate this quote into a new draft?')) return
                                    setQuoteBusy(q.id)
                                    const r = await fetch(`/api/admin/quotes/${q.id}/duplicate`, { method: 'POST' })
                                    const j = await r.json().catch(() => ({}))
                                    setQuoteBusy(null)
                                    if (j.ok) { await loadThreadQuotes(openEmail); setQuoteModal({ mode: 'edit', quoteId: j.quoteId }) } else { alert('Duplicate failed: ' + (j.error || 'unknown')) }
                                  }} className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-white/80 disabled:opacity-50">Dup</button>
                                  <a href={publicUrl} target="_blank" rel="noreferrer" className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-white/80">Open</a>
                                  {q.convertedOrderId && <Link href={`/admin/orders?open=${q.convertedOrderId}`} className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20">Order</Link>}
                                  {q.paymentStatus === 'paid' && <span className="ml-auto text-emerald-300">✓ paid</span>}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  </aside>
                </div>
                {/* Reply / Forward composer */}
                {forwardMode ? (
                  <ForwardComposer forwardTo={forwardTo} setForwardTo={setForwardTo} replySubject={replySubject} setReplySubject={setReplySubject} replyBody={replyBody} setReplyBody={setReplyBody} onSend={sendForward} onCancel={() => setForwardMode(false)} sending={replying}/>
                ) : (
                  <div className="border-t border-white/10 p-3 space-y-2">
                    <input value={replySubject} onChange={e=>setReplySubject(e.target.value)} placeholder="Subject" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm"/>
                    <textarea id="reply-textarea" value={replyBody} onChange={e=>setReplyBody(e.target.value)} rows={4} placeholder="Type your reply…" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm"/>
                    <div className="flex items-center justify-between">
                      <div className="text-[10px] text-white/50">From <b>ashley@nomadzgear.com</b> via Hostinger SMTP</div>
                      <button onClick={sendReply} disabled={replying || !replyBody.trim()} className="nz-orange-btn px-5 py-1.5 rounded-lg text-xs inline-flex items-center gap-2 disabled:opacity-50">
                        {replying ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Sending…</> : <><Send className="w-3.5 h-3.5"/>Send Reply</>}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Compose */}
      {tab === 'compose' && (
        <div className="nz-card p-6 max-w-3xl">
          <h2 className="text-lg font-semibold mb-4">New message</h2>
          <div className="space-y-3">
            <div>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">To</div>
              <input value={composeTo} onChange={e=>setComposeTo(e.target.value)} placeholder="customer@gmail.com · yahoo.com · outlook.com · icloud.com · your-company.com" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm"/>
              <div className="text-[10px] text-white/40 mt-1">Provider-independent · placeholder domains (example.com, test.com, localhost) blocked automatically.</div>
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
            </div>
          </div>
        </div>
      )}

      {/* Drafts */}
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
      {quoteModal && (
        <CreateQuoteModal
          onClose={() => setQuoteModal(null)}
          onCreated={async () => { setQuoteModal(null); if (openEmail) await loadThreadQuotes(openEmail) }}
          initialCustomer={openCustomer ? { name: openCustomer.name || openCustomer.email, email: openCustomer.email, phone: openCustomer.phone || '' } : (openEmail ? { name: '', email: openEmail, phone: '' } : null)}
          threadEmail={openEmail || null}
          quoteId={quoteModal.mode === 'edit' ? quoteModal.quoteId : null}
        />
      )}
    </div>
  )
}


function ForwardComposer({ forwardTo, setForwardTo, replySubject, setReplySubject, replyBody, setReplyBody, onSend, onCancel, sending }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <label className="text-[10px] uppercase tracking-widest text-white/50 w-16">To</label>
        <input value={forwardTo} onChange={e=>setForwardTo(e.target.value)} type="email" placeholder="recipient@example.com" className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-[#A52443]"/>
      </div>
      <div className="flex items-center gap-2">
        <label className="text-[10px] uppercase tracking-widest text-white/50 w-16">Subject</label>
        <input value={replySubject} onChange={e=>setReplySubject(e.target.value)} className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-[#A52443]"/>
      </div>
      <textarea value={replyBody} onChange={e=>setReplyBody(e.target.value)} rows={4} placeholder="Optional note above the forwarded message…" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm"/>
      <div className="flex items-center justify-between">
        <div className="text-[10px] text-white/50">Original message is included below · from ashley@nomadzgear.com</div>
        <div className="flex items-center gap-2">
          <button onClick={onCancel} className="nz-ghost-btn px-3 py-1.5 rounded-lg text-xs">Cancel</button>
          <button onClick={onSend} disabled={sending || !forwardTo.trim()} className="nz-orange-btn px-5 py-1.5 rounded-lg text-xs inline-flex items-center gap-2 disabled:opacity-50">
            {sending ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Sending…</> : <><Send className="w-3.5 h-3.5"/>Send Forward</>}
          </button>
        </div>
      </div>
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
