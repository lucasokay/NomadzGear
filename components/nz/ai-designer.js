'use client'
import { useEffect, useRef, useState } from 'react'
import { Sparkles, Send, Loader2, X, ArrowLeft, ImagePlus, MessageCircle } from 'lucide-react'

const SUGGESTED = [
  'Create a vintage St. Louis T-shirt design',
  'Make a cute small-business logo',
  'How do I make my logo work on a black shirt?',
  'Review my design and suggest improvements',
]

// Persistent session id + arrow-message dismissal state.
const SESSION_KEY = 'nz_ai_session'
const ARROW_DISMISSED_KEY = 'nz_ai_arrow_dismissed'

function getSessionId() {
  if (typeof window === 'undefined') return ''
  let id = localStorage.getItem(SESSION_KEY)
  if (!id) { id = crypto.randomUUID(); try { localStorage.setItem(SESSION_KEY, id) } catch {} }
  return id
}

export default function AiDesigner() {
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState([])
  const [input, setInput] = useState('')
  const [imgData, setImgData] = useState(null) // { base64, mime, preview }
  const [busy, setBusy] = useState(false)
  const [arrowDismissed, setArrowDismissed] = useState(false)
  const [mounted, setMounted] = useState(false)
  const scrollerRef = useRef(null)

  useEffect(() => {
    try { if (localStorage.getItem(ARROW_DISMISSED_KEY) === '1') setArrowDismissed(true) } catch {}
    setMounted(true)
  }, [])

  useEffect(() => { if (scrollerRef.current) scrollerRef.current.scrollTop = scrollerRef.current.scrollHeight }, [msgs, busy])

  const dismissArrow = () => { setArrowDismissed(true); try { localStorage.setItem(ARROW_DISMISSED_KEY, '1') } catch {} }
  const openAi = () => { setOpen(true); dismissArrow() }

  const send = async (overrideText) => {
    const text = (overrideText ?? input).trim()
    if (!text && !imgData) return
    const userMsg = { role: 'user', content: text, image: imgData?.preview || null }
    setMsgs(prev => [...prev, userMsg])
    setInput(''); const localImage = imgData; setImgData(null); setBusy(true)
    try {
      const r = await fetch('/api/ai-designer/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: getSessionId(),
          message: text,
          history: msgs.slice(-6).map(m => ({ role: m.role, content: m.content })),
          imageBase64: localImage?.base64 || null,
          imageMime: localImage?.mime || null,
        }),
      })
      const j = await r.json()
      if (!r.ok) {
        setMsgs(prev => [...prev, { role: 'assistant', content: j.error || 'Something went wrong. Please try again.' }])
      } else {
        setMsgs(prev => [...prev, { role: 'assistant', content: j.reply }])
      }
    } catch (e) {
      setMsgs(prev => [...prev, { role: 'assistant', content: 'Network hiccup — please try again in a moment.' }])
    } finally { setBusy(false) }
  }

  const onPickImage = async (file) => {
    if (!file) return
    if (file.size > 4 * 1024 * 1024) { alert('Image too large — please use a file under 4MB.'); return }
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result)
      const base64 = dataUrl.split(',')[1] || ''
      setImgData({ base64, mime: file.type || 'image/png', preview: dataUrl })
    }
    reader.readAsDataURL(file)
  }

  if (!mounted) return null

  return (
    <>
      {/* Floating button — sits ABOVE the chat button (chat is bottom-6). This is at bottom-40 to clear the theme toggle AND chat. */}
      <div className="fixed bottom-40 right-4 md:right-6 z-40">
        {/* Attention arrow + message — dismissable */}
        {!open && !arrowDismissed && (
          <div className="absolute bottom-1 right-16 md:right-20 flex items-center gap-2 animate-bounce-slow">
            <div className="relative bg-gradient-to-br from-[#7A1028] to-[#A52443] text-white text-xs font-semibold rounded-2xl rounded-br-sm px-3 py-2 shadow-xl whitespace-nowrap">
              Create your design with AI ✨
              <button onClick={dismissArrow} aria-label="dismiss" className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-black/80 border border-white/20 flex items-center justify-center text-white/80 hover:text-white"><X className="w-3 h-3"/></button>
            </div>
            <svg width="18" height="18" viewBox="0 0 18 18" className="text-[#A52443] drop-shadow"><path d="M1 9L15 9M15 9L10 4M15 9L10 14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none"/></svg>
          </div>
        )}
        <button
          onClick={openAi}
          aria-label="Nomadz AI Designer"
          title="Nomadz AI Designer ✨"
          className="relative w-14 h-14 rounded-full flex items-center justify-center shadow-2xl transition-all hover:scale-110"
          style={{ background: 'linear-gradient(135deg,#7A1028 0%,#A52443 55%,#6D3BFF 130%)', boxShadow:'0 0 0 3px rgba(255,255,255,0.06), 0 12px 32px rgba(122,16,40,0.5), 0 0 24px rgba(165,36,67,0.4)' }}
        >
          <Sparkles className="w-6 h-6 text-white drop-shadow" />
          <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-white/95 text-[#7A1028] text-[10px] font-black flex items-center justify-center animate-pulse">AI</span>
          <span className="absolute inset-0 rounded-full ring-2 ring-[#A52443]/50 animate-ping"></span>
        </button>
      </div>

      {/* Slide-out chat panel */}
      {open && (
        <div className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-sm p-2 md:p-6 flex items-end md:items-center justify-end" onClick={()=>setOpen(false)}>
          <div className="w-full md:w-[440px] max-w-full nz-card p-0 flex flex-col overflow-hidden" style={{ maxHeight: '92vh' }} onClick={e=>e.stopPropagation()}>
            <div className="px-4 py-3 border-b border-white/10 flex items-center gap-2" style={{background:'linear-gradient(90deg,rgba(122,16,40,0.15),transparent)'}}>
              <button onClick={()=>setOpen(false)} className="md:hidden p-1 text-white/60 hover:text-white"><ArrowLeft className="w-4 h-4"/></button>
              <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background:'linear-gradient(135deg,#7A1028,#A52443)' }}><Sparkles className="w-4 h-4 text-white"/></div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold">Nomadz AI Designer</div>
                <div className="text-[10px] text-white/50">Free · Text & image feedback · Powered by Gemini</div>
              </div>
              <button onClick={()=>setOpen(false)} className="hidden md:block p-1 text-white/60 hover:text-white"><X className="w-4 h-4"/></button>
            </div>

            <div ref={scrollerRef} className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0" style={{background:'rgba(0,0,0,0.25)'}}>
              {msgs.length === 0 && (
                <>
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-3">
                    <div className="text-xs text-white/85">Welcome to <b className="text-[#A52443]">Nomadz AI Designer</b>! ✨ Describe the design or mockup you want to create. You can also upload a logo, design or reference image and I&apos;ll give you feedback.</div>
                  </div>
                  <div className="text-[10px] uppercase tracking-widest text-white/40">Try one of these</div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {SUGGESTED.map(s => (
                      <button key={s} onClick={()=>send(s)} className="text-left text-xs px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-[#A52443]/50 transition text-white/85">{s}</button>
                    ))}
                  </div>
                </>
              )}
              {msgs.map((m, i) => (
                <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.role === 'user' ? 'bg-gradient-to-br from-[#7A1028] to-[#A52443] text-white rounded-br-sm' : 'bg-white/5 text-white/90 border border-white/10 rounded-bl-sm'}`}>
                    {m.image && <img src={m.image} alt="" className="mb-2 rounded-lg max-h-32 object-cover"/>}
                    <div style={{ whiteSpace: 'pre-wrap' }}>{m.content}</div>
                  </div>
                </div>
              ))}
              {busy && (
                <div className="flex justify-start">
                  <div className="bg-white/5 border border-white/10 rounded-2xl rounded-bl-sm px-3 py-2 text-xs text-white/60 inline-flex items-center gap-2">
                    <Loader2 className="w-3 h-3 animate-spin"/>Understanding your idea…
                  </div>
                </div>
              )}
            </div>

            <div className="p-3 border-t border-white/10 space-y-2">
              {imgData && (
                <div className="relative inline-block">
                  <img src={imgData.preview} className="max-h-16 rounded border border-white/10"/>
                  <button onClick={()=>setImgData(null)} className="absolute -top-1 -right-1 bg-black/80 rounded-full p-0.5"><X className="w-3 h-3"/></button>
                </div>
              )}
              <div className="flex items-end gap-1.5">
                <label className="p-2 rounded-full bg-white/5 hover:bg-white/10 cursor-pointer" title="Attach reference image (max 4MB)">
                  <ImagePlus className="w-4 h-4 text-white/70"/>
                  <input type="file" accept="image/*" className="hidden" onChange={e=>onPickImage(e.target.files?.[0])}/>
                </label>
                <textarea
                  value={input}
                  onChange={e=>setInput(e.target.value)}
                  onKeyDown={e=>{ if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
                  placeholder="Describe your idea, upload artwork, or ask for feedback…"
                  rows={1}
                  className="flex-1 bg-white/5 border border-white/10 rounded-2xl px-3 py-2 text-sm outline-none focus:border-[#A52443] resize-none max-h-28"
                />
                <button onClick={()=>send()} disabled={busy || (!input.trim() && !imgData)} className="p-2 rounded-full disabled:opacity-40" style={{background:'linear-gradient(135deg,#7A1028,#A52443)'}}>
                  {busy ? <Loader2 className="w-4 h-4 text-white animate-spin"/> : <Send className="w-4 h-4 text-white"/>}
                </button>
              </div>
              <div className="text-[9px] text-white/40">Uploads may be processed by Gemini. Free tier · 20 messages / day / device.</div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
