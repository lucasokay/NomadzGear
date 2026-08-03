import AdminShell from '@/components/nz/admin-shell'
import BlastClient from './blast-client'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'

export default async function AdminMessageBlastPage() {
  const c = await cookies()
  const session = c.get('nz_admin_session')?.value
  if (!session) redirect('/admin/login')
  return (<AdminShell><BlastClient/></AdminShell>)
}
export const dynamic = 'force-dynamic'
