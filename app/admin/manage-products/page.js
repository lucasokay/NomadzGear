import AdminShell from '@/components/nz/admin-shell'
import ManageClient from './manage-client'

export const dynamic = 'force-dynamic'

export default function Page() {
  return (
    <AdminShell active="manage-products">
      <ManageClient />
    </AdminShell>
  )
}
