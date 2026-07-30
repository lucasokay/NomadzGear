import { requireAdmin } from '@/lib/require-admin'
import AdminShell from '@/components/nz/admin-shell'
import { MongoClient } from 'mongodb'
import { Suspense } from 'react'
import OrdersClient from './orders-client'

async function getOrdersAndQuotes() {
  const client = new MongoClient(process.env.MONGO_URL)
  await client.connect()
  const db = client.db(process.env.DB_NAME || 'nomadz_gear')
  const [orders, quotes] = await Promise.all([
    db.collection('orders').find({}).sort({ createdAt: -1 }).toArray(),
    db.collection('quotes').find({}).sort({ createdAt: -1 }).limit(500).toArray(),
  ])
  await client.close()
  return {
    orders: orders.map(({ _id, ...o }) => o),
    quotes: quotes.map(({ _id, ...q }) => q),
  }
}

export default async function OrdersPage() {
  const user = await requireAdmin()
  const { orders, quotes } = await getOrdersAndQuotes()
  return (<AdminShell user={user}><Suspense fallback={<div className="text-white/50">Loading orders…</div>}><OrdersClient initialOrders={orders} initialQuotes={quotes} /></Suspense></AdminShell>)
}
export const dynamic = 'force-dynamic'
