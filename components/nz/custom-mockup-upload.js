'use client'
import { useEffect, useState } from 'react'
import { Upload, Send, Loader2, Check, X } from 'lucide-react'
import { PRODUCTS } from '@/lib/pricing'
import { useCustomer } from '@/lib/customer'

const MAX_UPLOAD_MB = 100
const ACCEPTED_MIMES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/pdf']

export default function CustomMockupUpload() {
  const { customer } = useCustomer()
  const [file, setFile] = useState(null)
  const [dataUrl, setDataUrl] = useState('')
  const [isPdf, setIsPdf] = useState(false)
  const [productId, setProductId] = useState('tshirt')
  const product = PRODUCTS[productId]
  const [colorId, setColorId] = useState(product.colors[0].id)
  const [quantity, setQuantity] = useState(1)
  const [note, setNote] = useState('')
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  // Design placement — determines the design count that flows into pricing.
  //   'front'     → 1 design
  //   'back'      → 1 design
  //   'front_back'→ 2 designs
  const [placement, setPlacement] = useState('front')
  const designCount = placement === 'front_back' ? 2 : 1
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [feedback, setFeedback] = useState(null)

  // Pre-fill phone from logged-in customer if available
  useEffect(() => {
    if (customer?.phone && !phone) setPhone(customer.phone)
  }, [customer]) // eslint-disable-line

  const onFile = (f) => {
    if (!f) return
    // Only reject files ACTUALLY larger than 100MB
    if (f.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setFeedback({ type: 'error', text: `File must be under ${MAX_UPLOAD_MB}MB` })
      return
    }
    // Validate mime — accept PNG, JPG, JPEG, WEBP, PDF
    if (f.type && !ACCEPTED_MIMES.includes(f.type)) {
      setFeedback({ type: 'error', text: 'Only PNG, JPG, JPEG, WEBP or PDF are supported.' })
      return
    }
    // Clear the error immediately on a valid file
    setFile(f); setFeedback(null); setIsPdf(f.type === 'application/pdf')
    const reader = new FileReader()
    reader.onload = () => setDataUrl(reader.result)
    reader.readAsDataURL(f)
  }

  const submit = async () => {
    if (!dataUrl) { setFeedback({ type: 'error', text: 'Please upload your mockup first' }); return }
    if (!customer && (!email || !name)) { setFeedback({ type: 'error', text: 'Please enter name + email' }); return }
    if (!phone.trim()) { setFeedback({ type: 'error', text: 'Please enter your phone number.' }); return }
    setBusy(true); setFeedback(null)
    try {
      // Upload the file to Cloudinary FIRST so we don't shove a huge base64 blob into MongoDB.
      // We keep imageDataUrl as the returned https URL (backwards-compatible with existing consumers
      // which already handle both http and data: URLs).
      setUploading(true)
      const upRes = await fetch('/api/upload-mockup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl }),
      })
      const upJson = await upRes.json()
      setUploading(false)
      if (!upRes.ok || !upJson?.url) {
        setFeedback({ type: 'error', text: upJson?.error || 'Upload failed. Please try a smaller file.' })
        setBusy(false); return
      }
      const r = await fetch('/api/custom-mockups', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ productId, colorId, quantity, note, placement, designCount, imageDataUrl: upJson.url, email: email || customer?.email, name: name || customer?.name, phone: phone || customer?.phone })
      })
      const j = await r.json()
      if (r.ok) {
        setFeedback({ type: 'ok', text: "Received! We'll reach out shortly with a quote." })
        setFile(null); setDataUrl(''); setNote(''); setQuantity(1)
      } else setFeedback({ type: 'error', text: j.error || 'Upload failed' })
    } catch { setFeedback({ type: 'error', text: 'Network error' }); setUploading(false) }
    setBusy(false)
  }

  return (
    <div className="nz-card p-5">
      <div className="flex items-center gap-2 mb-3">
        <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{background:'linear-gradient(135deg,#7A1028,#A52443)'}}><Upload className="w-4 h-4 text-black"/></div>
        <div>
          <div className="text-xs uppercase tracking-widest text-[#A52443]">Have your own?</div>
          <div className="text-sm font-semibold">Upload your mockup</div>
        </div>
      </div>
      <p className="text-xs text-white/50 mb-3">Already designed something in Canva or elsewhere? Send it here and we&rsquo;ll produce it directly.</p>

      {!dataUrl ? (
        <label className="block cursor-pointer">
          <div className="border-2 border-dashed border-white/15 hover:border-[#A52443]/50 rounded-xl p-6 text-center text-xs text-white/50 hover:text-white transition">
            <Upload className="w-6 h-6 mx-auto mb-1"/>
            <div>Click to upload · PNG / JPG / WEBP / PDF · max {MAX_UPLOAD_MB}MB</div>
          </div>
          <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="hidden" onChange={e=>onFile(e.target.files?.[0])}/>
        </label>
      ) : (
        <div className="relative rounded-xl overflow-hidden mb-3 border border-white/10">
          {isPdf ? (
            <div className="w-full h-40 bg-black/40 flex flex-col items-center justify-center gap-1 text-white/70">
              <div className="w-14 h-14 rounded-lg bg-[#7A1028]/25 flex items-center justify-center text-[#A52443] text-xs font-semibold">PDF</div>
              <div className="text-xs truncate max-w-[80%]">{file?.name}</div>
              <div className="text-[10px] text-white/40">{file ? `${(file.size/1024).toFixed(0)} KB` : ''}</div>
            </div>
          ) : (
            <img src={dataUrl} alt="preview" className="w-full max-h-64 object-contain bg-black/40"/>
          )}
          {file && !isPdf && (
            <div className="absolute bottom-0 inset-x-0 bg-black/60 text-white/80 text-[11px] px-3 py-1.5 flex items-center justify-between">
              <span className="truncate">{file.name}</span>
              <span className="text-white/50 ml-2 flex-shrink-0">{(file.size/1024).toFixed(0)} KB</span>
            </div>
          )}
          <button onClick={()=>{setDataUrl(''); setFile(null); setIsPdf(false); setFeedback(null)}} className="absolute top-2 right-2 nz-ghost-btn rounded-full p-1.5" aria-label="remove"><X className="w-3 h-3"/></button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 mb-2">
        <div>
          <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Product</div>
          <select value={productId} onChange={e=>{ setProductId(e.target.value); setColorId(PRODUCTS[e.target.value].colors[0].id) }} className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-2 text-xs outline-none focus:border-[#A52443]">
            {Object.values(PRODUCTS).map(p => <option key={p.id} value={p.id} className="bg-neutral-900">{p.name}</option>)}
          </select>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Color</div>
          <select value={colorId} onChange={e=>setColorId(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-2 text-xs outline-none focus:border-[#A52443]">
            {product.colors.map(c => <option key={c.id} value={c.id} className="bg-neutral-900">{c.name}</option>)}
          </select>
        </div>
      </div>
      <div className="mb-2">
        <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Quantity</div>
        <input
          type="number" min="1" max="500"
          value={quantity}
          onChange={e => setQuantity(e.target.value)}
          onBlur={e => {
            const n = parseInt(e.target.value, 10)
            if (!Number.isFinite(n) || n < 1) setQuantity(1)
            else if (n > 500) setQuantity(500)
            else setQuantity(n)
          }}
          className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-2 text-xs outline-none focus:border-[#A52443]"
        />
      </div>
      {!customer && (
        <div className="grid grid-cols-2 gap-2 mb-2">
          <input required value={name} onChange={e=>setName(e.target.value)} placeholder="Full name *" className="bg-white/5 border border-white/10 rounded-lg px-2.5 py-2 text-xs outline-none focus:border-[#A52443]"/>
          <input required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email *" className="bg-white/5 border border-white/10 rounded-lg px-2.5 py-2 text-xs outline-none focus:border-[#A52443]"/>
        </div>
      )}
      {/* Design placement — drives the design count that flows into the price */}
      <div className="mb-2">
        <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Design placement · counts toward price</div>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { id: 'front',      label: 'Front',      count: 1 },
            { id: 'back',       label: 'Back',       count: 1 },
            { id: 'front_back', label: 'Front + Back', count: 2 },
          ].map(opt => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPlacement(opt.id)}
              className={`px-2 py-1.5 rounded-lg text-[11px] border transition ${
                placement === opt.id
                  ? 'border-[#A52443] bg-[#7A1028]/25 text-white font-semibold'
                  : 'border-white/10 bg-white/5 text-white/70 hover:border-white/30'
              }`}
            >
              {opt.label}
              <div className="text-[9px] text-white/50">{opt.count} design{opt.count > 1 ? 's' : ''}</div>
            </button>
          ))}
        </div>
      </div>
      {/* Phone is ALWAYS required — even for logged-in customers whose profile may not have one on file */}
      <input required type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Phone number * (for order updates)" className="w-full mb-2 bg-white/5 border border-white/10 rounded-lg px-2.5 py-2 text-xs outline-none focus:border-[#A52443]"/>
      <textarea value={note} onChange={e=>setNote(e.target.value)} placeholder="Notes: size, placement, deadline…" rows={2} className="w-full mb-3 bg-white/5 border border-white/10 rounded-lg px-2.5 py-2 text-xs outline-none focus:border-[#A52443]"/>

      {feedback && <div className={`text-xs mb-2 ${feedback.type==='ok'?'text-teal-300':'text-red-400'}`}>{feedback.text}</div>}

      <button onClick={submit} disabled={busy || !dataUrl} className="w-full nz-orange-btn py-2.5 rounded-full text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-40">
        {uploading ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Uploading design…</> : busy ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Sending…</> : <><Send className="w-3.5 h-3.5"/>Send for a quote</>}
      </button>
    </div>
  )
}
