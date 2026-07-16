import { requireAdmin } from '@/lib/require-admin'
import AdminShell from '@/components/nz/admin-shell'
import MockupsClient from './mockups-client'
import { MongoClient } from 'mongodb'

async function load() {
  const client = new MongoClient(process.env.MONGO_URL)
  await client.connect()
  const db = client.db(process.env.DB_NAME || 'nomadz_gear')
  const raw = await db.collection('custom_mockups').find({}).sort({ createdAt: -1 }).limit(200).toArray()
  await client.close()
  return raw.map(({ _id, ...m }) => m)
}

export default async function AdminCustomMockupsPage() {
  const user = await requireAdmin()
  const mockups = await load()
  return (<AdminShell user={user}><MockupsClient initial={mockups}/></AdminShell>)
}
export const dynamic = 'force-dynamic'
