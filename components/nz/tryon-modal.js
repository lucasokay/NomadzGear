'use client'
import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Sparkles, X, Loader2, User, ArrowRight } from 'lucide-react'
import ProductMockup from '@/components/nz/product-mockup'

const MODELS = [
  { id: 'm1', name: 'Model 1', src: '/models/model-1.jpg', chest: { cx: 0.50, cy: 0.55, w: 0.30, angle: 0 } },
  { id: 'm2', name: 'Model 2', src: '/models/model-2.jpg', chest: { cx: 0.50, cy: 0.52, w: 0.28, angle: 0 } },
]

export default function TryOnModal({ open, onClose, layers = [], garmentDark = true }) {
  const [selected, setSelected] = useState(MODELS[0].id)
  const model = MODELS.find(m => m.id === selected)

  return (
    <AnimatePresence>
      {open && (
        <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={onClose} className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <motion.div initial={{scale:0.94, y:20, opacity:0}} animate={{scale:1, y:0, opacity:1}} exit={{scale:0.94, opacity:0}} onClick={e=>e.stopPropagation()} className="nz-card max-w-4xl w-full max-h-[92vh] overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-white/5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#A52443]"/>
                <div className="font-semibold">Try On Model</div>
                <span className="text-[10px] uppercase tracking-widest text-white/40">Live preview</span>
              </div>
              <button onClick={onClose}><X className="w-5 h-5"/></button>
            </div>

            <div className="grid md:grid-cols-3 gap-0 overflow-y-auto">
              {/* Composite */}
              <div className="md:col-span-2 relative bg-gradient-to-br from-black/40 to-black/10 min-h-[500px] flex items-center justify-center overflow-hidden">
                <div className="relative w-full h-[500px] md:h-[600px]">
                  <img src={model.src} alt={model.name} className="absolute inset-0 w-full h-full object-cover"/>
                  {/* Composite artwork over the chest area */}
                  {layers.length > 0 && (
                    <div
                      className="absolute pointer-events-none"
                      style={{
                        left: `${(model.chest.cx - model.chest.w/2) * 100}%`,
                        top: `${(model.chest.cy - model.chest.w/2) * 100}%`,
                        width: `${model.chest.w * 100}%`,
                        aspectRatio: '1 / 1',
                        transform: `rotate(${model.chest.angle}deg)`,
                        mixBlendMode: garmentDark ? 'screen' : 'multiply',
                        filter: garmentDark ? 'drop-shadow(0 4px 12px rgba(0,0,0,0.4)) contrast(1.05)' : 'drop-shadow(0 3px 6px rgba(0,0,0,0.35)) contrast(1.02)',
                        maskImage: 'radial-gradient(ellipse 90% 100% at 50% 50%, black 70%, transparent 100%)',
                      }}
                    >
                      {layers.map(l => (
                        <img key={l.id} src={l.dataUrl} alt="" style={{
                          position: 'absolute',
                          left: `${l.x * 100}%`, top: `${l.y * 100}%`,
                          transform: `translate(-50%, -50%) rotate(${l.rotation}deg) scale(${l.scale})`,
                          width: '80%', height: 'auto',
                        }}/>
                      ))}
                    </div>
                  )}
                  {layers.length === 0 && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="nz-glass rounded-2xl p-5 text-center max-w-xs"><div className="text-sm text-white/70">Upload a design in the studio first to see it on a real model.</div></div>
                    </div>
                  )}
                </div>
              </div>

              {/* Sidebar */}
              <div className="md:col-span-1 p-5 space-y-4 border-l border-white/5">
                <div>
                  <div className="text-xs uppercase tracking-widest text-white/50 mb-2">Choose model</div>
                  <div className="grid grid-cols-2 gap-2">
                    {MODELS.map(m => (
                      <button key={m.id} onClick={()=>setSelected(m.id)} className={`rounded-lg overflow-hidden border-2 transition ${selected===m.id ? 'border-[#A52443] scale-[1.02]' : 'border-white/10'}`}>
                        <img src={m.src} className="w-full h-24 object-cover"/>
                        <div className="text-xs py-1.5 bg-black/40">{m.name}</div>
                      </button>
                    ))}
                  </div>
                  <div className="text-[11px] text-white/40 mt-2">Trademark-free stock photos.</div>
                </div>

                <div className="nz-glass rounded-xl p-3 space-y-1.5 text-xs">
                  <div className="font-medium">How to read this preview:</div>
                  <div className="text-white/60">This is a live composite of your artwork on a real model.</div>
                  <div className="text-white/40">A photo-real AI try-on (with fabric folds & lighting) is available once Gemini image generation is enabled on your account.</div>
                </div>

                <button onClick={onClose} className="nz-orange-btn w-full py-2.5 rounded-full text-sm inline-flex items-center justify-center gap-2">
                  Back to studio <ArrowRight className="w-4 h-4"/>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
