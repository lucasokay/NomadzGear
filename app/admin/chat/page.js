import { requireAdmin } from '@/lib/require-admin'
import AdminShell from '@/components/nz/admin-shell'
import ChatClient from './chat-client'
import { MongoClient } from 'mongodb'

async function getConversations() {
  const client = new MongoClient(process.env.MONGO_URL)
  await client.connect()
  const db = client.db(process.env.DB_NAME || 'nomadz_gear')
  const raw = await db.collection('conversations').find({}).sort({ lastAt: -1 }).limit(200).toArray()
  await client.close()
  return raw.map(({ _id, ...c }) => c)
}

export default async function AdminChatPage() {
  const user = await requireAdmin()
  const convos = await getConversations()
  return (<AdminShell user={user}><ChatClient initial={convos}/></AdminShell>)
}
export const dynamic = 'force-dynamic'
