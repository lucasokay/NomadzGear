// Next.js robots.txt route — disallow admin, account, checkout, api, and preview
// routes from being indexed; allow the storefront + shop.
export default function robots() {
  const base = process.env.NEXT_PUBLIC_BASE_URL || 'https://nomadzgear.com'
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/shop', '/shop/products/', '/studio', '/contact', '/reviews'],
        disallow: [
          '/admin/', '/api/', '/account/', '/checkout', '/checkout/', '/orders/',
          '/reviews/submit', '/customer/', '/preview',
        ],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  }
}
