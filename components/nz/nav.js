'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Menu, X } from 'lucide-react'

export default function NzNav() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', onScroll); onScroll()
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  const links = [
    { href: '/', label: 'Home' },
    { href: '/studio', label: 'Designer Studio' },
    { href: '/#products', label: 'Shop' },
    { href: '/#how', label: 'How It Works' },
    { href: '/#faq', label: 'FAQ' },
  ]
  return (
    <header className={`fixed top-0 inset-x-0 z-50 transition-all ${scrolled ? 'py-2' : 'py-4'}`}>
      <div className={`mx-auto max-w-7xl px-5`}>
        <div className={`flex items-center justify-between rounded-2xl px-4 md:px-6 h-14 transition-all ${scrolled ? 'nz-glass' : ''}`}>
          <Link href="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg" style={{background:'linear-gradient(135deg,#ff6b1a,#ff8b3d)', boxShadow:'0 6px 20px -4px rgba(255,107,26,0.6)'}} />
            <span className="font-semibold tracking-tight text-white">NOMADZ<span className="nz-orange-text">GEAR</span></span>
          </Link>
          <nav className="hidden md:flex items-center gap-7 text-sm text-white/70">
            {links.map(l => (
              <Link key={l.href} href={l.href} className="hover:text-white transition-colors">{l.label}</Link>
            ))}
          </nav>
          <div className="hidden md:flex items-center gap-3">
            <Link href="/studio" className="nz-orange-btn px-4 py-2 rounded-full text-sm">Start Designing →</Link>
          </div>
          <button className="md:hidden text-white" onClick={() => setOpen(!open)} aria-label="menu">
            {open ? <X className="w-5 h-5"/> : <Menu className="w-5 h-5"/>}
          </button>
        </div>
        {open && (
          <div className="md:hidden mt-2 nz-glass rounded-2xl p-4 space-y-3">
            {links.map(l => (<Link key={l.href} href={l.href} onClick={()=>setOpen(false)} className="block text-white/80">{l.label}</Link>))}
            <Link href="/studio" onClick={()=>setOpen(false)} className="nz-orange-btn inline-block px-4 py-2 rounded-full text-sm">Start Designing</Link>
          </div>
        )}
      </div>
    </header>
  )
}
