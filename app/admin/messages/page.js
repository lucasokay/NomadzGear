import AdminShell from '@/components/nz/admin-shell'
import InboxClient from './inbox-client'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'

export default async function AdminMessagesPage() {
  const c = await cookies()
  const session = c.get('nz_admin_session')?.value
  if (!session) redirect('/admin/login')
  return (
    <AdminShell>
      <InboxClient/>
    </AdminShell>
  )
}
export const dynamic = 'force-dynamic'
