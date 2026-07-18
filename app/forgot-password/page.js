'use client'
import { useState } from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { Mail, Loader2, ArrowRight, KeyRound, Check } from 'lucide-react'
import NzNav from '@/components/nz/nav'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      await fetch('/api/auth/forgot-password', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ email: email.trim().toLowerCase() })
      })
      // Always show the same generic success message to avoid email enumeration
      setSent(true)
    } catch {
      setSent(true)
    }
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
            <div className="text-xs uppercase tracking-[0.2em] text-[#A52443] text-center">Password reset</div>
            <h1 className="mt-1 text-3xl font-semibold nz-text-gradient text-center">Forgot your password?</h1>
            {!sent ? (
              <>
                <p className="text-white/60 text-sm mt-2 text-center">Enter your email and we’ll send you a secure reset link.</p>
                <form onSubmit={submit} className="mt-6 space-y-3">
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
                    <input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" className="w-full pl-10 bg-white/5 border border-white/10 rounded-lg px-3 py-3 text-sm outline-none focus:border-[#A52443]"/>
                  </div>
                  <button type="submit" disabled={loading || !email} className="nz-orange-btn w-full py-3 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium">
                    {loading ? <><Loader2 className="w-4 h-4 animate-spin"/>Sending…</> : <>Send reset link <ArrowRight className="w-4 h-4"/></>}
                  </button>
                </form>
              </>
            ) : (
              <div className="mt-6 text-center">
                <div className="mx-auto w-12 h-12 rounded-full flex items-center justify-center bg-teal-500/15 border border-teal-500/40 mb-3"><Check className="w-6 h-6 text-teal-300"/></div>
                <div className="text-white/90 font-medium">Check your inbox.</div>
                <div className="text-white/60 text-sm mt-1">If an account exists for <b>{email}</b>, we just emailed you a secure reset link. It expires in <b>1 hour</b>.</div>
                <div className="text-white/40 text-xs mt-3">Didn’t get it? Check spam, or wait a minute and try again.</div>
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
