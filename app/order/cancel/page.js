import Link from 'next/link'
import { XCircle, ArrowRight } from 'lucide-react'
import NzNav from '@/components/nz/nav'

export default function OrderCancel() {
  return (
    <div className="min-h-screen nz-ambient">
      <NzNav />
      <div className="pt-32 pb-16 max-w-lg mx-auto px-5">
        <div className="nz-card p-8 text-center">
          <div className="mx-auto w-14 h-14 rounded-2xl flex items-center justify-center mb-4 bg-white/5 border border-white/10"><XCircle className="w-7 h-7 text-white/70"/></div>
          <h1 className="text-3xl font-semibold nz-text-gradient">Payment cancelled</h1>
          <p className="text-white/60 text-sm mt-2">No worries — your cart is still saved. Try again or use Venmo / Zelle / Cash App instead.</p>
          <div className="mt-6 flex gap-2">
            <Link href="/checkout" className="nz-orange-btn flex-1 py-2.5 rounded-full text-sm text-center inline-flex items-center justify-center gap-2">Return to checkout <ArrowRight className="w-4 h-4"/></Link>
            <Link href="/studio" className="nz-ghost-btn flex-1 py-2.5 rounded-full text-sm text-center">Keep designing</Link>
          </div>
        </div>
      </div>
    </div>
  )
}
