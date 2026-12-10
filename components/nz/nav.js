'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ChevronDown, Menu, Search, ShoppingBag, User } from 'lucide-react'
import { useCart } from '@/lib/cart'
import { useCustomer } from '@/lib/customer'
import { useEditMode } from '@/lib/homepage/edit-context'
import LegacyNav from './nav-legacy'
import styles from './grand-city-nav.module.css'

const menu = [
  ['Home', '/'],
  ['Shop', '/shop', true],
  ['Collections', '/#collections', true],
  ['Custom Studio', '/studio'],
  ['About', '/#about'],
]

export default function NzNav() {
  const editMode = useEditMode()
  return editMode ? <LegacyNav /> : <GrandCityNav />
}

function GrandCityNav() {
  const pathname = usePathname()
  const { count } = useCart()
  const { customer, logout } = useCustomer()
  return (
    <header className={styles.header} data-home={pathname === '/'}>
      <div className={styles.banner}>St. Louis, Missouri <span aria-hidden="true">|</span> Premium Streetwear</div>
      <div className={styles.inner}>
        <details className={styles.mobile}>
          <summary aria-label="Menu"><Menu size={23} /></summary>
          <nav aria-label="Mobile navigation">
            {menu.map(([label, href]) => <Link key={href} href={href} onClick={event => event.currentTarget.closest('details').open = false}>{label}</Link>)}
            {customer && <button type="button" onClick={logout}>Sign out</button>}
          </nav>
        </details>
        <Link href="/" className={styles.logo}>Grand City Dept.</Link>
        <nav aria-label="Main navigation" className={styles.menu}>
          {menu.map(([label, href, dropdown]) => dropdown ? (
            <div className={styles.dropdown} key={href}>
              <Link href={href}>{label}<ChevronDown size={14} /></Link>
              <div>
                {href === '/shop' ? <>
                  <Link href="/shop?q=hoodie">Hoodies</Link>
                  <Link href="/studio?product=tshirt">Tees</Link>
                  <Link href="/shop?q=sweatshirt">Sweatshirts</Link>
                  <Link href="/studio?product=tote">Accessories</Link>
                </> : <Link href={href}>Grand City Outlaws</Link>}
              </div>
            </div>
          ) : <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined}>{label}</Link>)}
        </nav>
        <div className={styles.icons}>
          <Link href="/shop#shop-search" aria-label="Search shop"><Search size={22} /></Link>
          <Link href={customer ? '/account' : '/login'} aria-label={customer ? 'Account' : 'Sign in'}><User size={22} /></Link>
          {customer && <button className={styles.signOut} type="button" onClick={logout}>Sign out</button>}
          <Link href="/checkout" aria-label={`Cart, ${count} items`}><ShoppingBag size={22} /><span>{count}</span></Link>
        </div>
      </div>
    </header>
  )
}
