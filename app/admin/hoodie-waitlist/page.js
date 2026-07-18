import AdminShell from '@/components/nz/admin-shell'
import WaitlistClient from './waitlist-client'

export const dynamic = 'force-dynamic'

export default function Page() {
  return (
    <AdminShell active="hoodie-waitlist">
      <WaitlistClient />
    </AdminShell>
  )
}
