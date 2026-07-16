import { requireAdmin } from '@/lib/require-admin'
import AdminShell from '@/components/nz/admin-shell'
import { MongoClient } from 'mongodb'
import DesignsClient from './designs-client'

async function getDesigns() {
  const client = new MongoClient(process.env.MONGO_URL)
  await client.connect()
  const db = client.db(process.env.DB_NAME || 'nomadz_gear')
  const raw = await db.collection('designs').find({}).sort({ createdAt: -1 }).toArray()
  await client.close()
  return raw.map(({ _id, ...d }) => d)
}

export default async function DesignsPage() {
  const user = await requireAdmin()
  const designs = await getDesigns()
  return (<AdminShell user={user}><DesignsClient designs={designs}/></AdminShell>)
}
export const dynamic = 'force-dynamic'
