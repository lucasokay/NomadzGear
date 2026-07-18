'use client'
import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Mail, Loader2, Check } from 'lucide-react'

export default function HoodieWaitlistModal({ open, onOpenChange }) {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState('idle') // idle | loading | success | error
  const [message, setMessage] = useState('')

  const reset = () => { setEmail(''); setStatus('idle'); setMessage('') }
  const handleClose = (v) => { if (!v) reset(); onOpenChange?.(v) }

  async function submit(e) {
    e.preventDefault()
    setStatus('loading'); setMessage('')
    try {
      const res = await fetch('/api/hoodie-waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, source: 'homepage' })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Something went wrong')
      setStatus('success')
      setMessage(data.message || "You're on the list!")
    } catch (err) {
      setStatus('error')
      setMessage(err.message || 'Could not save your email. Try again.')
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="bg-[#0D0D0D] border border-[rgba(122,16,40,0.55)] text-white sm:max-w-md">
        <DialogHeader>
          <div className="inline-flex w-11 h-11 items-center justify-center rounded-full mb-2" style={{background:'linear-gradient(135deg,#7A1028,#A52443)'}}>
            <Mail className="w-5 h-5 text-white"/>
          </div>
          <DialogTitle className="text-2xl nz-display tracking-wide">GET NOTIFIED</DialogTitle>
          <DialogDescription className="text-white/70">
            Premium heavyweight hoodies are coming soon. Drop your email and we'll let you know the moment they launch — no spam, ever.
          </DialogDescription>
        </DialogHeader>

        {status === 'success' ? (
          <div className="py-6 flex flex-col items-center text-center gap-3">
            <div className="w-14 h-14 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <Check className="w-7 h-7 text-emerald-400"/>
            </div>
            <div className="text-lg font-medium">{message}</div>
            <button onClick={() => handleClose(false)} className="nz-primary-btn px-5 py-2 rounded-full text-sm mt-2">Done</button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <label className="block">
              <span className="text-xs uppercase tracking-widest text-white/60">Email address</span>
              <input
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                disabled={status === 'loading'}
                className="mt-1 w-full bg-black/50 border border-white/15 focus:border-[#A52443] rounded-lg px-3 py-2.5 text-sm outline-none disabled:opacity-60"
              />
            </label>
            {status === 'error' && (
              <div className="text-xs text-red-400">{message}</div>
            )}
            <DialogFooter className="gap-2 sm:gap-2">
              <button type="button" onClick={() => handleClose(false)} className="nz-ghost-btn px-4 py-2 rounded-full text-sm">Cancel</button>
              <button type="submit" disabled={status === 'loading' || !email} className="nz-primary-btn px-5 py-2 rounded-full text-sm inline-flex items-center gap-2">
                {status === 'loading' ? (<><Loader2 className="w-4 h-4 animate-spin"/> Submitting…</>) : 'Notify Me'}
              </button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
