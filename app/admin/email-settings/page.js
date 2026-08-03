import AdminShell from '@/components/nz/admin-shell'
import SettingsClient from './settings-client'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'

export default async function AdminEmailSettingsPage() {
  const c = await cookies()
  const session = c.get('nz_admin_session')?.value
  if (!session) redirect('/admin/login')
  return (
    <AdminShell>
      <SettingsClient/>
    </AdminShell>
  )
}
export const dynamic = 'force-dynamic'
