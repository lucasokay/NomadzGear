import AdminShell from '@/components/nz/admin-shell'
import EditClient from './edit-client'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { isBuilderEnabled } from '@/lib/site-builder/feature-flag'

export default async function AdminSiteBuilderEditPage({ params }) {
  const c = await cookies()
  const session = c.get('nz_admin_session')?.value
  if (!session) redirect('/admin/login')
  if (!isBuilderEnabled()) redirect('/admin/site-builder')
  const { id } = await params
  return <AdminShell><EditClient pageId={id}/></AdminShell>
}
export const dynamic = 'force-dynamic'
