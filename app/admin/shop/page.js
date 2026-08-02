import AdminShell from '@/components/nz/admin-shell'
import { requireAdmin } from '@/lib/require-admin'
import ShopListClient from './shop-list-client'

export const dynamic = 'force-dynamic'

export default async function Page() {
  const user = await requireAdmin()
  return (
    <AdminShell active="shop" user={user}>
      <ShopListClient />
    </AdminShell>
  )
}
