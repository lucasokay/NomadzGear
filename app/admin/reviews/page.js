import { requireAdmin } from '@/lib/require-admin'
import AdminShell from '@/components/nz/admin-shell'
import ReviewsClient from './reviews-client'
import { MongoClient } from 'mongodb'

async function load() {
  const client = new MongoClient(process.env.MONGO_URL)
  await client.connect()
  const db = client.db(process.env.DB_NAME || 'nomadz_gear')
  const raw = await db.collection('reviews').find({}).sort({ createdAt: -1 }).limit(500).toArray()
  await client.close()
  return raw.map(({ _id, ...r }) => r)
}

export default async function AdminReviewsPage() {
  const user = await requireAdmin()
  const reviews = await load()
  return (<AdminShell user={user}><ReviewsClient initial={reviews}/></AdminShell>)
}
export const dynamic = 'force-dynamic'
