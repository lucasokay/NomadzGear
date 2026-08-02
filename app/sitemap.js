// Next.js sitemap.xml route — static + dynamic (published shop products only).
// Never leaks admin/checkout/account routes.
import { MongoClient } from 'mongodb'

export const dynamic = 'force-dynamic'
export const revalidate = 3600 // 1 hour

export default async function sitemap() {
  const base = (process.env.NEXT_PUBLIC_BASE_URL || 'https://nomadzgear.com').replace(/\/$/, '')
  const now = new Date().toISOString()

  const staticRoutes = [
    { url: `${base}/`,            lastModified: now, changeFrequency: 'weekly',  priority: 1.0 },
    { url: `${base}/shop`,        lastModified: now, changeFrequency: 'daily',   priority: 0.9 },
    { url: `${base}/studio`,      lastModified: now, changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${base}/contact`,     lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${base}/reviews`,     lastModified: now, changeFrequency: 'weekly',  priority: 0.5 },
  ]

  // Add published shop products — non-blocking on DB failure.
  const dynamicRoutes = []
  try {
    const client = new MongoClient(process.env.MONGO_URL)
    await client.connect()
    const db = client.db(process.env.DB_NAME || 'nomadz_gear')
    const rows = await db.collection('shop_products')
      .find({ status: { $in: ['published', 'sold_out'] } }, { projection: { slug: 1, updatedAt: 1 } })
      .limit(1000).toArray()
    for (const r of rows) {
      dynamicRoutes.push({
        url: `${base}/shop/products/${r.slug}`,
        lastModified: r.updatedAt || now,
        changeFrequency: 'weekly',
        priority: 0.7,
      })
    }
    await client.close()
  } catch (_e) { /* fall through with static only */ }

  return [...staticRoutes, ...dynamicRoutes]
}
