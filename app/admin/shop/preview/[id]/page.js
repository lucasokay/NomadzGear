import { requireAdmin } from '@/lib/require-admin'
import PreviewClient from './preview-client'

export const dynamic = 'force-dynamic'

export default async function Page({ params }) {
  await requireAdmin()
  const { id } = await params
  return <PreviewClient productId={id} />
}
