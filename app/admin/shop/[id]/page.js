import AdminShell from '@/components/nz/admin-shell'
import { requireAdmin } from '@/lib/require-admin'
import ProductForm from '../product-form'

export const dynamic = 'force-dynamic'

export default async function Page({ params }) {
  const user = await requireAdmin()
  const { id } = await params
  return (
    <AdminShell active="shop" user={user}>
      <ProductForm mode="edit" productId={id} />
    </AdminShell>
  )
}
