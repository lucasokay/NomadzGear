'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Menu, X, ShoppingBag, User, LogIn, ArrowRight, Instagram } from 'lucide-react'
import { useCart } from '@/lib/cart'
import { useCustomer } from '@/lib/customer'
import { useOverride, useEditMode } from '@/lib/homepage/edit-context'

// Official Etsy "E" mark rendered inline so we don't add an image dependency.
const EtsyIcon = ({ className }) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden="true" fill="currentColor">
    <path d="M13 6h13v4h-3.6c-.4-1.4-.8-2.1-1.4-2.5-.6-.4-1.9-.5-3.9-.5h-2.4v7h4.4c1.2 0 1.9-.1 2.3-.5.3-.3.5-.9.5-2v-.7h1.6v8.4h-1.6v-.7c0-1.1-.2-1.7-.5-2-.4-.4-1.1-.5-2.3-.5h-4.4v6c0 1.7.1 2.4.5 2.8.4.4 1.4.5 3.3.5h1.9c1.9 0 3.2-.2 3.9-.7.7-.5 1.3-1.5 1.9-3.2l.6-1.8H29v7H13v-1.5c1.4-.2 2-.4 2.3-.7.3-.3.4-1.1.4-2.6V10.7c0-1.3-.1-2.1-.4-2.4-.3-.3-.9-.6-2.3-.8V6z"/>
  </svg>
)
const IG_URL = 'https://instagram.com/stlmadeco'
const ETSY_URL = 'https://www.etsy.com/shop/NomadzGear?ref=seller-platform-mcnav'

