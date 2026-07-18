'use client'
import { useState, use } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { Lock, Loader2, ArrowRight, KeyRound, Eye, EyeOff, Check } from 'lucide-react'
import NzNav from '@/components/nz/nav'

export default function ResetPasswordPage({ params }) {
  const router = useRouter()
  const { token } = use(params)
  const [password, setPassword] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return }
    if (password !== confirmPw) { setError('Passwords do not match.'); return }
    setError(null); setLoading(true)
    try {
      const r = await fetch('/api/auth/reset-password', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ token, password })
      })
      const j = await r.json()
      if (r.ok) { setDone(true); setTimeout(()=>router.push('/login'), 2500) }
      else setError(j.error || 'Reset failed. The link may be invalid or expired.')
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
              <KeyRound className="w-6 h-6 text-black"/>
            </div>
            <div className="text-xs uppercase tracking-[0.2em] text-[#A52443] text-center">Set a new password</div>
            <h1 className="mt-1 text-3xl font-semibold nz-text-gradient text-center">Reset password</h1>
            {!done ? (
              <>
                <p className="text-white/60 text-sm mt-2 text-center">Pick a strong password you’ll remember. Min 6 characters.</p>
                <form onSubmit={submit} className="mt-6 space-y-3">
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
                    <input type={showPw ? 'text' : 'password'} required minLength={6} value={password} onChange={e=>setPassword(e.target.value)} placeholder="New password" className="w-full pl-10 pr-10 bg-white/5 border border-white/10 rounded-lg px-3 py-3 text-sm outline-none focus:border-[#A52443]"/>
                    <button type="button" onClick={()=>setShowPw(s=>!s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white" aria-label={showPw ? 'Hide password' : 'Show password'}>
                      {showPw ? <EyeOff className="w-4 h-4"/> : <Eye className="w-4 h-4"/>}
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
                    <input type={showPw ? 'text' : 'password'} required minLength={6} value={confirmPw} onChange={e=>setConfirmPw(e.target.value)} placeholder="Confirm password" className="w-full pl-10 bg-white/5 border border-white/10 rounded-lg px-3 py-3 text-sm outline-none focus:border-[#A52443]"/>
                  </div>
                  {error && <div className="text-sm text-red-400">{error}</div>}
                  <button type="submit" disabled={loading} className="nz-orange-btn w-full py-3 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium">
                    {loading ? <><Loader2 className="w-4 h-4 animate-spin"/>Updating…</> : <>Update password <ArrowRight className="w-4 h-4"/></>}
                  </button>
                </form>
              </>
            ) : (
              <div className="mt-6 text-center">
                <div className="mx-auto w-12 h-12 rounded-full flex items-center justify-center bg-teal-500/15 border border-teal-500/40 mb-3"><Check className="w-6 h-6 text-teal-300"/></div>
                <div className="text-white/90 font-medium">Password updated.</div>
                <div className="text-white/60 text-sm mt-1">Redirecting you to sign in…</div>
              </div>
            )}
            <div className="mt-6 text-sm text-white/60 text-center">
              <Link href="/login" className="text-[#A52443] hover:underline">← Back to sign in</Link>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  )
}
