'use client'
import { useState } from 'react'
import { Star, Camera, Loader2, Check, Sparkles } from 'lucide-react'

export default function ReviewWrite() {
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  const [text, setText] = useState('')
  const [dataUrl, setDataUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [done, setDone] = useState(false)

  const onFile = (f) => {
    if (!f) return
    if (f.size > 100 * 1024 * 1024) { setFeedback({ type: 'error', text: 'Photo must be under 100MB' }); return }
    const reader = new FileReader()
    reader.onload = () => setDataUrl(reader.result)
    reader.readAsDataURL(f)
  }

  const submit = async () => {
    if (!rating) { setFeedback({ type: 'error', text: 'Please choose a star rating.' }); return }
    if (text.trim().length < 3) { setFeedback({ type: 'error', text: 'Write a few words about your experience.' }); return }
    setBusy(true); setFeedback(null)
    try {
      const r = await fetch('/api/reviews', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ rating, text, imageDataUrl: dataUrl || null })
      })
      const j = await r.json()
      if (r.ok) { setDone(true) }
      else setFeedback({ type: 'error', text: j.error || 'Submit failed' })
    } catch { setFeedback({ type: 'error', text: 'Network error' }) }
    setBusy(false)
  }

  if (done) {
    return (
      <div className="nz-card p-6 border-teal-500/30">
        <div className="flex items-center gap-2 text-teal-300 mb-1"><Check className="w-4 h-4"/>Thanks for the review!</div>
        <div className="text-sm text-white/70">Your review is pending approval and will appear on the homepage soon.</div>
      </div>
    )
  }

  return (
    <div className="nz-card p-5 relative overflow-hidden">
      <div className="absolute -top-16 -right-16 w-40 h-40 rounded-full" style={{background:'radial-gradient(circle,#7A102833,transparent 70%)'}}/>
      <div className="relative">
        <div className="flex items-center gap-2 mb-1">
          <Sparkles className="w-4 h-4 text-[#A52443]"/>
          <div className="text-xs uppercase tracking-widest text-[#A52443]">Leave a review</div>
        </div>
        <div className="text-lg font-semibold">How was your Nomadz experience?</div>

        <div className="flex items-center gap-1 mt-4">
          {[1,2,3,4,5].map(i => (
            <button key={i} type="button" onClick={()=>setRating(i)} onMouseEnter={()=>setHover(i)} onMouseLeave={()=>setHover(0)} className="text-[#A52443] hover:scale-110 transition">
              <Star className={`w-6 h-6 ${i <= (hover || rating) ? 'fill-current' : 'opacity-30'}`}/>
            </button>
          ))}
          {rating > 0 && <span className="ml-2 text-sm text-white/60">{rating} / 5</span>}
        </div>

        <textarea value={text} onChange={e=>setText(e.target.value)} placeholder="Tell us what you loved — quality, service, turnaround…" rows={4} className="w-full mt-3 bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>

        <div className="mt-2">
          {!dataUrl ? (
            <label className="cursor-pointer inline-flex items-center gap-1.5 text-xs text-[#A52443] hover:underline">
              <Camera className="w-3.5 h-3.5"/>Add a photo (optional)
              <input type="file" accept="image/*" className="hidden" onChange={e=>onFile(e.target.files?.[0])}/>
            </label>
          ) : (
            <div className="relative inline-block">
              <img src={dataUrl} className="w-24 h-24 object-cover rounded-lg border border-white/10"/>
              <button onClick={()=>setDataUrl('')} className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-red-500 text-black text-xs flex items-center justify-center">×</button>
            </div>
          )}
        </div>

        {feedback && <div className={`text-xs mt-2 ${feedback.type==='ok'?'text-teal-300':'text-red-400'}`}>{feedback.text}</div>}

        <button onClick={submit} disabled={busy} className="mt-4 nz-orange-btn px-5 py-2.5 rounded-full text-sm inline-flex items-center gap-2 disabled:opacity-40">
          {busy ? <><Loader2 className="w-4 h-4 animate-spin"/>Submitting…</> : <><Star className="w-4 h-4"/>Submit review</>}
        </button>
      </div>
    </div>
  )
}
