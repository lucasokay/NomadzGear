import AdminShell from '@/components/nz/admin-shell'
import ThemeEditorClient from './theme-editor-client'
import { redirect, notFound } from 'next/navigation'
import { cookies } from 'next/headers'
import { isBuilderEnabled } from '@/lib/site-builder/feature-flag'
import { getTheme } from '@/lib/site-builder/store'

export default async function AdminThemeEditPage({ params }) {
  const c = await cookies()
  if (!c.get('nz_admin_session')?.value) redirect('/admin/login')
  if (!isBuilderEnabled()) redirect('/admin/site-builder')
  const { id } = await params
  const theme = await getTheme(id)
  if (!theme) notFound()
  return (
    <AdminShell>
      <ThemeEditorClient initialTheme={theme}/>
    </AdminShell>
  )
}
export const dynamic = 'force-dynamic'
