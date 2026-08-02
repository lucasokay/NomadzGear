import AdminShell from '@/components/nz/admin-shell'
import { requireAdmin } from '@/lib/require-admin'
import CategoriesClient from './categories-client'

export const dynamic = 'force-dynamic'

export default async function Page() {
  const user = await requireAdmin()
  return (
    <AdminShell active="shop" user={user}>
      <CategoriesClient />
    </AdminShell>
  )
}
