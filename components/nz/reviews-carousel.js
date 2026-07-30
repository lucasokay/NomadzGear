'use client'
import { useEffect, useRef, useState } from 'react'
import { Star, Quote } from 'lucide-react'

export default function ReviewsCarousel() {
  const [reviews, setReviews] = useState([])
  const [loading, setLoading] = useState(true)
  const trackRef = useRef(null)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    let alive = true
    fetch('/api/reviews', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : { reviews: [] })
      .then(j => { if (alive) { setReviews(j.reviews || []); setLoading(false) } })
      .catch(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [])

  // Auto-scroll via requestAnimationFrame — pauses on hover, loops seamlessly.
  useEffect(() => {
    const track = trackRef.current
    if (!track || reviews.length === 0) return
    let rafId
    let lastTs = 0
    const SPEED = 32 // px per second
    const step = (ts) => {
      if (!paused) {
        const dt = lastTs ? (ts - lastTs) / 1000 : 0
        track.scrollLeft += SPEED * dt
        // Seamless loop: once past the first half, snap back by the half width
        const half = track.scrollWidth / 2
        if (track.scrollLeft >= half) track.scrollLeft -= half
      }
      lastTs = ts
      rafId = requestAnimationFrame(step)
    }
    rafId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafId)
  }, [reviews, paused])

  if (loading || reviews.length === 0) return null

  // Duplicate the array for a seamless loop.
  const looped = [...reviews, ...reviews]

  return (
    <section className="py-16 md:py-24 border-t border-white/5">
      <div className="max-w-6xl mx-auto px-4 mb-8 text-center">
        <div className="text-xs uppercase tracking-[0.28em] text-[#A52443]">Reviews</div>
        <h2 className="mt-2 text-3xl md:text-5xl font-semibold nz-text-gradient">Loved by our customers</h2>
        <p className="text-white/60 text-sm mt-2 max-w-lg mx-auto">Real reviews from real St. Louis makers, gift-givers, and shop owners.</p>
      </div>

      <div
        ref={trackRef}
        onMouseEnter={()=>setPaused(true)}
        onMouseLeave={()=>setPaused(false)}
        onTouchStart={()=>setPaused(true)}
        onTouchEnd={()=>setPaused(false)}
        className="flex gap-4 md:gap-6 overflow-x-scroll scroll-smooth px-4 nz-hide-scrollbar"
        style={{ scrollBehavior: 'auto', scrollbarWidth: 'none', msOverflowStyle: 'none' }}
      >
        {looped.map((r, i) => (
          <div key={`${r.id}-${i}`} className="shrink-0 w-[280px] md:w-[340px] nz-card p-5 md:p-6 relative overflow-hidden">
            <Quote className="w-8 h-8 absolute top-3 right-3 text-[#7A1028]/25"/>
            <div className="flex items-center gap-0.5 text-[#A52443] mb-3">
              {[1,2,3,4,5].map(s => (
                <Star key={s} className={`w-4 h-4 ${s <= r.rating ? 'fill-current' : 'opacity-20'}`}/>
              ))}
            </div>
            <p className="text-sm md:text-base text-white/90 leading-relaxed line-clamp-5 min-h-[100px]">&ldquo;{r.text}&rdquo;</p>
            {r.imageDataUrl && (
              <img src={r.imageDataUrl} alt="" className="mt-3 w-full h-32 object-cover rounded-lg opacity-80"/>
            )}
            <div className="flex items-center justify-between mt-4 pt-3 border-t border-white/5">
              <div className="font-medium text-xs">{r.customerName || 'Customer'}</div>
              {r.orderCode && <div className="text-[10px] text-white/40">Order {r.orderCode}</div>}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
