import { requireAdmin } from '@/lib/require-admin'
import AdminShell from '@/components/nz/admin-shell'
import SettingsClient from './settings-client'
import { MongoClient } from 'mongodb'

async function getSettings() {
  const client = new MongoClient(process.env.MONGO_URL)
  await client.connect()
  const db = client.db(process.env.DB_NAME || 'nomadz_gear')
  const s = await db.collection('settings').findOne({ id: 'main' })
  await client.close()
  return s ? { venmo: s.venmo, cashapp: s.cashapp, zelle: s.zelle, hero: s.hero, businessInfo: s.businessInfo } : {
    venmo: process.env.PAYMENT_VENMO || '@ashleyvvhite',
    cashapp: process.env.PAYMENT_CASHAPP || '$techsnooty',
    zelle: process.env.PAYMENT_ZELLE || '714-914-1272',
    hero: { headline: 'Premium Custom Apparel & DTF Printing', subheadline: 'High-quality custom apparel printed locally in St. Louis.' },
    businessInfo: { phone: '', email: '', address: 'St. Louis, MO', hours: 'Mon–Fri 9–6' }
  }
}

export default async function SettingsPage() {
  const user = await requireAdmin()
  const settings = await getSettings()
  return (<AdminShell user={user}><SettingsClient initial={settings}/></AdminShell>)
}
export const dynamic = 'force-dynamic'
