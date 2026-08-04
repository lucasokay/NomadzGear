import AdminShell from '@/components/nz/admin-shell'
import TransferPricingClient from './client'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'

export const dynamic = 'force-dynamic'

export default async function AdminTransferPricingPage() {
  const c = await cookies()
  const session = c.get('nz_admin_session')?.value
  if (!session) redirect('/admin/login')
  return (
    <AdminShell>
      <TransferPricingClient/>
    </AdminShell>
  )
}
