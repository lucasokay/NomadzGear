'use client'
import { useEffect, useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Check, Loader2, AlertCircle } from 'lucide-react'
import NzNav from '@/components/nz/nav'

function QuotePaidInner() {
  const params = useSearchParams()
  const sid = params.get('session_id')
  const [state, setState] = useState({ loading: true, paid: false, code: '', total: 0, error: '' })

  useEffect(() => {
    if (!sid) { setState({ loading: false, paid: false, code: '', total: 0, error: 'Missing session id' }); return }
    ;(async () => {
      try {
        const r = await fetch(`/api/quote/verify?session_id=${encodeURIComponent(sid)}`)
        const j = await r.json()
        if (!r.ok) throw new Error(j.error || 'Verification failed')
        setState({ loading: false, paid: !!j.paid, code: j.quoteCode || '', total: Number(j.total || 0), error: '' })
      } catch (e) {
        setState({ loading: false, paid: false, code: '', total: 0, error: e.message })
      }
    })()
  }, [sid])

  return (
    <div className="min-h-screen nz-ambient">
      <NzNav />
      <div className="pt-32 pb-16 max-w-lg mx-auto px-5">
        <div className="nz-card p-8 text-center relative overflow-hidden">
          <div className="nz-orb" style={{ width: 240, height: 240, background: '#7A1028', opacity: 0.35, top: -80, right: -60 }}/>
          <div className="relative">
            {state.loading ? (
              <>
                <Loader2 className="w-10 h-10 mx-auto animate-spin text-[#A52443]"/>
                <div className="mt-4 text-white/70">Verifying your payment…</div>
              </>
            ) : state.paid ? (
              <>
                <div className="mx-auto w-16 h-16 rounded-2xl flex items-center justify-center mb-4" style={{ background: 'linear-gradient(135deg,#7A1028,#A52443)' }}>
                  <Check className="w-8 h-8 text-white"/>
                </div>
                <div className="text-3xl font-semibold nz-text-gradient">Payment received!</div>
                <div className="text-white/60 text-sm mt-2">Thanks — we&apos;re on it. You&apos;ll get an email as soon as production starts.</div>
                <div className="mt-5 nz-glass rounded-xl p-4">
                  <div className="text-xs uppercase tracking-widest text-white/50">Quote number</div>
                  <div className="text-3xl font-semibold nz-orange-text mt-1">{state.code}</div>
                  {state.total > 0 && <div className="text-white/60 text-sm mt-1">Paid ${state.total.toFixed(2)}</div>}
                </div>
                <Link href="/" className="mt-6 inline-block nz-orange-btn px-6 py-2.5 rounded-full text-sm">Back to home</Link>
              </>
            ) : (
              <>
                <AlertCircle className="w-10 h-10 mx-auto text-amber-400"/>
                <div className="mt-4 text-lg font-semibold text-white">Payment not confirmed yet</div>
                <div className="text-white/60 text-sm mt-2">{state.error || 'If you were charged, please refresh this page in a minute.'}</div>
                <Link href="/" className="mt-6 inline-block nz-ghost-btn px-6 py-2.5 rounded-full text-sm">Back to home</Link>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default function QuotePaidPage() {
  return (
    <Suspense fallback={<div className="min-h-screen nz-ambient"><NzNav/></div>}>
      <QuotePaidInner/>
    </Suspense>
  )
}
