import { requireAdmin } from '@/lib/require-admin'
import AdminShell from '@/components/nz/admin-shell'
import MessagesClient from './messages-client'

export default async function AdminMessagesPage() {
  const user = await requireAdmin()
  return (<AdminShell user={user}><MessagesClient/></AdminShell>)
}
export const dynamic = 'force-dynamic'
