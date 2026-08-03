import AdminShell from '@/components/nz/admin-shell'
import DeliveryLogsClient from './delivery-logs-client'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'

export default async function AdminDeliveryLogsPage() {
  const c = await cookies()
  const session = c.get('nz_admin_session')?.value
  if (!session) redirect('/admin/login')
  return (
    <AdminShell>
      <DeliveryLogsClient/>
    </AdminShell>
  )
}
export const dynamic = 'force-dynamic'
