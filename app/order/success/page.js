import Link from 'next/link'
import { Check, ArrowRight } from 'lucide-react'
import NzNav from '@/components/nz/nav'

async function fetchSession(sessionId) {
  try {
    const r = await fetch(`${process.env.NEXT_PUBLIC_BASE_URL}/api/checkout/stripe/verify?session_id=${sessionId}`, { cache: 'no-store' })
    if (!r.ok) return null
    return await r.json()
  } catch { return null }
}

export default async function OrderSuccess({ searchParams }) {
  const params = await searchParams
  const sessionId = params?.session_id
  const info = sessionId ? await fetchSession(sessionId) : null

  return (
    <div className="min-h-screen nz-ambient">
      <NzNav />
      <div className="pt-32 pb-16 max-w-lg mx-auto px-5">
        <div className="nz-card p-8 text-center relative overflow-hidden">
          <div className="nz-orb" style={{width:260,height:260,background:'#ff6b1a',opacity:0.35,top:-80,right:-80}}/>
          <div className="relative">
            <div className="mx-auto w-14 h-14 rounded-2xl flex items-center justify-center mb-4" style={{background:'linear-gradient(135deg,#ff6b1a,#ff8b3d)'}}>
              <Check className="w-7 h-7 text-black"/>
            </div>
            <h1 className="text-3xl font-semibold nz-text-gradient">Payment successful!</h1>
            <p className="text-white/60 text-sm mt-2">Thanks — we've received your payment and started your order.</p>
            {info?.orderCode && (
              <div className="mt-5 nz-glass rounded-xl p-4"><div className="text-xs uppercase tracking-widest text-white/50">Order number</div><div className="text-3xl font-semibold nz-orange-text mt-1">{info.orderCode}</div></div>
            )}
            {info?.total && (<div className="text-white/50 text-xs mt-3">Total charged: ${Number(info.total).toFixed(2)}</div>)}
            <div className="mt-6 flex gap-2">
              <Link href="/" className="nz-orange-btn flex-1 py-2.5 rounded-full text-sm text-center inline-flex items-center justify-center gap-2">Back to home <ArrowRight className="w-4 h-4"/></Link>
              <Link href="/studio" className="nz-ghost-btn flex-1 py-2.5 rounded-full text-sm text-center">Design more</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
