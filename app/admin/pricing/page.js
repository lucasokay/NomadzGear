import AdminShell from '@/components/nz/admin-shell'
import PricingClient from './pricing-client'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'

export default async function AdminPricingPage() {
  const c = await cookies()
  const session = c.get('nz_admin_session')?.value
  if (!session) redirect('/admin/login')
  return (
    <AdminShell>
      <PricingClient/>
    </AdminShell>
  )
}
export const dynamic = 'force-dynamic'
