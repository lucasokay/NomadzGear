'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { LayoutDashboard, ShoppingCart, FileImage, MessageCircle, Image as ImageIcon, Settings, LogOut, ExternalLink, Menu, X, Tag, Users, Star, Send, Palette, Bell, Shirt, FileText, DollarSign, ShoppingBag, Percent, Mail, ClipboardList, Wand2, Layers } from 'lucide-react'
import { useState } from 'react'

const GROUPS = [
  { title: 'Main', items: [
    { href: '/admin/dashboard',       label: 'Dashboard',           icon: LayoutDashboard },
  ]},
  { title: 'Sales & Orders', items: [
    { href: '/admin/orders',          label: 'Orders',              icon: ShoppingCart },
    { href: '/admin/quotes',          label: 'Customer Quotes',     icon: FileText },
    { href: '/admin/designs',         label: 'Quote Requests',      icon: FileImage },
    { href: '/admin/reviews',         label: 'Reviews',             icon: Star },
  ]},
  { title: 'Products', items: [
    { href: '/admin/shop',            label: 'Shop Products',       icon: ShoppingBag },
    { href: '/admin/manage-products', label: 'Manage Products',     icon: Shirt },
    { href: '/admin/pricing',         label: 'Product Pricing',     icon: DollarSign },
    { href: '/admin/transfer-pricing', label: 'Transfer & Gang Pricing', icon: Layers },
    { href: '/admin/custom-mockups',  label: 'Custom Mockups',      icon: Palette },
  ]},
  { title: 'Customers & Support', items: [
    { href: '/admin/customers',       label: 'Customers',           icon: Users },
    { href: '/admin/chat',            label: 'Live Chat',           icon: MessageCircle },
  ]},
  { title: 'Communications', items: [
    { href: '/admin/messages',        label: 'Inbox & Compose',     icon: Mail },
    { href: '/admin/message-blast',   label: 'Message Blast',       icon: Send },
    { href: '/admin/delivery-logs',   label: 'Delivery Logs',       icon: ClipboardList },
    { href: '/admin/email-templates', label: 'Email Templates',     icon: FileText },
    { href: '/admin/email-settings',  label: 'Email Settings',      icon: Settings },
  ]},
  { title: 'Marketing', items: [
    { href: '/admin/marketing',       label: 'Coupons & Promotions',icon: Tag },
    { href: '/admin/gallery',         label: 'Gallery',             icon: ImageIcon },
    { href: '/admin/hoodie-waitlist', label: 'Hoodie Waitlist',     icon: Bell },
  ]},
  { title: 'Shipping & Tax', items: [
    { href: '/admin/shipping',        label: 'Shipping · Shippo',   icon: Send },
    { href: '/admin/tax',             label: 'Sales Tax',           icon: Percent },
  ]},
  { title: 'System', items: [
    { href: '/admin/site-builder',    label: 'Site Builder',        icon: Wand2 },
    { href: '/admin/settings',        label: 'Settings',            icon: Settings },
  ]},
]

export default function AdminShell({ children, user }) {
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState(false)

  const logout = async () => {
    await fetch('/api/admin/logout', { method: 'POST' })
    router.replace('/admin/login')
    router.refresh()
  }

  return (
    <div className="min-h-screen nz-ambient text-white">
      {/* Mobile top bar */}
      <div className="md:hidden fixed top-0 inset-x-0 z-50 nz-glass flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2">
          <img src="/brand/nomadz-logo.png" alt="" className="h-7 w-7"/>
          <span className="font-semibold">Admin</span>
        </div>
        <button onClick={() => setOpen(!open)}>{open ? <X className="w-5 h-5"/> : <Menu className="w-5 h-5"/>}</button>
      </div>

      <div className="flex">
        {/* Sidebar */}
        <aside className={`fixed md:sticky top-0 left-0 h-screen w-64 nz-glass border-r border-white/5 flex-shrink-0 flex flex-col z-40 transition-transform ${open ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}>
          <div className="p-5 border-b border-white/5">
            <div className="flex items-center gap-2">
              <img src="/brand/nomadz-logo.png" alt="" className="h-9 w-9" style={{filter:'drop-shadow(0 4px 12px rgba(122,16,40,0.55))'}}/>
              <div>
                <div className="font-semibold text-sm leading-tight">Nomadz Gear</div>
                <div className="text-[10px] uppercase tracking-widest text-[#A52443]">Admin</div>
              </div>
            </div>
          </div>
          <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
            {GROUPS.map(g => (
              <div key={g.title}>
                <div className="px-3 pb-1 text-[9px] font-semibold uppercase tracking-widest text-white/40">{g.title}</div>
                <div className="space-y-0.5">
                  {g.items.map(l => {
                    const active = pathname === l.href || (l.href !== '/admin/dashboard' && pathname?.startsWith(l.href))
                    return (
                      <Link key={l.href} href={l.href} onClick={()=>setOpen(false)} className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition ${active ? 'bg-[#7A1028]/15 text-white border border-[#A52443]/30' : 'text-white/60 hover:text-white hover:bg-white/5 border border-transparent'}`}>
                        <l.icon className="w-4 h-4"/> {l.label}
                      </Link>
                    )
                  })}
                </div>
              </div>
            ))}
          </nav>
          <div className="p-3 border-t border-white/5 space-y-1">
            <Link href="/" target="_blank" className="flex items-center gap-3 px-3 py-2 rounded-lg text-xs text-white/50 hover:text-white hover:bg-white/5">
              <ExternalLink className="w-3.5 h-3.5"/> View storefront
            </Link>
            <button onClick={logout} className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs text-white/70 hover:text-red-300 hover:bg-red-500/10">
              <LogOut className="w-3.5 h-3.5"/> Sign out
            </button>
            {user && <div className="px-3 py-2 text-[10px] text-white/40 uppercase tracking-widest">Signed in as {user.u}</div>}
          </div>
        </aside>

        {/* Content */}
        <main className="flex-1 min-w-0 pt-16 md:pt-0">
          <div className="p-6 md:p-10 max-w-7xl mx-auto">
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
