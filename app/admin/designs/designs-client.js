'use client'
import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Download, Search } from 'lucide-react'
import ProductMockup from '@/components/nz/product-mockup'

function Preview({ config, layers }) {
  const productId = config?.productId || 'tshirt'
  const color = config?.colorHex || '#141419'
  return (
    <div className="w-full h-full">
      <ProductMockup productId={productId} color={color} showPrintArea={false}>
        {layers?.map(l => {
          const maxDim = Math.min(200,240)*l.scale
          const aspect = l.width/l.height
          const w = aspect>=1 ? maxDim : maxDim*aspect
          const h = aspect>=1 ? maxDim/aspect : maxDim
          const cx = 165+170*l.x, cy = 180+240*l.y
          return (<image key={l.id} href={l.dataUrl} x={cx-w/2} y={cy-h/2} width={w} height={h} transform={`rotate(${l.rotation} ${cx} ${cy})`} preserveAspectRatio="xMidYMid meet"/>)
        })}
      </ProductMockup>
    </div>
  )
}

export default function DesignsClient({ designs }) {
  const [open, setOpen] = useState(null)
  const [q, setQ] = useState('')
  const filtered = designs.filter(d => !q || (d.code||'').toLowerCase().includes(q.toLowerCase()) || (d.contact?.email||'').toLowerCase().includes(q.toLowerCase()))
  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Quote Requests</div>
          <h1 className="mt-1 text-4xl font-semibold nz-text-gradient">{designs.length} saved design{designs.length!==1?'s':''}</h1>
        </div>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
          <input placeholder="Search code, email" value={q} onChange={e=>setQ(e.target.value)} className="pl-9 pr-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-sm outline-none focus:border-[#A52443] w-64"/>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="nz-card p-10 text-center text-white/40">No quotes yet. Customer studio saves will show up here.</div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map(d => (
            <button key={d.id} onClick={()=>setOpen(d)} className="nz-card p-4 text-left hover:border-[#A52443]/30 transition">
              <div className="h-48 rounded-lg bg-black/30 overflow-hidden"><Preview config={d.config} layers={d.layers}/></div>
              <div className="mt-3 flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold nz-orange-text">{d.code}</div>
                  <div className="text-xs text-white/50 mt-0.5">{d.config?.productId} · qty {d.config?.quantity}</div>
                </div>
                <div className="text-right text-sm font-semibold">${d.quote?.total?.toFixed(2)}</div>
              </div>
              <div className="text-[11px] text-white/40 mt-1">{new Date(d.createdAt).toLocaleString()}</div>
            </button>
          ))}
        </div>
      )}

      <AnimatePresence>
        {open && (
          <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={()=>setOpen(null)} className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
            <motion.div initial={{scale:0.95,y:20,opacity:0}} animate={{scale:1,y:0,opacity:1}} exit={{scale:0.95,opacity:0}} onClick={e=>e.stopPropagation()} className="nz-card max-w-2xl w-full max-h-[90vh] overflow-y-auto">
              <div className="sticky top-0 nz-glass px-6 py-4 flex items-center justify-between border-b border-white/5 z-10">
                <div><div className="text-xs text-white/50">Quote</div><div className="text-2xl font-semibold nz-orange-text">{open.code}</div></div>
                <button onClick={()=>setOpen(null)}><X className="w-5 h-5"/></button>
              </div>
              <div className="p-6 grid md:grid-cols-2 gap-6">
                <div className="aspect-square rounded-xl bg-black/30 border border-white/10 overflow-hidden"><Preview config={open.config} layers={open.layers}/></div>
                <div className="space-y-3 text-sm">
                  <div className="nz-glass rounded-xl p-3"><div className="text-xs text-white/50">Product</div><div className="font-medium">{open.config?.productId} · {open.config?.size} · {open.config?.location}</div></div>
                  <div className="nz-glass rounded-xl p-3"><div className="text-xs text-white/50">Quote</div><div className="font-medium">Qty {open.config?.quantity} · <span className="nz-orange-text">${open.quote?.total?.toFixed(2)}</span></div></div>
                  <div className="nz-glass rounded-xl p-3"><div className="text-xs text-white/50">Contact</div><div>{open.contact?.name || 'Anonymous'}</div><div className="text-xs text-white/60">{open.contact?.email || '—'}</div></div>
                  {open.layers?.length > 0 && (
                    <div>
                      <div className="text-xs text-white/50 mb-2">Original artwork ({open.layers.length})</div>
                      <div className="flex flex-wrap gap-2">
                        {open.layers.map(l => (
                          <a key={l.id} href={l.dataUrl} download={l.name} className="nz-ghost-btn px-3 py-2 rounded-lg text-xs inline-flex items-center gap-1"><Download className="w-3.5 h-3.5"/>{l.name}</a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
