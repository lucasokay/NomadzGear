import AdminShell from '@/components/nz/admin-shell'
import TaxClient from './tax-client'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'

export default async function AdminTaxPage() {
  const c = await cookies()
  const session = c.get('nz_admin_session')?.value
  if (!session) redirect('/admin/login')
  return (
    <AdminShell>
      <TaxClient/>
    </AdminShell>
  )
}
export const dynamic = 'force-dynamic'