export default function NzNav() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const { count } = useCart()
  const { customer, logout } = useCustomer()
  const editMode = useEditMode()
  const logoSrc = useOverride('nav.logo.src', '/brand/nomadz-logo.png')
  const startDesigningText = useOverride('nav.startDesigning.text', 'START DESIGNING')
  const startDesigningHref = useOverride('nav.startDesigning.href', '/studio')
  const igHref  = useOverride('nav.instagram.href', 'https://instagram.com/stlmadeco')
  const etsyHref = useOverride('nav.etsy.href', ETSY_URL)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', onScroll); onScroll()
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  const links = useOverride('nav.links', [
    { href: '/',          label: 'HOME' },
    { href: '/#about',    label: 'ABOUT US' },
    { href: '/studio',    label: 'DESIGN STUDIO' },
    { href: '/transfers', label: 'TRANSFERS' },
    { href: '/shop',      label: 'SHOP' },
    { href: '/#how',      label: 'HOW IT WORKS' },
    { href: '/#faq',      label: 'FAQ' },
    { href: '/contact',   label: 'CONTACT' },
  ])
  const preventNav = editMode ? (e) => e.preventDefault() : undefined
  return (
    <header className={`fixed top-0 inset-x-0 z-50 transition-all ${scrolled ? 'bg-black/80 backdrop-blur-md border-b border-white/5' : 'bg-transparent'}`}
      data-nz-edit-id="nav.root" data-nz-edit-type="section" data-nz-editable={editMode?'1':undefined}>
      <div className="mx-auto max-w-7xl px-5">
        <div className="flex items-center justify-between h-16 md:h-20">
          {/* Logo — new full logo (monogram + wordmark baked in) */}
          <Link href="/" className="flex items-center gap-2.5 shrink-0" aria-label="Nomadz Gear" onClick={preventNav}>
            <img
              src={logoSrc}
              alt="Nomadz Gear"
              width={40}
              height={40}
              data-nz-edit-id="nav.logo" data-nz-edit-type="image" data-nz-editable={editMode?'1':undefined}
              className="h-10 md:h-11 w-auto object-contain"
              style={{filter:'drop-shadow(0 3px 10px rgba(122,16,40,0.4))'}}
            />
          </Link>

          {/* Center menu */}
          <nav className="hidden lg:flex items-center gap-5 xl:gap-7 text-[11.5px] xl:text-[12.5px] tracking-[0.14em] xl:tracking-[0.18em] font-medium text-white/85 ml-6 xl:ml-10 mr-4"
            data-nz-edit-id="nav.links" data-nz-edit-type="link-list" data-nz-editable={editMode?'1':undefined}>
            {links.map((l, i) => (
              <Link key={l.label + i} href={l.href} onClick={preventNav}
                data-nz-edit-id={`nav.link.${i}`} data-nz-edit-type="link" data-nz-editable={editMode?'1':undefined}
                className="whitespace-nowrap hover:text-[#A52443] transition-colors">
                {l.label}
              </Link>
            ))}
            {/* Social icons — placed right after Contact, matching the customer's brief */}
            <a href={igHref} target="_blank" rel="noopener noreferrer" aria-label="Nomadz Gear on Instagram" title="Instagram" onClick={preventNav}
              data-nz-edit-id="nav.instagram" data-nz-edit-type="link" data-nz-editable={editMode?'1':undefined}
              className="text-white/70 hover:text-[#A52443] transition-transform hover:-translate-y-0.5">
              <Instagram className="w-[18px] h-[18px]"/>
            </a>
            <a href={etsyHref} target="_blank" rel="noopener noreferrer" aria-label="Nomadz Gear on Etsy" title="Etsy" onClick={preventNav}
              data-nz-edit-id="nav.etsy" data-nz-edit-type="link" data-nz-editable={editMode?'1':undefined}
              className="text-white/70 hover:text-[#F1641E] transition-transform hover:-translate-y-0.5">
              <EtsyIcon className="w-[18px] h-[18px]"/>
            </a>
          </nav>

          {/* Right icons */}
          <div className="flex items-center gap-1.5 shrink-0">
            {customer ? (
              <>
                <Link href="/account" aria-label="Account" onClick={preventNav} className="inline-flex items-center justify-center w-10 h-10 rounded-full text-white/85 hover:text-[#A52443] hover:bg-white/5 transition" title={customer.email}>
                  <User className="w-4 h-4"/>
                </Link>
                <button onClick={editMode ? undefined : async () => { await logout() }} aria-label="Sign out" title="Sign out" className="hidden md:inline-flex items-center justify-center w-10 h-10 rounded-full text-white/60 hover:text-red-400 hover:bg-white/5 transition">
                  <LogIn className="w-4 h-4 rotate-180"/>
                </button>
              </>
            ) : (
              <Link href="/login" aria-label="Sign in" onClick={preventNav} className="inline-flex items-center justify-center w-10 h-10 rounded-full text-white/85 hover:text-[#A52443] hover:bg-white/5 transition">
                <LogIn className="w-4 h-4"/>
              </Link>
            )}
            <Link href="/checkout" aria-label="Cart" onClick={preventNav} className="relative inline-flex items-center justify-center w-10 h-10 rounded-full text-white/85 hover:text-[#A52443] hover:bg-white/5 transition">
              <ShoppingBag className="w-4 h-4"/>
              {count > 0 && (
                <span className="absolute top-0 right-0 bg-[#7A1028] text-white text-[10px] font-bold rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center border-2 border-black">
                  {count}
                </span>
              )}
            </Link>
            <Link href={startDesigningHref} onClick={preventNav}
              data-nz-edit-id="nav.startDesigning" data-nz-edit-type="link" data-nz-editable={editMode?'1':undefined}
              className="hidden md:inline-flex nz-primary-btn ml-2 px-5 py-2.5 rounded-full text-[12px] tracking-[0.18em] font-semibold items-center gap-2">
              {startDesigningText} <ArrowRight className="w-3.5 h-3.5"/>
            </Link>
            <button className="lg:hidden text-white ml-1 w-10 h-10 inline-flex items-center justify-center rounded-full hover:bg-white/5 transition" onClick={() => setOpen(!open)} aria-label="menu">
              {open ? <X className="w-5 h-5"/> : <Menu className="w-5 h-5"/>}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {open && (
          <div className="lg:hidden mt-2 mb-3 rounded-2xl bg-black/95 backdrop-blur-md border border-white/10 p-4 space-y-3">
            {links.map((l, i) => (
              <Link key={l.label + i} href={l.href} onClick={editMode ? (e)=>e.preventDefault() : () => setOpen(false)} className="block text-white/85 tracking-[0.18em] text-sm font-medium hover:text-[#A52443] transition">
                {l.label}
              </Link>
            ))}
            {/* Social row in mobile menu */}
            <div className="flex items-center gap-4 pt-2 border-t border-white/5">
              <a href={IG_URL} target="_blank" rel="noopener noreferrer" onClick={()=>setOpen(false)} className="flex items-center gap-2 text-white/85 text-sm tracking-[0.18em] hover:text-[#A52443]"><Instagram className="w-4 h-4"/>INSTAGRAM</a>
              <a href={ETSY_URL} target="_blank" rel="noopener noreferrer" onClick={()=>setOpen(false)} className="flex items-center gap-2 text-white/85 text-sm tracking-[0.18em] hover:text-[#F1641E]"><EtsyIcon className="w-4 h-4"/>ETSY</a>
            </div>
            {customer ? (
              <div className="pt-2 border-t border-white/5 space-y-2">
                <Link href="/account" onClick={()=>setOpen(false)} className="block text-white/85 text-sm tracking-[0.18em]"><User className="inline w-4 h-4 mr-2"/>{customer.name?.toUpperCase() || 'MY ACCOUNT'}</Link>
                <button onClick={async () => { setOpen(false); await logout() }} className="block text-red-400 text-sm tracking-[0.18em]"><LogIn className="inline w-4 h-4 mr-2 rotate-180"/>SIGN OUT</button>
              </div>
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
