'use client'
import { useEffect, useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react'

function UnsubscribeInner() {
  const params = useSearchParams()
  const [state, setState] = useState({ loading: true })

  useEffect(() => {
    const token = params.get('token')
    if (!token) { setState({ loading: false, error: 'Missing unsubscribe link.' }); return }
    fetch(`/api/unsubscribe?token=${encodeURIComponent(token)}`)
      .then(r => r.json())
      .then(j => {
        if (j.ok) setState({ loading: false, email: j.email })
        else setState({ loading: false, error: j.error || 'This unsubscribe link is invalid or has expired.' })
      })
      .catch(() => setState({ loading: false, error: 'Something went wrong. Please try again.' }))
  }, [params])

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white flex items-center justify-center px-6">
      <div className="max-w-md w-full nz-card p-8 text-center">
        {state.loading ? (
          <><Loader2 className="w-8 h-8 animate-spin mx-auto text-[#A52443] mb-4"/><div className="text-sm text-white/70">Unsubscribing…</div></>
        ) : state.error ? (
          <><AlertCircle className="w-10 h-10 mx-auto text-red-400 mb-4"/><div className="text-lg font-semibold mb-2">Unable to unsubscribe</div><div className="text-sm text-white/70">{state.error}</div></>
        ) : (
          <><CheckCircle2 className="w-10 h-10 mx-auto text-emerald-400 mb-4"/><div className="text-lg font-semibold mb-2">You’re unsubscribed</div><div className="text-sm text-white/70"><b>{state.email}</b> will no longer receive marketing emails from Nomadz Gear. You’ll still get transactional emails about your orders.</div><a href="/" className="inline-block mt-6 text-xs text-[#A52443] underline">Return to nomadzgear.com</a></>
        )}
      </div>
    </div>
  )
}

export default function UnsubscribePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0a0a0a] text-white flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#A52443]"/></div>}>
      <UnsubscribeInner/>
    </Suspense>
  )
}
export const dynamic = 'force-dynamic'
