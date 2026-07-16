'use client'
import { useEffect, useState } from 'react'
import { Send, User, Sparkles, Loader2, MessageSquare } from 'lucide-react'

export default function ChatClient({ initial }) {
  const [convos, setConvos] = useState(initial)
  const [activeId, setActiveId] = useState(initial[0]?.sessionId || null)
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)

  const refresh = async () => {
    const r = await fetch('/api/admin/conversations'); const j = await r.json()
    if (j.conversations) setConvos(j.conversations)
  }

  useEffect(() => {
    const t = setInterval(refresh, 8000)
    return () => clearInterval(t)
  }, [])

  const active = convos.find(c => c.sessionId === activeId)

  const send = async () => {
    if (!reply.trim() || !activeId) return
    setSending(true)
    try {
      await fetch(`/api/admin/conversations/${activeId}/reply`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ content: reply }) })
      setReply('')
      await refresh()
    } finally { setSending(false) }
  }

  return (
    <div>
      <div className="mb-8">
        <div className="text-xs uppercase tracking-[0.2em] text-[#ff8b3d]">Messages</div>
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
                    <div className="text-sm font-medium truncate">Guest · {c.sessionId.slice(0,8)}</div>
                    {c.unreadForAdmin > 0 && <span className="text-[10px] bg-[#ff6b1a] text-black rounded-full px-1.5 py-0.5">{c.unreadForAdmin}</span>}
                  </div>
                  <div className="text-xs text-white/50 truncate mt-0.5">{lastMsg?.content?.slice(0,60) || 'No messages'}</div>
                  <div className="text-[10px] text-white/30 mt-0.5">{c.lastAt ? new Date(c.lastAt).toLocaleString() : ''} · <span className={c.status==='human'?'text-emerald-400':'text-[#ff8b3d]'}>{c.status||'ai'}</span></div>
                </button>
              )
            })}
          </div>
        </div>

        <div className="md:col-span-2 nz-card flex flex-col overflow-hidden">
          {active ? (
            <>
              <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium">Session {active.sessionId.slice(0,12)}…</div>
                  <div className="text-xs text-white/50">Started {new Date(active.createdAt).toLocaleString()}</div>
                </div>
                <div className="text-[10px] uppercase tracking-widest"><span className={active.status==='human'?'text-emerald-400':'text-[#ff8b3d]'}>{active.status||'ai'}</span></div>
              </div>
              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {active.messages?.map((m, i) => (
                  <div key={i} className={`flex ${m.role==='user'?'justify-start':'justify-end'}`}>
                    <div className={`max-w-[70%] rounded-2xl px-3.5 py-2.5 text-sm ${m.role==='user' ? 'bg-white/8 border border-white/10' : m.fromHuman ? 'bg-emerald-500/15 border border-emerald-500/30' : 'bg-[#ff6b1a]/15 border border-[#ff8b3d]/30'}`}>
                      <div className="flex items-center gap-1 text-[10px] uppercase tracking-widest text-white/40 mb-1">
                        {m.role==='user' ? <><User className="w-3 h-3"/> Customer</> : m.fromHuman ? <><MessageSquare className="w-3 h-3"/> You</> : <><Sparkles className="w-3 h-3"/> AI</>}
                      </div>
                      {m.image && <img src={m.image} alt="" className="rounded-lg mb-1 max-h-40"/>}
                      <div className="whitespace-pre-wrap">{m.content}</div>
                      <div className="text-[10px] text-white/30 mt-1">{new Date(m.ts).toLocaleTimeString()}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="p-3 border-t border-white/5 flex items-center gap-2">
                <input value={reply} onChange={e=>setReply(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault(); send()}}} placeholder="Reply as human (this pauses AI for future replies until customer messages again)…" className="flex-1 bg-white/5 border border-white/10 rounded-full px-4 py-2.5 text-sm outline-none focus:border-[#ff8b3d]"/>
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
