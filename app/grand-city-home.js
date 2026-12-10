import Link from 'next/link'
import { ArrowRight, HeartHandshake, ShieldCheck, Truck } from 'lucide-react'
import NzNav from '@/components/nz/nav'
import AboutUs from '@/components/nz/about-us'
import { FaqBlock, HowItWorks } from './home-legacy'
import { queryShopProducts } from '@/lib/site-builder/shop-data'
import styles from './grand-city.module.css'

const categories = [
  ['Hoodies', '/shop?q=hoodie', '/brand/grand-city-hoodie.webp'],
  ['Tees', '/studio?product=tshirt', '/products/real/tshirt_natural_front.png'],
  ['Sweatshirts', '/shop?q=sweatshirt', '/products/real/tshirt_maroon_front.png'],
  ['Accessories', '/studio?product=tote', '/products/real/tote_natural_front.png'],
]

const benefits = [
  [Truck, 'Shipping & Local Pickup', 'Made in St. Louis.'],
  [ShieldCheck, 'Premium Quality', 'Professionally printed.'],
  [HeartHandshake, 'Customer Support', 'Weâ€™re here to help.'],
]

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

export default async function GrandCityHome() {
  let products = []
  try {
    products = await queryShopProducts({ source: 'featured', limit: 4 })
    if (!products.length) products = await queryShopProducts({ limit: 4 })
  } catch {
    // The homepage remains navigable when the catalog is temporarily unavailable.
  }

  return (
    <div className={styles.home}>
      <NzNav />
      <main>
        <section className={styles.hero} aria-labelledby="grand-city-headline">
          <div className={styles.heroInner}>
            <p className={styles.eyebrow}>Grand City Dept.</p>
            <h1 id="grand-city-headline">Built<br />Different.</h1>
            <p className={styles.eyebrow}>Premium streetwear for<br />everyday life.</p>
            <div className={styles.actions}>
              <Link href="/shop" className={styles.button}>Shop Now <ArrowRight size={17} /></Link>
              <Link href="#collections" className={styles.secondary}>Explore Collections</Link>
            </div>
          </div>
        </section>
        <div className={styles.container}>
          <nav className={styles.categories} aria-label="Shop by category" id="products">
            {categories.map(([name, href, image]) => (
              <Link key={name} href={href}>
                <img src={image} alt="" />
                <span><strong>{name}</strong><small>Shop {name} <ArrowRight size={15} /></small></span>
              </Link>
            ))}
          </nav>

          <section className={styles.collection} id="collections" aria-labelledby="collection-title">
            <div className={styles.collectionIntro}>
              <p className={styles.eyebrow}>Featured Collection</p>
              <h2 id="collection-title">Grand City<br />Outlaws</h2>
              <span aria-hidden="true" className={styles.star}>âœ¦</span>
              <p>Streetwear inspired by the streets, freedom, and the Grand City lifestyle.</p>
              <Link href="/shop" className={styles.button}>Shop the Collection <ArrowRight size={17} /></Link>
            </div>
            <div className={styles.products}>
              {products.map(product => (
                <Link key={product.id} href={`/shop/products/${product.slug}`}>
                  <div className={styles.productImage}>
                    {product.mainImageUrl && <img src={product.mainImageUrl} alt="" loading="lazy" />}
                  </div>
                  <strong>{product.title}</strong>
                  <span>{money.format(product.salePrice ?? product.basePrice)}</span>
                </Link>
              ))}
            </div>
          </section>

          <ul className={styles.benefits}>
            {benefits.map(([Icon, title, description]) => (
              <li key={title}><Icon size={30} strokeWidth={1.6} /><div><strong>{title}</strong><span>{description}</span></div></li>
            ))}
          </ul>
        </div>
        <HowItWorks />
        <FaqBlock />
        <AboutUs />
      </main>
      <footer className={styles.footer}>
        <strong>Grand City Dept.</strong>
        <Link href="/studio">Custom Studio</Link>
        <Link href="/transfers">DTF Transfers</Link>
        <Link href="/contact">Contact</Link>
        <Link href="/admin/login">Admin</Link>
      </footer>
    </div>
  )
}
