import { requireAdmin } from '@/lib/require-admin'
import AdminShell from '@/components/nz/admin-shell'
import { MongoClient } from 'mongodb'
import { Suspense } from 'react'
import OrdersClient from './orders-client'

async function getOrders() {
  const client = new MongoClient(process.env.MONGO_URL)
  await client.connect()
  const db = client.db(process.env.DB_NAME || 'nomadz_gear')
  const raw = await db.collection('orders').find({}).sort({ createdAt: -1 }).toArray()
  await client.close()
  return raw.map(({ _id, ...o }) => o)
}

export default async function OrdersPage() {
  const user = await requireAdmin()
  const orders = await getOrders()
  return (<AdminShell user={user}><Suspense fallback={<div className="text-white/50">Loading orders…</div>}><OrdersClient initialOrders={orders} /></Suspense></AdminShell>)
}
export const dynamic = 'force-dynamic'
