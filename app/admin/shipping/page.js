import AdminShell from '@/components/nz/admin-shell'
import { requireAdmin } from '@/lib/require-admin'
import ShippingAdminClient from './shipping-admin-client'

export const dynamic = 'force-dynamic'

export default async function Page() {
  const user = await requireAdmin()
  return (
    <AdminShell active="shipping" user={user}>
      <ShippingAdminClient />
    </AdminShell>
  )
}
