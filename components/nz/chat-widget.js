'use client'
import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { MessageCircle, X, Send, Loader2, Sparkles, Image as ImageIcon, User, Mail, Check } from 'lucide-react'
import { v4 as uuidv4 } from 'uuid'
import { useCustomer } from '@/lib/customer'

function ensureSessionId() {
  if (typeof window === 'undefined') return null
  let s = localStorage.getItem('nz_chat_session')
  if (!s) { s = uuidv4(); localStorage.setItem('nz_chat_session', s) }
  return s
}

export default function ChatWidget() {
  const { customer } = useCustomer()
  const [open, setOpen] = useState(false)
  const [sessionId, setSessionId] = useState(null)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [pendingImage, setPendingImage] = useState(null) // { dataUrl, name }
  const [contact, setContact] = useState({ email: '', name: '' })
  const [contactSaved, setContactSaved] = useState(false)
  const fileRef = useRef(null)
  const listRef = useRef(null)

  useEffect(() => { setSessionId(ensureSessionId()) }, [])

  // Load stored contact locally
  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const raw = localStorage.getItem('nz_chat_contact')
      if (raw) { const c = JSON.parse(raw); setContact({ email: c.email || '', name: c.name || '' }); if (c.email) setContactSaved(true) }
    } catch { /* ignore parse errors */ }
  }, [])

  // If customer is logged in, use their info
  useEffect(() => {
    if (customer?.email) {
      setContact({ email: customer.email, name: customer.name || '' })
      setContactSaved(true)
    }
  }, [customer])

  // Load history when opening
  useEffect(() => {
    if (!open || !sessionId) return
    fetch(`/api/chat/${sessionId}`).then(r => r.ok ? r.json() : null).then(j => {
      if (j?.messages && j.messages.length) setMessages(j.messages)
      else if (messages.length === 0) setMessages([{ role: 'assistant', content: "Hey! \ud83d\udc4b I'm the Nomadz Gear assistant. Ask me about turnaround, pricing, DTF printing — or just say hi.", ts: Date.now() }])
    })
  }, [open, sessionId]) // eslint-disable-line

  useEffect(() => { listRef.current?.scrollTo({ top: 999999, behavior: 'smooth' }) }, [messages, open])

  const saveContact = () => {
    if (!contact.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) return
    localStorage.setItem('nz_chat_contact', JSON.stringify(contact))
    setContactSaved(true)
  }

  const send = async () => {
    if (!input.trim() && !pendingImage) return
    const userMsg = { role: 'user', content: input.trim(), image: pendingImage?.dataUrl || null, ts: Date.now() }
    setMessages(m => [...m, userMsg])
    const capturedInput = input
    const capturedImage = pendingImage
    setInput(''); setPendingImage(null); setSending(true)
    try {
      const r = await fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          message: capturedInput,
          image: capturedImage?.dataUrl || null,
          customerEmail: contact.email || undefined,
          customerName: contact.name || undefined,
        }),
      })
      const j = await r.json()
      if (r.ok && j.reply) setMessages(m => [...m, { role: 'assistant', content: j.reply, ts: Date.now() }])
      else setMessages(m => [...m, { role: 'assistant', content: j.error || "I couldn't respond just now — our team will follow up shortly.", ts: Date.now(), error: true }])
    } catch { setMessages(m => [...m, { role: 'assistant', content: 'Network hiccup — please try again.', ts: Date.now(), error: true }]) }
    setSending(false)
  }

  const onFile = (file) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setPendingImage({ dataUrl: reader.result, name: file.name })
    reader.readAsDataURL(file)
  }

  return (
    <>
      {!open && (
        <button onClick={() => setOpen(true)} aria-label="Open chat" className="fixed bottom-5 right-5 z-40 nz-orange-btn rounded-full w-14 h-14 flex items-center justify-center shadow-2xl">
          <MessageCircle className="w-6 h-6"/>
        </button>
      )}
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: 20, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.95 }} transition={{ duration: 0.25 }} className="fixed bottom-5 right-5 z-40 w-[95vw] sm:w-[380px] h-[600px] max-h-[80vh] nz-card overflow-hidden flex flex-col" style={{background:'linear-gradient(180deg, rgba(20,22,28,0.95), rgba(14,15,20,0.98))'}}>
            <div className="px-4 py-3 border-b border-white/5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <img src="/brand/nomadz-logo.png" alt="" className="h-7 w-7"/>
                <div>
                  <div className="text-sm font-semibold leading-tight">Nomadz Support</div>
                  <div className="text-[10px] text-[#ff8b3d] uppercase tracking-widest inline-flex items-center gap-1"><Sparkles className="w-2.5 h-2.5"/> AI-powered · Human backup</div>
                </div>
              </div>
              <button onClick={() => setOpen(false)} className="text-white/60 hover:text-white"><X className="w-4 h-4"/></button>
            </div>
            {!contactSaved && (
              <div className="px-4 pt-3 pb-1">
                <div className="rounded-xl p-3 border border-[#ff8b3d]/30 bg-[#ff6b1a]/10">
                  <div className="text-xs text-white/80 mb-2">Drop your email so our team can follow up if the AI can’t answer.</div>
                  <div className="flex gap-1.5">
                    <input type="email" value={contact.email} onChange={e=>setContact({...contact, email:e.target.value})} placeholder="you@example.com" className="flex-1 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-[#ff8b3d]"/>
                    <button onClick={saveContact} disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)} className="nz-orange-btn text-xs rounded-lg px-3 py-1.5 disabled:opacity-40">Save</button>
                  </div>
                </div>
              </div>
            )}
            {contactSaved && contact.email && (
              <div className="px-4 pt-2">
                <div className="inline-flex items-center gap-1.5 text-[10px] text-teal-300 bg-teal-500/10 border border-teal-500/30 rounded-full px-2 py-0.5">
                  <Check className="w-2.5 h-2.5"/> {contact.email}
                </div>
              </div>
            )}
            <div ref={listRef} className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.map((m, i) => (
                <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm ${m.role === 'user' ? 'bg-[#ff6b1a] text-black rounded-br-sm' : 'bg-white/8 text-white border border-white/10 rounded-bl-sm'} ${m.error ? 'border-red-400/50' : ''}`}>
                    {m.image && <img src={m.image} alt="" className="rounded-lg mb-1.5 max-h-40"/>}
                    <div className="whitespace-pre-wrap">{m.content}</div>
                  </div>
                </div>
              ))}
              {sending && (
                <div className="flex justify-start"><div className="bg-white/8 border border-white/10 rounded-2xl rounded-bl-sm px-3.5 py-2.5"><Loader2 className="w-4 h-4 animate-spin text-[#ff8b3d]"/></div></div>
              )}
            </div>
            {pendingImage && (
              <div className="px-4 pt-2 flex items-center gap-2">
                <img src={pendingImage.dataUrl} className="w-10 h-10 rounded object-cover"/>
                <div className="text-xs text-white/60 truncate flex-1">{pendingImage.name}</div>
                <button onClick={()=>setPendingImage(null)} className="text-white/50 hover:text-red-400"><X className="w-3.5 h-3.5"/></button>
              </div>
            )}
            <div className="p-3 border-t border-white/5 flex items-center gap-2">
              <button onClick={()=>fileRef.current?.click()} aria-label="attach" className="nz-ghost-btn rounded-full p-2"><ImageIcon className="w-4 h-4"/></button>
              <input type="file" ref={fileRef} accept="image/*" className="hidden" onChange={e=>{onFile(e.target.files?.[0]); e.target.value=''}}/>
              <input value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{ if (e.key==='Enter' && !e.shiftKey) { e.preventDefault(); send() } }} placeholder="Ask about pricing, turnaround…" className="flex-1 bg-white/5 border border-white/10 rounded-full px-4 py-2 text-sm outline-none focus:border-[#ff8b3d]"/>
              <button onClick={send} disabled={sending || (!input.trim() && !pendingImage)} className="nz-orange-btn rounded-full p-2"><Send className="w-4 h-4"/></button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
