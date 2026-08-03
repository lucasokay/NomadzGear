import AdminShell from '@/components/nz/admin-shell'
import BuilderListClient from './list-client'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { isBuilderEnabled } from '@/lib/site-builder/feature-flag'

export default async function AdminSiteBuilderPage() {
  const c = await cookies()
  const session = c.get('nz_admin_session')?.value
  if (!session) redirect('/admin/login')
  const enabled = isBuilderEnabled()
  return (
    <AdminShell>
      {enabled ? <BuilderListClient/> : (
        <div className="nz-card p-8 text-center">
          <div className="text-[11px] tracking-[0.28em] uppercase text-[#A52443] mb-2">Site Builder</div>
          <h1 className="text-2xl font-semibold mb-2">Not enabled in this environment</h1>
          <p className="text-white/60 text-sm max-w-lg mx-auto">
            The Visual Site Builder is behind the <code className="font-mono text-white/80">SITE_BUILDER_ENABLED</code> feature flag.
            It is <b>ON</b> in preview and <b>OFF</b> in production until you’re ready to migrate the live site.
          </p>
        </div>
      )}
    </AdminShell>
  )
}
export const dynamic = 'force-dynamic'
