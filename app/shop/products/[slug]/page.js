// Server component: fetches the product to build SEO metadata + JSON-LD,
// then hands off to the interactive client component.
import { notFound } from 'next/navigation'
import ProductDetailClient from './product-detail-client'

export const dynamic = 'force-dynamic'

const BASE = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000'

async function fetchProduct(slug) {
  try {
    const r = await fetch(`${BASE}/api/shop/products/${encodeURIComponent(slug)}`, { cache: 'no-store' })
    if (!r.ok) return null
    return await r.json()
  } catch (_e) { return null }
}

async function fetchRelated(categoryId, tags, currentId) {
  try {
    // Prefer same category, fall back to shared tag
    const params = new URLSearchParams()
    if (categoryId) params.set('categoryId', categoryId)
    params.set('limit', '8')
    const r = await fetch(`${BASE}/api/shop/products?${params.toString()}`, { cache: 'no-store' })
    if (!r.ok) return []
    const j = await r.json()
    let list = (j.products || []).filter(p => p.id !== currentId)
    if (list.length < 4 && tags && tags.length) {
      const r2 = await fetch(`${BASE}/api/shop/products?q=${encodeURIComponent(tags[0])}&limit=8`, { cache: 'no-store' }).catch(() => null)
      if (r2 && r2.ok) {
        const j2 = await r2.json()
        const extra = (j2.products || []).filter(p => p.id !== currentId && !list.find(x => x.id === p.id))
        list = [...list, ...extra]
      }
    }
    return list.slice(0, 4)
  } catch (_e) { return [] }
}

export async function generateMetadata({ params }) {
  const { slug } = await params
  const product = await fetchProduct(slug)
  if (!product) return { title: 'Product not found | Nomadz Gear' }
  const title = product.seoTitle || `${product.title} | Nomadz Gear`
  const description = product.seoDescription || product.shortDescription || `Shop ${product.title} — professionally printed apparel by Nomadz Gear.`
  const url = `${BASE}/shop/products/${product.slug}`
  const image = product.mainImageUrl || undefined
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: 'website',
      siteName: 'Nomadz Gear',
      ...(image ? { images: [{ url: image, alt: product.title }] } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
  }
}

export default async function Page({ params }) {
  const { slug } = await params
  const product = await fetchProduct(slug)
  if (!product) notFound()
  const related = await fetchRelated(product.categoryId, product.tags, product.id)

  // ---- Structured data (JSON-LD) ----
  const url = `${BASE}/shop/products/${product.slug}`
  const price = Number(product.salePrice || product.basePrice || 0)
  const availability = product.status === 'sold_out'
    ? 'https://schema.org/OutOfStock'
    : 'https://schema.org/InStock'

  const productLd = {
    '@context': 'https://schema.org/',
    '@type': 'Product',
    name: product.title,
    description: product.shortDescription || product.fullDescription || product.title,
    sku: product.sku,
    ...(product.mainImageUrl ? { image: [product.mainImageUrl, ...(product.mockupImages || []).map(m => m.url).filter(Boolean)] } : {}),
    brand: { '@type': 'Brand', name: product.brand || 'Nomadz Gear' },
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'USD',
      price: price.toFixed(2),
      availability,
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@type': 'Organization', name: 'Nomadz Gear' },
    },
  }
  if (product.ratingCount > 0 && product.ratingAvg > 0) {
    productLd.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(product.ratingAvg).toFixed(2),
      reviewCount: Number(product.ratingCount),
    }
  }
  const breadcrumbLd = {
    '@context': 'https://schema.org/',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home',              item: BASE },
      { '@type': 'ListItem', position: 2, name: 'Pre-Designed Shop', item: `${BASE}/shop` },
      ...(product.categoryName ? [{ '@type': 'ListItem', position: 3, name: product.categoryName, item: `${BASE}/shop?category=${product.categoryName.toLowerCase()}` }] : []),
      { '@type': 'ListItem', position: product.categoryName ? 4 : 3, name: product.title, item: url },
    ],
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(productLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }} />
      <ProductDetailClient product={product} related={related} />
    </>
  )
}
