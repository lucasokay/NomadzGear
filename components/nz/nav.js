'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Menu, X, ShoppingBag, Instagram, User, LogIn } from 'lucide-react'
import { useCart } from '@/lib/cart'
import { useCustomer } from '@/lib/customer'

export default function NzNav() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const { count } = useCart()
  const { customer } = useCustomer()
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
    { href: '/contact', label: 'Contact' },
  ]
  return (
    <header className={`fixed top-0 inset-x-0 z-50 transition-all ${scrolled ? 'py-2' : 'py-4'}`}>
      <div className="mx-auto max-w-7xl px-5">
        <div className={`flex items-center justify-between rounded-2xl px-4 md:px-6 h-14 transition-all ${scrolled ? 'nz-glass' : ''}`}>
          <Link href="/" className="flex items-center gap-2.5">
            <img src="/brand/nomadz-logo.png" alt="Nomadz Gear" className="h-8 w-8 object-contain" style={{filter:'drop-shadow(0 4px 12px rgba(255,107,26,0.5))'}}/>
            <span className="font-semibold tracking-tight text-white hidden sm:inline">NOMADZ<span className="nz-orange-text">GEAR</span></span>
          </Link>
          <nav className="hidden md:flex items-center gap-6 text-sm text-white/70">
            {links.map(l => (<Link key={l.href} href={l.href} className="hover:text-white transition-colors">{l.label}</Link>))}
          </nav>
          <div className="flex items-center gap-2">
            <a href="https://instagram.com/stlmadeco" target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="nz-ghost-btn rounded-full p-2 hidden sm:inline-flex">
              <Instagram className="w-4 h-4"/>
            </a>
            {customer ? (
              <Link href="/account" className="nz-ghost-btn rounded-full px-3 py-2 text-xs inline-flex items-center gap-1.5" title={customer.email}>
                <User className="w-3.5 h-3.5"/>
                <span className="hidden sm:inline max-w-[80px] truncate">{customer.name?.split(' ')[0] || 'Account'}</span>
              </Link>
            ) : (
              <Link href="/login" className="nz-ghost-btn rounded-full px-3 py-2 text-xs inline-flex items-center gap-1.5">
                <LogIn className="w-3.5 h-3.5"/>
                <span className="hidden sm:inline">Sign in</span>
              </Link>
            )}
            <Link href="/checkout" className="relative nz-ghost-btn rounded-full p-2" aria-label="cart">
              <ShoppingBag className="w-4 h-4"/>
              {count > 0 && (<span className="absolute -top-1 -right-1 bg-[#7A1028] text-black text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center">{count}</span>)}
            </Link>
            <Link href="/studio" className="hidden md:inline-flex nz-orange-btn px-4 py-2 rounded-full text-sm">Start Designing →</Link>
            <button className="md:hidden text-white ml-1" onClick={() => setOpen(!open)} aria-label="menu">
              {open ? <X className="w-5 h-5"/> : <Menu className="w-5 h-5"/>}
            </button>
          </div>
        </div>
        {open && (
          <div className="md:hidden mt-2 nz-glass rounded-2xl p-4 space-y-3">
            {links.map(l => (<Link key={l.href} href={l.href} onClick={()=>setOpen(false)} className="block text-white/80">{l.label}</Link>))}
            {customer ? (
              <Link href="/account" onClick={()=>setOpen(false)} className="block text-white/80 inline-flex items-center gap-1"><User className="w-3.5 h-3.5"/>{customer.name || 'My account'}</Link>
            ) : (
              <Link href="/login" onClick={()=>setOpen(false)} className="block text-white/80 inline-flex items-center gap-1"><LogIn className="w-3.5 h-3.5"/>Sign in / Create account</Link>
            )}
            <a href="https://instagram.com/stlmadeco" target="_blank" rel="noopener noreferrer" className="block text-white/80 inline-flex items-center gap-1"><Instagram className="w-3.5 h-3.5"/>@stlmadeco</a>
            <Link href="/studio" onClick={()=>setOpen(false)} className="nz-orange-btn inline-block px-4 py-2 rounded-full text-sm">Start Designing</Link>
          </div>
        )}
      </div>
    </header>
  )
}
