import { requireAdmin } from '@/lib/require-admin'
import AdminShell from '@/components/nz/admin-shell'
import MarketingClient from './marketing-client'
import { MongoClient } from 'mongodb'

async function loadData() {
  const client = new MongoClient(process.env.MONGO_URL)
  await client.connect()
  const db = client.db(process.env.DB_NAME || 'nomadz_gear')
  const coupons = await db.collection('coupons').find({}).toArray()
  const usages = await db.collection('coupon_usages').find({}).sort({ usedAt: -1 }).limit(200).toArray()
  const grants = await db.collection('coupon_grants').find({}).sort({ issuedAt: -1 }).limit(200).toArray()
  await client.close()
  return {
    coupons: coupons.map(({ _id, ...c }) => c),
    usages: usages.map(({ _id, ...u }) => u),
    grants: grants.map(({ _id, ...g }) => g),
  }
}

export default async function AdminMarketingPage() {
  const user = await requireAdmin()
  const data = await loadData()
  return (<AdminShell user={user}><MarketingClient initial={data}/></AdminShell>)
}
export const dynamic = 'force-dynamic'
