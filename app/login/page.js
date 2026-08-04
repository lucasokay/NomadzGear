'use client'
import { useState, Suspense } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { motion } from 'framer-motion'
import { Mail, Lock, Loader2, ArrowRight, LogIn, Eye, EyeOff } from 'lucide-react'
import NzNav from '@/components/nz/nav'
import { setCustomerCache } from '@/lib/customer'

function LoginForm() {
  const router = useRouter()
  const params = useSearchParams()
  const next = params.get('next') || '/account'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const submit = async (e) => {
    e.preventDefault()
    setError(null); setLoading(true)
    try {
      const r = await fetch('/api/auth/login', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ email: email.trim().toLowerCase(), password })
      })
      const j = await r.json()
      if (r.ok) {
        // Immediately hydrate the shared customer cache so Nav bar and other
        // useCustomer() consumers switch to the signed-in state without a
        // full page reload. Then push + refresh RSC data.
        if (j.customer) setCustomerCache(j.customer)
        router.push(next); router.refresh()
      }
      else setError(j.error || 'Login failed.')
    } catch { setError('Network error, please try again.') }
    setLoading(false)
  }

  return (
    <div className="min-h-screen nz-ambient">
      <NzNav />
      <div className="pt-28 pb-16 max-w-md mx-auto px-5">
        <motion.div initial={{opacity:0, y:8}} animate={{opacity:1, y:0}} className="nz-card p-8 relative overflow-hidden">
          <div className="absolute -top-24 -right-24 w-64 h-64 rounded-full" style={{background:'radial-gradient(circle,#7A102855,transparent 70%)'}}/>
          <div className="relative">
            <div className="mx-auto w-12 h-12 rounded-2xl flex items-center justify-center mb-4" style={{background:'linear-gradient(135deg,#7A1028,#A52443)'}}>
              <LogIn className="w-6 h-6 text-black"/>
            </div>
            <div className="text-xs uppercase tracking-[0.2em] text-[#A52443] text-center">Welcome back</div>
            <h1 className="mt-1 text-3xl font-semibold nz-text-gradient text-center">Sign in</h1>
            <p className="text-white/60 text-sm mt-2 text-center">Access your custom quotes, orders and saved designs.</p>

            <form onSubmit={submit} className="mt-7 space-y-3">
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
                <input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" className="w-full pl-10 bg-white/5 border border-white/10 rounded-lg px-3 py-3 text-sm outline-none focus:border-[#A52443]"/>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
                <input type={showPw ? 'text' : 'password'} required autoComplete="current-password" minLength={6} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Password" className="w-full pl-10 pr-10 bg-white/5 border border-white/10 rounded-lg px-3 py-3 text-sm outline-none focus:border-[#A52443]"/>
                <button type="button" onClick={()=>setShowPw(s=>!s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white" aria-label={showPw ? 'Hide password' : 'Show password'}>
                  {showPw ? <EyeOff className="w-4 h-4"/> : <Eye className="w-4 h-4"/>}
                </button>
              </div>
              <div className="flex justify-end -mt-1">
                <Link href="/forgot-password" className="text-xs text-[#A52443] hover:underline">Forgot password?</Link>
              </div>
              {error && <div className="text-sm text-red-400">{error}</div>}
              <button type="submit" disabled={loading} className="nz-orange-btn w-full py-3 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium">
                {loading ? <><Loader2 className="w-4 h-4 animate-spin"/>Signing in…</> : <>Sign in <ArrowRight className="w-4 h-4"/></>}
              </button>
            </form>

            <div className="mt-6 text-sm text-white/60 text-center">
              New here?{' '}
              <Link href={`/register${next !== '/account' ? `?next=${encodeURIComponent(next)}` : ''}`} className="text-[#A52443] hover:underline">Create an account</Link>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (<Suspense fallback={<div className="min-h-screen nz-ambient"/>}><LoginForm /></Suspense>)
}
