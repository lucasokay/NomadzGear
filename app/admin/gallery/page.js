import { requireAdmin } from '@/lib/require-admin'
import AdminShell from '@/components/nz/admin-shell'
import { MongoClient } from 'mongodb'
import GalleryClient from './gallery-client'

async function getGallery() {
  const client = new MongoClient(process.env.MONGO_URL)
  await client.connect()
  const db = client.db(process.env.DB_NAME || 'nomadz_gear')
  const raw = await db.collection('gallery').find({}).sort({ createdAt: -1 }).toArray()
  await client.close()
  return raw.map(({ _id, ...g }) => g)
}

export default async function AdminGalleryPage() {
  const user = await requireAdmin()
  const items = await getGallery()
  return (<AdminShell user={user}><GalleryClient initial={items}/></AdminShell>)
}
export const dynamic = 'force-dynamic'
