'use client'
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Star, Loader2, Check, ExternalLink, Camera, X } from 'lucide-react'

function ReviewSubmitInner() {
  const params = useSearchParams()
  const token = params.get('token')
  const [loading, setLoading] = useState(true)
  const [order, setOrder] = useState(null)
  const [err, setErr] = useState(null)
  const [alreadySubmitted, setAlreadySubmitted] = useState(false)
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [imageDataUrl, setImageDataUrl] = useState(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null)

  useEffect(() => {
    if (!token) { setErr('Missing token'); setLoading(false); return }
    (async () => {
      try {
        const r = await fetch(`/api/review/verify?token=${encodeURIComponent(token)}`)
        const j = await r.json()
        if (!r.ok) { setErr(j.error || 'Invalid link'); setLoading(false); return }
        setOrder(j.order)
        setName(j.order.customerName || '')
        setAlreadySubmitted(!!j.alreadySubmitted)
      } catch { setErr('Network error') }
      setLoading(false)
    })()
  }, [token])

  const pickImage = (file) => {
    if (!file) return
    if (file.size > 100 * 1024 * 1024) { setErr('Image must be under 100 MB'); return }
    const reader = new FileReader()
    reader.onload = e => setImageDataUrl(e.target.result)
    reader.readAsDataURL(file)
  }

  const submit = async () => {
    setErr(null)
    if (rating < 1) { setErr('Please pick a star rating'); return }
    if (text.trim().length < 3) { setErr('Please write a few words about your experience'); return }
    setBusy(true)
    try {
      const r = await fetch('/api/reviews/from-token', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, rating, text, customerName: name, imageDataUrl }),
      })
      const j = await r.json()
      if (!r.ok) { setErr(j.error || 'Submit failed'); setBusy(false); return }
      setDone(j)
    } catch { setErr('Network error') }
    setBusy(false)
  }

  if (loading) return (
    <div className="min-h-[60vh] flex items-center justify-center text-white/60"><Loader2 className="w-5 h-5 animate-spin mr-2"/>Verifying your link…</div>
  )
  if (err && !order) return (
    <div className="min-h-[60vh] flex items-center justify-center px-4">
      <div className="nz-card p-8 max-w-md text-center">
        <div className="text-red-300 text-lg font-semibold mb-2">Link problem</div>
        <div className="text-white/60 text-sm">{err}</div>
        <a href="/" className="inline-block mt-6 text-[#A52443] hover:underline text-sm">← Back to homepage</a>
      </div>
    </div>
  )
  if (done) return (
    <div className="min-h-[70vh] flex items-center justify-center px-4">
      <div className="nz-card p-10 max-w-lg text-center relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-80 h-80 rounded-full" style={{background:'radial-gradient(circle,#7A102855,transparent 70%)'}}/>
        <div className="relative">
          <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center mb-4">
            <Check className="w-8 h-8 text-emerald-300"/>
          </div>
          <h1 className="text-3xl font-semibold nz-text-gradient mb-2">Thank you! 🧡</h1>
          <p className="text-white/70 text-sm mb-6">Your review means the world. We&apos;ll review it and post it soon.</p>
          <a href="https://maps.app.goo.gl/8zvDRCruZYydsqnS7" target="_blank" rel="noopener noreferrer" className="nz-orange-btn inline-flex items-center gap-2 px-5 py-3 rounded-full text-sm mb-3">
            <Star className="w-4 h-4"/>Leave a Google review too
            <ExternalLink className="w-3 h-3"/>
          </a>
          <div><a href="/" className="text-[#A52443] hover:underline text-sm">← Back to homepage</a></div>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-[80vh] py-14 px-4">
      <div className="max-w-xl mx-auto">
        <div className="text-center mb-8">
          <div className="text-xs uppercase tracking-[0.24em] text-[#A52443]">Nomadz Gear</div>
          <h1 className="mt-2 text-4xl font-semibold nz-text-gradient">Rate your experience</h1>
          <p className="text-white/60 text-sm mt-2">Order <b>{order.code}</b>{order.items?.length ? ` · ${order.items.slice(0,2).map(i=>i.name).join(' · ')}` : ''}</p>
        </div>

        {alreadySubmitted && (
          <div className="mb-6 nz-card p-4 text-center text-white/70 text-sm border border-amber-500/30 bg-amber-500/5">
            You&apos;ve already submitted a review for this order — thank you! Sending another may be blocked.
          </div>
        )}

        <div className="nz-card p-6 md:p-8">
          {/* Stars */}
          <div className="flex items-center justify-center gap-1 mb-6" onMouseLeave={()=>setHover(0)}>
            {[1,2,3,4,5].map(i => (
              <button key={i} type="button" onMouseEnter={()=>setHover(i)} onClick={()=>setRating(i)}
                className="p-1 transition transform hover:scale-110">
                <Star className={`w-9 h-9 md:w-11 md:h-11 ${i <= (hover || rating) ? 'text-[#A52443] fill-current' : 'text-white/25'}`}/>
              </button>
            ))}
          </div>

          {/* Name */}
          <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Your name (as shown publicly)</div>
          <input value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Sarah M." className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443] mb-4"/>

          {/* Text */}
          <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Your review</div>
          <textarea value={text} onChange={e=>setText(e.target.value)} rows={5} placeholder="How did it turn out? Would you order again?" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443] mb-4 resize-none"/>

          {/* Optional photo */}
          <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Add a photo (optional)</div>
          {imageDataUrl ? (
            <div className="relative inline-block mb-4">
              <img src={imageDataUrl} alt="" className="max-h-40 rounded-lg border border-white/10"/>
              <button onClick={()=>setImageDataUrl(null)} className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-500/80 text-white flex items-center justify-center"><X className="w-3 h-3"/></button>
            </div>
          ) : (
            <label className="inline-flex items-center gap-2 nz-ghost-btn rounded-full px-3 py-2 text-xs cursor-pointer mb-4">
              <Camera className="w-3.5 h-3.5"/>Upload photo
              <input type="file" accept="image/*" className="hidden" onChange={e=>pickImage(e.target.files?.[0])}/>
            </label>
          )}

          {err && <div className="text-red-300 text-xs mb-3">{err}</div>}

          <button disabled={busy} onClick={submit} className="w-full nz-orange-btn py-3 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60">
            {busy ? <><Loader2 className="w-4 h-4 animate-spin"/>Sending…</> : <>Submit review</>}
          </button>

          <div className="mt-4 pt-4 border-t border-white/5 text-center">
            <div className="text-[10px] uppercase tracking-widest text-white/40 mb-2">Prefer Google?</div>
            <a href="https://maps.app.goo.gl/8zvDRCruZYydsqnS7" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs text-[#A52443] hover:underline">
              <Star className="w-3 h-3"/>Leave a Google review<ExternalLink className="w-3 h-3"/>
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function ReviewSubmitPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] flex items-center justify-center text-white/60"><Loader2 className="w-5 h-5 animate-spin"/></div>}>
      <ReviewSubmitInner/>
    </Suspense>
  )
}
