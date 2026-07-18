'use client'
import { useEffect, useState } from 'react'
import { Send, User, Sparkles, Loader2, MessageSquare, Mail, AlertCircle } from 'lucide-react'

export default function ChatClient({ initial }) {
  const [convos, setConvos] = useState(initial)
  const [activeId, setActiveId] = useState(initial[0]?.sessionId || null)
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const [alsoEmail, setAlsoEmail] = useState(true)
  const [editingContact, setEditingContact] = useState(false)
  const [contactDraft, setContactDraft] = useState({ email: '', name: '' })
  const [feedback, setFeedback] = useState(null)

  const refresh = async () => {
    const r = await fetch('/api/admin/conversations'); const j = await r.json()
    if (j.conversations) setConvos(j.conversations)
  }

  useEffect(() => {
    const t = setInterval(refresh, 8000)
    return () => clearInterval(t)
  }, [])

  const active = convos.find(c => c.sessionId === activeId)

  useEffect(() => {
    if (active) setContactDraft({ email: active.customerEmail || '', name: active.customerName || '' })
    setEditingContact(false); setFeedback(null)
  }, [activeId]) // eslint-disable-line

  const send = async () => {
    if (!reply.trim() || !activeId) return
    setSending(true); setFeedback(null)
    try {
      const r = await fetch(`/api/admin/conversations/${activeId}/reply`, {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ content: reply, sendEmailToo: alsoEmail })
      })
      const j = await r.json()
      if (r.ok) {
        if (alsoEmail) {
          if (j.email?.ok) setFeedback({ type: 'ok', text: `Reply sent & email delivered to ${active?.customerEmail || 'customer'}.` })
          else if (active?.customerEmail) setFeedback({ type: 'error', text: `Reply saved, but email failed: ${j.email?.error || 'unknown error'}` })
          else setFeedback({ type: 'warn', text: 'Reply saved. No customer email on file — nothing was emailed.' })
        } else setFeedback({ type: 'ok', text: 'Reply saved (email skipped).' })
        setReply('')
        await refresh()
      } else setFeedback({ type: 'error', text: j.error || 'Send failed' })
    } catch {
      setFeedback({ type: 'error', text: 'Network error' })
    } finally { setSending(false) }
  }

  const saveContact = async () => {
    if (!activeId) return
    const r = await fetch(`/api/admin/conversations/${activeId}/contact`, {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ email: contactDraft.email.trim().toLowerCase(), name: contactDraft.name.trim() })
    })
    if (r.ok) { setEditingContact(false); await refresh() }
  }

  return (
    <div>
      <div className="mb-8">
        <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Messages</div>
        <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">{convos.length} conversation{convos.length!==1?'s':''}</h1>
      </div>

      <div className="grid md:grid-cols-3 gap-4 min-h-[600px]">
        <div className="nz-card overflow-hidden">
          <div className="px-4 py-3 border-b border-white/5 text-xs uppercase tracking-widest text-white/50">Inbox</div>
          <div className="max-h-[560px] overflow-y-auto">
            {convos.length === 0 ? (
              <div className="p-6 text-center text-white/40 text-sm">No conversations yet.</div>
            ) : convos.map(c => {
              const lastMsg = c.messages?.[c.messages.length - 1]
              return (
                <button key={c.sessionId} onClick={()=>{ setActiveId(c.sessionId); fetch(`/api/admin/conversations/${c.sessionId}/read`, {method:'POST'}) }} className={`w-full px-4 py-3 text-left border-b border-white/5 hover:bg-white/[0.03] ${activeId===c.sessionId?'bg-white/[0.05]':''}`}>
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-medium truncate">{c.customerName || (c.customerEmail ? c.customerEmail.split('@')[0] : `Guest · ${c.sessionId.slice(0,8)}`)}</div>
                    {c.unreadForAdmin > 0 && <span className="text-[10px] bg-[#7A1028] text-black rounded-full px-1.5 py-0.5">{c.unreadForAdmin}</span>}
                  </div>
                  {c.customerEmail && <div className="text-[10px] text-teal-300/80 truncate mt-0.5 inline-flex items-center gap-1"><Mail className="w-2.5 h-2.5"/>{c.customerEmail}</div>}
                  <div className="text-xs text-white/50 truncate mt-0.5">{lastMsg?.content?.slice(0,60) || 'No messages'}</div>
                  <div className="text-[10px] text-white/30 mt-0.5">{c.lastAt ? new Date(c.lastAt).toLocaleString() : ''} · <span className={c.status==='human'?'text-emerald-400':'text-[#A52443]'}>{c.status||'ai'}</span></div>
                </button>
              )
            })}
          </div>
        </div>

        <div className="md:col-span-2 nz-card flex flex-col overflow-hidden">
          {active ? (
            <>
              <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{active.customerName || `Session ${active.sessionId.slice(0,12)}…`}</div>
                  <div className="text-xs text-white/50">Started {new Date(active.createdAt).toLocaleString()}</div>
                </div>
                <div className="text-[10px] uppercase tracking-widest"><span className={active.status==='human'?'text-emerald-400':'text-[#A52443]'}>{active.status||'ai'}</span></div>
              </div>

              {/* Customer contact strip */}
              <div className="px-5 py-2.5 border-b border-white/5 bg-white/[0.02]">
                {!editingContact ? (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Mail className="w-3.5 h-3.5 text-white/40 flex-shrink-0"/>
                      {active.customerEmail ? (
                        <span className="text-white/80 truncate">{active.customerEmail}</span>
                      ) : (
                        <span className="text-yellow-300/80">No email on file — email replies disabled</span>
                      )}
                    </div>
                    <button onClick={()=>setEditingContact(true)} className="text-[#A52443] hover:underline flex-shrink-0">{active.customerEmail ? 'Edit' : 'Add email'}</button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <input type="email" value={contactDraft.email} onChange={e=>setContactDraft({...contactDraft, email:e.target.value})} placeholder="customer@email.com" className="flex-1 min-w-[180px] bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-[#A52443]"/>
                    <input value={contactDraft.name} onChange={e=>setContactDraft({...contactDraft, name:e.target.value})} placeholder="Name" className="w-32 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-[#A52443]"/>
                    <button onClick={saveContact} className="nz-orange-btn rounded-lg px-3 py-1.5 text-xs">Save</button>
                    <button onClick={()=>setEditingContact(false)} className="text-white/50 hover:text-white text-xs">Cancel</button>
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {active.messages?.map((m, i) => (
                  <div key={i} className={`flex ${m.role==='user'?'justify-start':'justify-end'}`}>
                    <div className={`max-w-[70%] rounded-2xl px-3.5 py-2.5 text-sm ${m.role==='user' ? 'bg-white/8 border border-white/10' : m.fromHuman ? 'bg-emerald-500/15 border border-emerald-500/30' : 'bg-[#7A1028]/15 border border-[#A52443]/30'}`}>
                      <div className="flex items-center gap-1 text-[10px] uppercase tracking-widest text-white/40 mb-1">
                        {m.role==='user' ? <><User className="w-3 h-3"/> Customer</> : m.fromHuman ? <><MessageSquare className="w-3 h-3"/> You</> : <><Sparkles className="w-3 h-3"/> AI</>}
                        {m.fromHuman && m.emailSent && <span className="ml-1 text-teal-300 inline-flex items-center gap-0.5"><Mail className="w-2.5 h-2.5"/>emailed</span>}
                        {m.fromHuman && m.emailError && <span className="ml-1 text-red-300 inline-flex items-center gap-0.5" title={m.emailError}><AlertCircle className="w-2.5 h-2.5"/>email failed</span>}
                      </div>
                      {m.image && <img src={m.image} alt="" className="rounded-lg mb-1 max-h-40"/>}
                      <div className="whitespace-pre-wrap">{m.content}</div>
                      <div className="text-[10px] text-white/30 mt-1">{new Date(m.ts).toLocaleTimeString()}</div>
                    </div>
                  </div>
                ))}
              </div>

              {feedback && (
                <div className={`px-5 py-2 text-xs border-t border-white/5 ${feedback.type==='ok'?'text-teal-300 bg-teal-500/5':feedback.type==='warn'?'text-yellow-300 bg-yellow-500/5':'text-red-300 bg-red-500/5'}`}>
                  {feedback.text}
                </div>
              )}

              <div className="p-3 border-t border-white/5 flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-white/60 select-none cursor-pointer" title={active.customerEmail ? 'Also send this reply as an email' : 'Add customer email above to enable'}>
                  <input type="checkbox" checked={alsoEmail && !!active.customerEmail} disabled={!active.customerEmail} onChange={e=>setAlsoEmail(e.target.checked)} className="accent-[#7A1028] w-3 h-3"/>
                  <Mail className="w-3 h-3"/>Email
                </label>
                <input value={reply} onChange={e=>setReply(e.target.value)} onKeyDown={e=>{if(e.key==='Enter' && !e.shiftKey){e.preventDefault(); send()}}} placeholder="Reply as human…" className="flex-1 bg-white/5 border border-white/10 rounded-full px-4 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
                <button onClick={send} disabled={sending || !reply.trim()} className="nz-orange-btn rounded-full p-2.5">{sending ? <Loader2 className="w-4 h-4 animate-spin"/> : <Send className="w-4 h-4"/>}</button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-white/40 text-sm">Select a conversation.</div>
          )}
        </div>
      </div>
    </div>
  )
}
