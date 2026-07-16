import { requireAdmin } from '@/lib/require-admin'
import AdminShell from '@/components/nz/admin-shell'
import CustomersClient from './customers-client'
import { MongoClient } from 'mongodb'

async function loadCustomers() {
  const client = new MongoClient(process.env.MONGO_URL)
  await client.connect()
  const db = client.db(process.env.DB_NAME || 'nomadz_gear')
  const raw = await db.collection('customers').find({}).sort({ createdAt: -1 }).limit(500).toArray()
  const customers = raw.map(({ _id, passwordHash, ...c }) => c)
  const ids = customers.map(c => c.id)
  const emails = customers.map(c => c.email)
  const orderStats = await db.collection('orders').aggregate([
    { $match: { $or: [{ customerId: { $in: ids } }, { customerEmail: { $in: emails } }] } },
    { $group: { _id: { $ifNull: ['$customerId', '$customerEmail'] }, orders: { $sum: 1 }, lastAt: { $max: '$createdAt' }, totalSpent: { $sum: '$totals.total' } } }
  ]).toArray()
  await client.close()
  const stats = Object.fromEntries(orderStats.map(s => [s._id, s]))
  return customers.map(c => ({ ...c, activity: stats[c.id] || stats[c.email] || { orders: 0, lastAt: null, totalSpent: 0 } }))
}

export default async function AdminCustomersPage() {
  const user = await requireAdmin()
  const customers = await loadCustomers()
  return (<AdminShell user={user}><CustomersClient initial={customers}/></AdminShell>)
}
export const dynamic = 'force-dynamic'
