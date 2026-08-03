import AdminShell from '@/components/nz/admin-shell'
import TemplatesClient from './templates-client'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'

export default async function AdminEmailTemplatesPage() {
  const c = await cookies()
  const session = c.get('nz_admin_session')?.value
  if (!session) redirect('/admin/login')
  return (
    <AdminShell>
      <TemplatesClient/>
    </AdminShell>
  )
}
export const dynamic = 'force-dynamic'
