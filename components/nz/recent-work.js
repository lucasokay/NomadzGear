'use client'
import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'

export default function RecentWork() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    fetch('/api/gallery').then(r=>r.json()).then(j => { setItems(j.items || []); setLoading(false) }).catch(() => setLoading(false))
  }, [])
  if (loading || items.length === 0) return null
  return (
    <section className="relative py-24">
      <div className="max-w-7xl mx-auto px-5">
        <div className="flex items-end justify-between flex-wrap gap-6 mb-10">
          <div>
            <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Recent Work</div>
            <h2 className="mt-2 text-4xl md:text-5xl font-semibold nz-text-gradient">Made in St. Louis.</h2>
            <p className="text-white/60 mt-2">A snapshot of custom orders we've delivered.</p>
          </div>
          <Link href="/studio" className="nz-ghost-btn px-5 py-2.5 rounded-full text-sm inline-flex items-center gap-2">Make yours <ArrowRight className="w-4 h-4"/></Link>
        </div>
        <div className="columns-2 md:columns-3 lg:columns-4 gap-4 [column-fill:_balance]">
          {items.map((it,i) => (
            <motion.div key={it.id} initial={{opacity:0, y:20}} whileInView={{opacity:1, y:0}} viewport={{once:true}} transition={{duration:0.5, delay:i*0.04}} className="break-inside-avoid mb-4 nz-card overflow-hidden group relative">
              <img src={it.imageUrl} alt={it.caption} className="w-full h-auto object-cover group-hover:scale-105 transition-transform duration-500" loading="lazy"/>
              {it.caption && (
                <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 to-transparent text-xs text-white opacity-0 group-hover:opacity-100 transition-opacity">
                  {it.caption}
                </div>
              )}
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}
