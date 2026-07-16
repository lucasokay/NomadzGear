'use client'
import { useState, Suspense } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { motion } from 'framer-motion'
import { Mail, Lock, User, Loader2, ArrowRight, UserPlus } from 'lucide-react'
import NzNav from '@/components/nz/nav'

function RegisterForm() {
  const router = useRouter()
  const params = useSearchParams()
  const next = params.get('next') || '/account'
  const [form, setForm] = useState({ name: '', email: '', password: '', phone: '' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const submit = async (e) => {
    e.preventDefault()
    if (form.password.length < 6) { setError('Password must be at least 6 characters.'); return }
    setError(null); setLoading(true)
    try {
      const r = await fetch('/api/auth/register', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ ...form, email: form.email.trim().toLowerCase() })
      })
      const j = await r.json()
      if (r.ok) { router.push(next); router.refresh() }
      else setError(j.error || 'Registration failed.')
    } catch { setError('Network error, please try again.') }
    setLoading(false)
  }

  return (
    <div className="min-h-screen nz-ambient">
      <NzNav />
      <div className="pt-28 pb-16 max-w-md mx-auto px-5">
        <motion.div initial={{opacity:0, y:8}} animate={{opacity:1, y:0}} className="nz-card p-8 relative overflow-hidden">
          <div className="absolute -top-24 -right-24 w-64 h-64 rounded-full" style={{background:'radial-gradient(circle,#ff6b1a55,transparent 70%)'}}/>
          <div className="relative">
            <div className="mx-auto w-12 h-12 rounded-2xl flex items-center justify-center mb-4" style={{background:'linear-gradient(135deg,#ff6b1a,#ff8b3d)'}}>
              <UserPlus className="w-6 h-6 text-black"/>
            </div>
            <div className="text-xs uppercase tracking-[0.2em] text-[#ff8b3d] text-center">Join Nomadz</div>
            <h1 className="mt-1 text-3xl font-semibold nz-text-gradient text-center">Create account</h1>
            <p className="text-white/60 text-sm mt-2 text-center">Save designs, track orders, and get custom quotes.</p>

            <form onSubmit={submit} className="mt-7 space-y-3">
              <div className="relative">
                <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
                <input required autoComplete="name" value={form.name} onChange={e=>setForm({...form, name:e.target.value})} placeholder="Full name" className="w-full pl-10 bg-white/5 border border-white/10 rounded-lg px-3 py-3 text-sm outline-none focus:border-[#ff8b3d]"/>
              </div>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
                <input type="email" required autoComplete="email" value={form.email} onChange={e=>setForm({...form, email:e.target.value})} placeholder="you@example.com" className="w-full pl-10 bg-white/5 border border-white/10 rounded-lg px-3 py-3 text-sm outline-none focus:border-[#ff8b3d]"/>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
                <input type="password" required autoComplete="new-password" minLength={6} value={form.password} onChange={e=>setForm({...form, password:e.target.value})} placeholder="Password (min 6 chars)" className="w-full pl-10 bg-white/5 border border-white/10 rounded-lg px-3 py-3 text-sm outline-none focus:border-[#ff8b3d]"/>
              </div>
              <input type="tel" autoComplete="tel" value={form.phone} onChange={e=>setForm({...form, phone:e.target.value})} placeholder="Phone (optional)" className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-3 text-sm outline-none focus:border-[#ff8b3d]"/>
              {error && <div className="text-sm text-red-400">{error}</div>}
              <button type="submit" disabled={loading} className="nz-orange-btn w-full py-3 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium">
                {loading ? <><Loader2 className="w-4 h-4 animate-spin"/>Creating…</> : <>Create account <ArrowRight className="w-4 h-4"/></>}
              </button>
            </form>

            <div className="mt-6 text-sm text-white/60 text-center">
              Already have an account?{' '}
              <Link href={`/login${next !== '/account' ? `?next=${encodeURIComponent(next)}` : ''}`} className="text-[#ff8b3d] hover:underline">Sign in</Link>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  )
}

export default function RegisterPage() {
  return (<Suspense fallback={<div className="min-h-screen nz-ambient"/>}><RegisterForm /></Suspense>)
}
