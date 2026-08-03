// Live Home · admin editor entry point.
// Server-only wrapper — the actual UI is a client component below.
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import LiveHomeClient from './live-home-client'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Live Home Editor · Nomadz Gear' }

export default async function LiveHomePage() {
  const c = await cookies()
  if (!c.get('nz_admin_session')?.value) redirect('/admin/login?next=/admin/site-builder/live-home')
  return <LiveHomeClient/>
}
