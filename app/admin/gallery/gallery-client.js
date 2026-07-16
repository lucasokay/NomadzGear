'use client'
import { useState, useRef } from 'react'
import { Plus, Trash2, Loader2, Upload, Image as ImageIcon, X } from 'lucide-react'

export default function GalleryClient({ initial }) {
  const [items, setItems] = useState(initial)
  const [imageUrl, setImageUrl] = useState('')
  const [caption, setCaption] = useState('')
  const [productType, setProductType] = useState('tshirt')
  const [adding, setAdding] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef(null)

  const add = async () => {
    if (!imageUrl.trim()) return alert('Provide an image URL or upload a file')
    setAdding(true)
    try {
      const r = await fetch('/api/admin/gallery', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ imageUrl, caption, productType }) })
      const j = await r.json()
      if (j.id) { setItems(prev => [j, ...prev]); setImageUrl(''); setCaption('') }
    } finally { setAdding(false) }
  }

  const onFile = (file) => {
    if (!file) return
    setUploading(true)
    const reader = new FileReader()
    reader.onload = () => { setImageUrl(reader.result); setUploading(false) }
    reader.readAsDataURL(file)
  }

  const remove = async (id) => {
    if (!confirm('Remove this gallery item?')) return
    const r = await fetch(`/api/admin/gallery/${id}`, { method: 'DELETE' })
    if (r.ok) setItems(prev => prev.filter(x => x.id !== id))
  }

  const togglePublish = async (it) => {
    const next = !it.published
    await fetch(`/api/admin/gallery/${it.id}`, { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ published: next }) })
    setItems(prev => prev.map(x => x.id === it.id ? { ...x, published: next } : x))
  }

  return (
    <div>
      <div className="mb-8">
        <div className="text-xs uppercase tracking-[0.2em] text-[#ff8b3d]">Gallery</div>
        <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">Recent Work showcase</h1>
        <p className="text-white/60 mt-1 text-sm">Add photos of completed orders. Published items appear on the homepage “Recent Work” masonry.</p>
      </div>

      <div className="nz-card p-5 mb-6">
        <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Add new item</div>
        <div className="grid md:grid-cols-[1fr_1fr_auto_auto] gap-3 items-start">
          <div>
            <label className="text-[11px] uppercase tracking-widest text-white/50">Image URL or upload</label>
            <div className="flex gap-2 mt-1">
              <input value={imageUrl} onChange={e=>setImageUrl(e.target.value)} placeholder="https://… or upload →" className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#ff8b3d]"/>
              <button onClick={()=>fileRef.current?.click()} className="nz-ghost-btn px-3 rounded-lg text-xs inline-flex items-center gap-1">{uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin"/> : <Upload className="w-3.5 h-3.5"/>}</button>
              <input type="file" ref={fileRef} accept="image/*" className="hidden" onChange={e=>{onFile(e.target.files?.[0]); e.target.value=''}}/>
            </div>
            {imageUrl && <img src={imageUrl} alt="" className="mt-2 h-24 rounded-lg object-cover border border-white/10"/>}
          </div>
          <div>
            <label className="text-[11px] uppercase tracking-widest text-white/50">Caption</label>
            <input value={caption} onChange={e=>setCaption(e.target.value)} placeholder="Custom logo tee for @stlmadeco…" className="mt-1 w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#ff8b3d]"/>
          </div>
          <div>
            <label className="text-[11px] uppercase tracking-widest text-white/50">Type</label>
            <select value={productType} onChange={e=>setProductType(e.target.value)} className="mt-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#ff8b3d]">
              <option value="tshirt">T-Shirt</option><option value="tote">Tote</option><option value="wallet">Wallet</option>
            </select>
          </div>
          <button onClick={add} disabled={adding} className="nz-orange-btn px-5 py-2.5 rounded-full text-sm inline-flex items-center gap-1 mt-6">{adding ? <Loader2 className="w-4 h-4 animate-spin"/> : <Plus className="w-4 h-4"/>}Add</button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="nz-card p-10 text-center text-white/40"><ImageIcon className="w-8 h-8 mx-auto mb-2"/>No gallery items yet. Add your first completed order above.</div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {items.map(it => (
            <div key={it.id} className="nz-card overflow-hidden group">
              <div className="aspect-square bg-black/30 overflow-hidden relative">
                <img src={it.imageUrl} className="w-full h-full object-cover"/>
                {!it.published && <div className="absolute top-2 left-2 text-[10px] uppercase tracking-widest bg-black/70 text-white/60 px-2 py-0.5 rounded">Draft</div>}
              </div>
              <div className="p-3">
                <div className="text-xs text-white/70 truncate">{it.caption || <span className="text-white/40 italic">No caption</span>}</div>
                <div className="text-[10px] text-white/40 mt-0.5">{it.productType} · {new Date(it.createdAt).toLocaleDateString()}</div>
                <div className="mt-2 flex gap-2">
                  <button onClick={()=>togglePublish(it)} className="flex-1 text-[11px] px-2 py-1.5 rounded-full border border-white/10 hover:bg-white/5">{it.published ? 'Unpublish' : 'Publish'}</button>
                  <button onClick={()=>remove(it.id)} className="text-red-400/80 hover:text-red-400 px-2 py-1.5"><Trash2 className="w-3.5 h-3.5"/></button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
