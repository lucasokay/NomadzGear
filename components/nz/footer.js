'use client'
import Link from 'next/link'
import { useOverride, useEditMode } from '@/lib/homepage/edit-context'

// Shared site footer — extracted from /app/page.js to avoid duplication.
// Do not add new markup here without also updating existing site pages.
export default function NzFooter() {
  const editMode  = useEditMode()
  const logoSrc   = useOverride('footer.logo.src', '/brand/nomadz-logo.png')
  const copyright = useOverride('footer.copyright', `© ${new Date().getFullYear()} Grand City Dept. · St. Louis, MO · 100% cotton apparel`)
  const links     = useOverride('footer.links', [
    { text: 'Designer Studio', href: '/studio'   },
    { text: 'Shop',            href: '/shop'     },
    { text: 'FAQ',             href: '/#faq'     },
    { text: 'Contact',         href: '/contact'  },
    { text: 'Cart',            href: '/checkout' },
  ])
  const instaTxt  = useOverride('footer.instagram.text', '@stlmadeco')
  const instaHref = useOverride('footer.instagram.href', 'https://instagram.com/stlmadeco')

  const preventNav = editMode ? (e) => e.preventDefault() : undefined

  return (
    <footer className="border-t border-white/5 py-10 px-5 mt-10" data-nz-edit-id="footer.root" data-nz-edit-type="section" data-nz-editable={editMode?'1':undefined}>
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-white/50">
        <div className="flex items-center gap-2">
          <img src={logoSrc} alt=""
            data-nz-edit-id="footer.logo" data-nz-edit-type="image" data-nz-editable={editMode?'1':undefined}
            className="h-6 w-6 object-contain"/>
          <span data-nz-edit-id="footer.copyright" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{copyright}</span>
        </div>
        <div className="flex gap-5 items-center flex-wrap">
          {links.map((lk, i) => (
            <Link key={i} href={lk.href} onClick={preventNav}
              data-nz-edit-id={`footer.link.${i}`} data-nz-edit-type="link" data-nz-editable={editMode?'1':undefined}>
              {lk.text}
            </Link>
          ))}
          <a href={instaHref} target="_blank" rel="noopener noreferrer" onClick={preventNav}
            data-nz-edit-id="footer.instagram" data-nz-edit-type="link" data-nz-editable={editMode?'1':undefined}
            className="text-[#A52443] hover:text-white">
            {instaTxt}
          </a>
          <Link href="/admin/login" className="text-white/30 hover:text-white/60">Admin</Link>
        </div>
      </div>
    </footer>
  )
}
