'use client'
import { useEffect, useState } from 'react'
import { Star, User } from 'lucide-react'

export default function ReviewsSection() {
  const [reviews, setReviews] = useState([])
  useEffect(() => {
    fetch('/api/reviews', { cache: 'no-store' }).then(r => r.ok ? r.json() : {reviews:[]}).then(j => setReviews(j.reviews || []))
  }, [])
  if (reviews.length === 0) return null
  const avg = (reviews.reduce((s, r) => s + (r.rating || 0), 0) / reviews.length).toFixed(1)
  return (
    <section id="reviews" className="py-20 px-5 relative">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-10">
          <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Loved by customers</div>
          <h2 className="mt-2 text-4xl md:text-5xl font-semibold nz-text-gradient">{avg} ★ average · {reviews.length} review{reviews.length!==1?'s':''}</h2>
        </div>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reviews.map(r => (
            <div key={r.id} className="nz-card p-5">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-full flex items-center justify-center" style={{background:'linear-gradient(135deg,#7A1028,#A52443)'}}>
                  <User className="w-4 h-4 text-black"/>
                </div>
                <div>
                  <div className="text-sm font-semibold">{r.customerName || 'Customer'}</div>
                  <div className="flex items-center gap-0.5 text-[#A52443]">
                    {[1,2,3,4,5].map(i => <Star key={i} className={`w-3 h-3 ${i <= r.rating ? 'fill-current' : 'opacity-25'}`}/>)}
                  </div>
                </div>
              </div>
              {r.imageDataUrl && <img src={r.imageDataUrl} alt="" className="w-full h-40 object-cover rounded-lg mb-3"/>}
              <p className="text-sm text-white/80 leading-relaxed">{r.text}</p>
              <div className="text-[10px] text-white/40 mt-2">{new Date(r.createdAt).toLocaleDateString()}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
