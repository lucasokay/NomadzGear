'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Menu, X, ShoppingBag, User, LogIn, ArrowRight } from 'lucide-react'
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
    { href: '/',          label: 'HOME' },
    { href: '/studio',    label: 'DESIGN STUDIO' },
    { href: '/#products', label: 'SHOP' },
    { href: '/#how',      label: 'HOW IT WORKS' },
    { href: '/#faq',      label: 'FAQ' },
    { href: '/contact',   label: 'CONTACT' },
  ]
  return (
    <header className={`fixed top-0 inset-x-0 z-50 transition-all ${scrolled ? 'bg-black/80 backdrop-blur-md border-b border-white/5' : 'bg-transparent'}`}>
      <div className="mx-auto max-w-7xl px-5">
        <div className="flex items-center justify-between h-16 md:h-20">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <img src="/brand/nomadz-logo.png" alt="Nomadz Gear" className="h-9 w-9 object-contain"/>
            <div className="hidden sm:flex flex-col leading-none">
              <span className="text-lg font-bold tracking-[0.18em] text-white nz-display">NOMADZ</span>
              <span className="text-[9px] tracking-[0.35em] text-white/50 -mt-0.5">GEAR</span>
            </div>
          </Link>

          {/* Center menu */}
          <nav className="hidden lg:flex items-center gap-8 text-[13px] tracking-[0.18em] font-medium text-white/85">
            {links.map(l => (
              <Link key={l.label} href={l.href} className="hover:text-[#A52443] transition-colors">
                {l.label}
              </Link>
            ))}
          </nav>

          {/* Right icons */}
          <div className="flex items-center gap-1.5 shrink-0">
            {customer ? (
              <Link href="/account" aria-label="Account" className="inline-flex items-center justify-center w-10 h-10 rounded-full text-white/85 hover:text-[#A52443] hover:bg-white/5 transition" title={customer.email}>
                <User className="w-4 h-4"/>
              </Link>
            ) : (
              <Link href="/login" aria-label="Sign in" className="inline-flex items-center justify-center w-10 h-10 rounded-full text-white/85 hover:text-[#A52443] hover:bg-white/5 transition">
                <LogIn className="w-4 h-4"/>
              </Link>
            )}
            <Link href="/checkout" aria-label="Cart" className="relative inline-flex items-center justify-center w-10 h-10 rounded-full text-white/85 hover:text-[#A52443] hover:bg-white/5 transition">
              <ShoppingBag className="w-4 h-4"/>
              {count > 0 && (
                <span className="absolute top-0 right-0 bg-[#7A1028] text-white text-[10px] font-bold rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center border-2 border-black">
                  {count}
                </span>
              )}
            </Link>
            <Link href="/studio" className="hidden md:inline-flex nz-primary-btn ml-2 px-5 py-2.5 rounded-full text-[12px] tracking-[0.18em] font-semibold items-center gap-2">
              START DESIGNING <ArrowRight className="w-3.5 h-3.5"/>
            </Link>
            <button className="lg:hidden text-white ml-1 w-10 h-10 inline-flex items-center justify-center rounded-full hover:bg-white/5 transition" onClick={() => setOpen(!open)} aria-label="menu">
              {open ? <X className="w-5 h-5"/> : <Menu className="w-5 h-5"/>}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {open && (
          <div className="lg:hidden mt-2 mb-3 rounded-2xl bg-black/95 backdrop-blur-md border border-white/10 p-4 space-y-3">
            {links.map(l => (
              <Link key={l.label} href={l.href} onClick={()=>setOpen(false)} className="block text-white/85 tracking-[0.18em] text-sm font-medium hover:text-[#A52443] transition">
                {l.label}
              </Link>
            ))}
            {customer ? (
              <Link href="/account" onClick={()=>setOpen(false)} className="block text-white/85 text-sm tracking-[0.18em]"><User className="inline w-4 h-4 mr-2"/>{customer.name?.toUpperCase() || 'MY ACCOUNT'}</Link>
            ) : (
              <Link href="/login" onClick={()=>setOpen(false)} className="block text-white/85 text-sm tracking-[0.18em]"><LogIn className="inline w-4 h-4 mr-2"/>SIGN IN</Link>
            )}
            <Link href="/studio" onClick={()=>setOpen(false)} className="nz-primary-btn inline-block px-5 py-2 rounded-full text-xs tracking-[0.18em]">START DESIGNING →</Link>
          </div>
        )}
      </div>
    </header>
  )
}
