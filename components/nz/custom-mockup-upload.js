'use client'
import { useState } from 'react'
import { Upload, Send, Loader2, Check, X } from 'lucide-react'
import { PRODUCTS } from '@/lib/pricing'
import { useCustomer } from '@/lib/customer'

export default function CustomMockupUpload() {
  const { customer } = useCustomer()
  const [file, setFile] = useState(null)
  const [dataUrl, setDataUrl] = useState('')
  const [productId, setProductId] = useState('tshirt')
  const product = PRODUCTS[productId]
  const [colorId, setColorId] = useState(product.colors[0].id)
  const [quantity, setQuantity] = useState(1)
  const [note, setNote] = useState('')
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const onFile = (f) => {
    if (!f) return
    if (f.size > 8 * 1024 * 1024) { setFeedback({ type: 'error', text: 'File must be under 8MB' }); return }
    setFile(f); setFeedback(null)
    const reader = new FileReader()
    reader.onload = () => setDataUrl(reader.result)
    reader.readAsDataURL(f)
  }

  const submit = async () => {
    if (!dataUrl) { setFeedback({ type: 'error', text: 'Please upload your mockup first' }); return }
    if (!customer && (!email || !name)) { setFeedback({ type: 'error', text: 'Please enter name + email' }); return }
    setBusy(true); setFeedback(null)
    try {
      const r = await fetch('/api/custom-mockups', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ productId, colorId, quantity, note, imageDataUrl: dataUrl, email: email || customer?.email, name: name || customer?.name, phone: phone || customer?.phone })
      })
      const j = await r.json()
      if (r.ok) {
        setFeedback({ type: 'ok', text: "Received! We'll reach out shortly with a quote." })
        setFile(null); setDataUrl(''); setNote(''); setQuantity(1)
      } else setFeedback({ type: 'error', text: j.error || 'Upload failed' })
    } catch { setFeedback({ type: 'error', text: 'Network error' }) }
    setBusy(false)
  }

  return (
    <div className="nz-card p-5">
      <div className="flex items-center gap-2 mb-3">
        <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{background:'linear-gradient(135deg,#ff6b1a,#ff8b3d)'}}><Upload className="w-4 h-4 text-black"/></div>
        <div>
          <div className="text-xs uppercase tracking-widest text-[#ff8b3d]">Have your own?</div>
          <div className="text-sm font-semibold">Upload your mockup</div>
        </div>
      </div>
      <p className="text-xs text-white/50 mb-3">Already designed something in Canva or elsewhere? Send it here and we&rsquo;ll produce it directly.</p>

      {!dataUrl ? (
        <label className="block cursor-pointer">
          <div className="border-2 border-dashed border-white/15 hover:border-[#ff8b3d]/50 rounded-xl p-6 text-center text-xs text-white/50 hover:text-white transition">
            <Upload className="w-6 h-6 mx-auto mb-1"/>
            <div>Click to upload · PNG / JPG · max 8MB</div>
          </div>
          <input type="file" accept="image/*" className="hidden" onChange={e=>onFile(e.target.files?.[0])}/>
        </label>
      ) : (
        <div className="relative rounded-xl overflow-hidden mb-3 border border-white/10">
          <img src={dataUrl} alt="preview" className="w-full max-h-64 object-contain bg-black/40"/>
          <button onClick={()=>{setDataUrl(''); setFile(null)}} className="absolute top-2 right-2 nz-ghost-btn rounded-full p-1.5" aria-label="remove"><X className="w-3 h-3"/></button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 mb-2">
        <div>
          <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Product</div>
          <select value={productId} onChange={e=>{ setProductId(e.target.value); setColorId(PRODUCTS[e.target.value].colors[0].id) }} className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-2 text-xs outline-none focus:border-[#ff8b3d]">
            {Object.values(PRODUCTS).map(p => <option key={p.id} value={p.id} className="bg-neutral-900">{p.name}</option>)}
          </select>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Color</div>
          <select value={colorId} onChange={e=>setColorId(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-2 text-xs outline-none focus:border-[#ff8b3d]">
            {product.colors.map(c => <option key={c.id} value={c.id} className="bg-neutral-900">{c.name}</option>)}
          </select>
        </div>
      </div>
      <div className="mb-2">
        <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Quantity</div>
        <input type="number" min="1" max="500" value={quantity} onChange={e=>setQuantity(Math.max(1, Math.min(500, parseInt(e.target.value)||1)))} className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-2 text-xs outline-none focus:border-[#ff8b3d]"/>
      </div>
      {!customer && (
        <>
          <div className="grid grid-cols-2 gap-2 mb-2">
            <input required value={name} onChange={e=>setName(e.target.value)} placeholder="Full name *" className="bg-white/5 border border-white/10 rounded-lg px-2.5 py-2 text-xs outline-none focus:border-[#ff8b3d]"/>
            <input required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email *" className="bg-white/5 border border-white/10 rounded-lg px-2.5 py-2 text-xs outline-none focus:border-[#ff8b3d]"/>
          </div>
          <input required type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Phone number * (for order updates)" className="w-full mb-2 bg-white/5 border border-white/10 rounded-lg px-2.5 py-2 text-xs outline-none focus:border-[#ff8b3d]"/>
        </>
      )}
      <textarea value={note} onChange={e=>setNote(e.target.value)} placeholder="Notes: size, placement, deadline…" rows={2} className="w-full mb-3 bg-white/5 border border-white/10 rounded-lg px-2.5 py-2 text-xs outline-none focus:border-[#ff8b3d]"/>

      {feedback && <div className={`text-xs mb-2 ${feedback.type==='ok'?'text-teal-300':'text-red-400'}`}>{feedback.text}</div>}

      <button onClick={submit} disabled={busy || !dataUrl} className="w-full nz-orange-btn py-2.5 rounded-full text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-40">
        {busy ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Sending…</> : <><Send className="w-3.5 h-3.5"/>Send for a quote</>}
      </button>
    </div>
  )
}
