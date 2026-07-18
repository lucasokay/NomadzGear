'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'

/**
 * Horizontal auto-scrolling marquee showcase for customer designs.
 * - Right-to-left infinite loop via duplicated track (no visible jump)
 * - Pauses on hover
 * - Uniform card sizes, rounded corners, lazy-loaded images
 * - Fully responsive
 */
export default function RecentWork() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    fetch('/api/gallery').then(r => r.json()).then(j => {
      setItems(Array.isArray(j.items) ? j.items : (Array.isArray(j.gallery) ? j.gallery : []))
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [])
  if (loading || items.length === 0) return null
  // Duplicate track for seamless loop
  const track = [...items, ...items]
  return (
    <section className="relative py-16 md:py-20 overflow-hidden">
      <div className="max-w-7xl mx-auto px-5 mb-8 flex items-end justify-between flex-wrap gap-6">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Recent Work</div>
          <h2 className="mt-3 nz-display text-white text-4xl md:text-5xl leading-[0.9]">MADE IN ST. LOUIS<span className="text-[#A52443]">.</span></h2>
          <p className="text-[#B7B7B7] mt-2 text-sm">A snapshot of custom orders we've delivered.</p>
        </div>
        <Link href="/studio" className="nz-ghost-btn px-5 py-2.5 rounded-full text-sm inline-flex items-center gap-2">Make yours <ArrowRight className="w-4 h-4"/></Link>
      </div>

      <div className="nz-recent-marquee relative w-full">
        <div className="nz-recent-track flex gap-4 md:gap-5 w-max will-change-transform">
          {track.map((it, i) => (
            <div key={`${it.id}-${i}`}
              className="relative flex-shrink-0 w-[220px] h-[220px] sm:w-[260px] sm:h-[260px] md:w-[300px] md:h-[300px] rounded-2xl overflow-hidden border border-white/10 bg-[#0D0D0D] group">
              <img
                src={it.imageUrl}
                alt={it.caption || 'Custom design'}
                loading="lazy"
                decoding="async"
                className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity" style={{background:'linear-gradient(180deg, transparent 55%, rgba(0,0,0,0.85) 100%)'}}/>
              {it.caption && (
                <div className="absolute inset-x-0 bottom-0 p-3 text-xs text-white opacity-0 group-hover:opacity-100 transition-opacity truncate">
                  {it.caption}
                </div>
              )}
            </div>
          ))}
        </div>
        {/* Fade edges */}
        <div className="absolute left-0 top-0 bottom-0 w-16 md:w-24 pointer-events-none z-10" style={{background:'linear-gradient(90deg, #030303 0%, transparent 100%)'}}/>
        <div className="absolute right-0 top-0 bottom-0 w-16 md:w-24 pointer-events-none z-10" style={{background:'linear-gradient(270deg, #030303 0%, transparent 100%)'}}/>
      </div>

      <style jsx>{`
        .nz-recent-marquee:hover .nz-recent-track {
          animation-play-state: paused;
        }
        .nz-recent-track {
          animation: nz-marquee 45s linear infinite;
        }
        @keyframes nz-marquee {
          0%   { transform: translate3d(0, 0, 0); }
          100% { transform: translate3d(-50%, 0, 0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .nz-recent-track { animation: none; }
        }
      `}</style>
    </section>
  )
}
