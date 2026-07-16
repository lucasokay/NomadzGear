'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Lock, Loader2, ShieldCheck } from 'lucide-react'
import Link from 'next/link'

export default function AdminLoginPage() {
  const [u, setU] = useState('')
  const [p, setP] = useState('')
  const [err, setErr] = useState(null)
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  const submit = async (e) => {
    e.preventDefault(); setErr(null); setLoading(true)
    try {
      const r = await fetch('/api/admin/login', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ username: u, password: p }) })
      const j = await r.json()
      if (!r.ok) { setErr(j.error || 'Login failed'); setLoading(false); return }
      router.replace('/admin/dashboard')
      router.refresh()
    } catch (e) { setErr('Network error'); setLoading(false) }
  }

  return (
    <div className="min-h-screen nz-ambient flex items-center justify-center p-5">
      <div className="nz-orb" style={{width:520,height:520,background:'#ff6b1a',opacity:0.25,top:'-10%',left:'-10%'}}/>
      <div className="nz-orb" style={{width:400,height:400,background:'#ff8b3d',opacity:0.18,bottom:'-10%',right:'-10%'}}/>
      <div className="nz-card p-8 max-w-md w-full relative z-10">
        <div className="flex items-center gap-3 mb-6">
          <img src="/brand/nomadz-logo.png" alt="" className="h-11 w-11" style={{filter:'drop-shadow(0 4px 14px rgba(255,107,26,0.6))'}}/>
          <div>
            <div className="font-semibold text-lg leading-tight">Nomadz Gear</div>
            <div className="text-[11px] uppercase tracking-widest text-[#ff8b3d]">Admin Console</div>
          </div>
        </div>
        <h1 className="text-2xl font-semibold nz-text-gradient">Sign in</h1>
        <p className="text-white/60 text-sm mt-1">Restricted area — authorized personnel only.</p>
        <form onSubmit={submit} className="mt-6 space-y-3">
          <div>
            <label className="text-[11px] uppercase tracking-widest text-white/50">Username</label>
            <input value={u} onChange={e=>setU(e.target.value)} required className="mt-1 w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#ff8b3d]"/>
          </div>
          <div>
            <label className="text-[11px] uppercase tracking-widest text-white/50">Password</label>
            <input value={p} onChange={e=>setP(e.target.value)} type="password" required className="mt-1 w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#ff8b3d]"/>
          </div>
          {err && <div className="text-sm text-red-400">{err}</div>}
          <button disabled={loading} type="submit" className="nz-orange-btn w-full py-3 rounded-full inline-flex items-center justify-center gap-2">
            {loading ? <><Loader2 className="w-4 h-4 animate-spin"/>Signing in…</> : <><Lock className="w-4 h-4"/>Sign in</>}
          </button>
        </form>
        <div className="mt-5 pt-5 border-t border-white/5 flex items-center justify-between text-[11px] text-white/40">
          <span className="inline-flex items-center gap-1"><ShieldCheck className="w-3 h-3"/> Secure session</span>
          <Link href="/" className="hover:text-white/70">← Back to site</Link>
        </div>
      </div>
    </div>
  )
}
