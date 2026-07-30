'use client'
import { useState } from 'react'
import { MapPin, Phone, Mail, Clock, Instagram, Send, Loader2, Check, MessageCircle, Truck } from 'lucide-react'
import { motion } from 'framer-motion'
import NzNav from '@/components/nz/nav'
import Link from 'next/link'

export default function ContactPage() {
  const [form, setForm] = useState({ name: '', email: '', phone: '', subject: 'General', message: '' })
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [err, setErr] = useState(null)

  const submit = async (e) => {
    e.preventDefault(); setErr(null); setSending(true)
    try {
      const sessionId = (typeof window!=='undefined' && localStorage.getItem('nz_chat_session')) || `contact-${Date.now()}`
      const message = `[Contact Form · ${form.subject}]\nName: ${form.name}\nEmail: ${form.email}\nPhone: ${form.phone || '—'}\n\n${form.message}`
      const r = await fetch('/api/chat', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ sessionId, message, customerEmail: form.email, customerName: form.name }) })
      if (r.ok) {
        // Backend may resolve to an existing conversation for this email — persist the resolved sid
        try { const j = await r.json(); if (j.sessionId) localStorage.setItem('nz_chat_session', j.sessionId) } catch { /* ignore */ }
        setSent(true); setForm({ name:'', email:'', phone:'', subject:'General', message:'' })
      }
      else setErr('Could not send — try again or DM us on Instagram.')
    } catch { setErr('Network error') }
    setSending(false)
  }

  return (
    <div className="min-h-screen nz-ambient">
      <NzNav/>
      <div className="pt-28 pb-16 max-w-6xl mx-auto px-5">
        <div className="mb-10 max-w-2xl">
          <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Contact</div>
          <h1 className="mt-1 text-4xl md:text-5xl font-semibold nz-text-gradient">Let’s make something premium.</h1>
          <p className="text-white/60 mt-3">Questions, custom bulk orders, or artwork prep help — we’re a small team in St. Louis and we get back fast.</p>
        </div>

        <div className="grid lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 nz-card p-6">
            <form onSubmit={submit} className="grid sm:grid-cols-2 gap-3">
              <input required placeholder="Full name" value={form.name} onChange={e=>setForm({...form, name:e.target.value})} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
              <input required type="email" placeholder="Email" value={form.email} onChange={e=>setForm({...form, email:e.target.value})} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
              <input placeholder="Phone (optional)" value={form.phone} onChange={e=>setForm({...form, phone:e.target.value})} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
              <select value={form.subject} onChange={e=>setForm({...form, subject:e.target.value})} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]">
                {['General','Bulk quote','DTF printing help','Order status','Refund / issue','Partnership'].map(s=>(<option key={s}>{s}</option>))}
              </select>
              <textarea required rows={6} placeholder="Tell us what you\u2019re making — quantity, product, deadline, and any inspiration." value={form.message} onChange={e=>setForm({...form, message:e.target.value})} className="sm:col-span-2 bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
              <div className="sm:col-span-2 flex items-center justify-between gap-2">
                <div className="text-xs text-white/40">Or open the live chat in the corner — our AI answers 24/7.</div>
                <button type="submit" disabled={sending || sent} className="nz-orange-btn px-6 py-2.5 rounded-full text-sm inline-flex items-center gap-2">
                  {sent ? <><Check className="w-4 h-4"/>Sent</> : sending ? <><Loader2 className="w-4 h-4 animate-spin"/>Sending…</> : <><Send className="w-4 h-4"/>Send message</>}
                </button>
              </div>
              {err && <div className="sm:col-span-2 text-sm text-red-400">{err}</div>}
              {sent && <div className="sm:col-span-2 nz-glass rounded-xl p-3 text-sm text-emerald-300">Message received! We’ll reply to your email within a few hours.</div>}
            </form>
          </div>

          <div className="space-y-4">
            <div className="nz-card p-5">
              <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Local shop</div>
              <div className="space-y-2.5 text-sm">
                <div className="flex items-center gap-2"><MapPin className="w-4 h-4 text-[#A52443]"/>St. Louis, Missouri</div>
                <div className="flex items-center gap-2"><Truck className="w-4 h-4 text-[#A52443]"/>Free local pickup available</div>
                <div className="flex items-center gap-2"><Clock className="w-4 h-4 text-[#A52443]"/>Mon–Fri · 9 AM – 6 PM CT</div>
              </div>
            </div>
            <div className="nz-card p-5">
              <div className="text-xs uppercase tracking-widest text-white/50 mb-3">Reach us</div>
              <div className="space-y-2.5 text-sm">
                <a href="mailto:ashley@nomadzgear.com" className="flex items-center gap-2 hover:text-[#A52443]"><Mail className="w-4 h-4 text-[#A52443]"/>ashley@nomadzgear.com</a>
                <a href="https://instagram.com/stlmadeco" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 hover:text-[#A52443]"><Instagram className="w-4 h-4 text-[#A52443]"/>@stlmadeco</a>
                <div className="flex items-center gap-2"><MessageCircle className="w-4 h-4 text-[#A52443]"/>Live chat, bottom right</div>
              </div>
            </div>
            <Link href="/studio" className="nz-orange-btn block text-center py-3 rounded-2xl text-sm">Start a custom quote →</Link>
          </div>
        </div>
      </div>
    </div>
  )
}
