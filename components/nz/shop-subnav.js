'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ShoppingBag, Layers, Palette, Ruler, Tag as TagIcon } from 'lucide-react'

const ITEMS = [
  { href: '/admin/shop',            label: 'All Products', icon: ShoppingBag },
  { href: '/admin/shop/categories', label: 'Categories',   icon: Layers },
  { href: '/admin/shop/colors',     label: 'Colors',       icon: Palette },
  { href: '/admin/shop/sizes',      label: 'Sizes',        icon: Ruler },
  { href: '/admin/shop/tags',       label: 'Tags',         icon: TagIcon },
]

export default function ShopSubNav() {
  const path = usePathname() || ''
  return (
    <div className="border-b border-white/5 -mt-1 mb-5">
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
        {ITEMS.map(it => {
          const active = it.href === '/admin/shop' ? path === '/admin/shop' : path.startsWith(it.href)
          const Icon = it.icon
          return (
            <Link key={it.href} href={it.href} className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs border-b-2 -mb-px transition ${active ? 'border-[#A52443] text-white' : 'border-transparent text-white/55 hover:text-white'}`}>
              <Icon className="w-3.5 h-3.5"/> {it.label}
            </Link>
          )
        })}
      </div>
    </div>
  )
}
