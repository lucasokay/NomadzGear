import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { verifyToken, ADMIN_COOKIE } from './auth'

export async function requireAdmin() {
  const c = await cookies()
  const token = c.get(ADMIN_COOKIE)?.value
  const user = verifyToken(token)
  if (!user) redirect('/admin/login')
  return user
}

export async function getAdmin() {
  const c = await cookies()
  const token = c.get(ADMIN_COOKIE)?.value
  return verifyToken(token)
}
