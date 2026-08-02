'use client'
import Link from 'next/link'

// Shared site footer — extracted from /app/page.js to avoid duplication.
// Do not add new markup here without also updating existing site pages.
export default function NzFooter() {
  return (
    <footer className="border-t border-white/5 py-10 px-5 mt-10">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-white/50">
        <div className="flex items-center gap-2">
          <img src="/brand/nomadz-logo.png" alt="" className="h-6 w-6 object-contain"/>
          <span>© {new Date().getFullYear()} Nomadz Gear · St. Louis, MO · 100% cotton apparel</span>
        </div>
        <div className="flex gap-5 items-center flex-wrap">
          <Link href="/studio">Designer Studio</Link>
          <Link href="/shop">Shop</Link>
          <a href="/#faq">FAQ</a>
          <Link href="/contact">Contact</Link>
          <Link href="/checkout">Cart</Link>
          <a href="https://instagram.com/stlmadeco" target="_blank" rel="noopener noreferrer" className="text-[#A52443] hover:text-white">
            @stlmadeco
          </a>
          <Link href="/admin/login" className="text-white/30 hover:text-white/60">Admin</Link>
        </div>
      </div>
    </footer>
  )
}
