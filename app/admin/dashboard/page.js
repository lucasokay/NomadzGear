import { requireAdmin } from '@/lib/require-admin'
import AdminShell from '@/components/nz/admin-shell'
import { MongoClient } from 'mongodb'
import { DollarSign, ShoppingCart, ClipboardList, Package, TrendingUp, Clock, Activity, CheckCircle2 } from 'lucide-react'
import Link from 'next/link'
import ResetSiteButton from './reset-btn'

async function getStats() {
  const client = new MongoClient(process.env.MONGO_URL)
  await client.connect()
  const db = client.db(process.env.DB_NAME || 'nomadz_gear')
  const orders = await db.collection('orders').find({}).sort({ createdAt: -1 }).toArray()
  const designs = await db.collection('designs').find({}).sort({ createdAt: -1 }).toArray()
  await client.close()

  const revPaid    = orders.filter(o=>o.status==='paid').reduce((s,o)=>s + (o.totals?.total||0), 0)
  const revPending = orders.filter(o=>o.status==='pending_payment' || o.status==='pending_verification').reduce((s,o)=>s + (o.totals?.total||0), 0)
  const countBy = (s) => orders.filter(o=>o.status===s).length
  return {
    totalOrders: orders.length,
    paidCount: countBy('paid'),
    pendingPayment: countBy('pending_payment'),
    pendingVerification: countBy('pending_verification'),
    inProduction: countBy('in_production'),
    completed: countBy('completed'),
    revPaid, revPending,
    aov: orders.length ? (revPaid + revPending) / orders.length : 0,
    designsCount: designs.length,
    recentOrders: orders.slice(0, 6).map(({ _id, ...o }) => o),
    recentDesigns: designs.slice(0, 5).map(({ _id, ...d }) => ({ code: d.code, config: d.config, createdAt: d.createdAt, total: d.quote?.total })),
  }
}

function StatCard({ icon: Icon, label, value, sub, accent }) {
  return (
    <div className="nz-card p-5 relative overflow-hidden">
      {accent && <div className="absolute -top-12 -right-12 w-32 h-32 rounded-full" style={{background:'radial-gradient(circle,#7A102855,transparent 70%)'}}/>}
      <div className="relative">
        <div className="flex items-center justify-between text-white/50 text-xs"><span>{label}</span><Icon className="w-4 h-4 text-[#A52443]"/></div>
        <div className="mt-3 text-3xl font-semibold nz-text-gradient">{value}</div>
        {sub && <div className="text-xs text-white/50 mt-1">{sub}</div>}
      </div>
    </div>
  )
}

const STATUS_STYLES = {
  pending_payment:      'text-yellow-300 bg-yellow-500/10 border-yellow-500/30',
  pending_verification: 'text-orange-300 bg-orange-500/10 border-orange-500/30',
  pending_admin_approval:   'text-fuchsia-300 bg-fuchsia-500/10 border-fuchsia-500/30',
  approved_awaiting_payment:'text-teal-300 bg-teal-500/10 border-teal-500/30',
  paid:                 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  in_production:        'text-blue-300 bg-blue-500/10 border-blue-500/30',
  ready_for_pickup:     'text-purple-300 bg-purple-500/10 border-purple-500/30',
  shipped:              'text-cyan-300 bg-cyan-500/10 border-cyan-500/30',
  completed:            'text-white/80 bg-white/10 border-white/20',
  cancelled:            'text-red-300 bg-red-500/10 border-red-500/30',
}

export default async function DashboardPage() {
  const user = await requireAdmin()
  const s = await getStats()

  return (
    <AdminShell user={user}>
      <div className="mb-8 flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Dashboard</div>
          <h1 className="mt-2 nz-display text-4xl md:text-5xl leading-[0.9] text-white">WELCOME BACK, {String(user.u).toUpperCase()}<span className="text-[#A52443]">.</span></h1>
          <p className="text-[#B7B7B7] mt-2 text-sm">Live view of orders, revenue, and quote requests.</p>
        </div>
        <ResetSiteButton/>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={DollarSign} label="Paid Revenue"      value={`$${s.revPaid.toFixed(2)}`}    sub={`${s.paidCount} orders paid`} accent />
        <StatCard icon={TrendingUp} label="Pending Revenue"   value={`$${s.revPending.toFixed(2)}`} sub={`${s.pendingPayment + s.pendingVerification} to verify`} />
        <StatCard icon={ShoppingCart} label="Total Orders"    value={s.totalOrders}                 sub={`AOV $${s.aov.toFixed(2)}`} />
        <StatCard icon={ClipboardList} label="Quote Requests" value={s.designsCount}                sub="Saved designs" />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4">
        <StatCard icon={Clock}        label="Pending payment"      value={s.pendingPayment} />
        <StatCard icon={Activity}     label="Pending verification" value={s.pendingVerification} />
        <StatCard icon={Package}      label="In production"        value={s.inProduction} />
        <StatCard icon={CheckCircle2} label="Completed"            value={s.completed} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4 mt-8">
        <div className="nz-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="text-sm font-semibold">Recent orders</div>
            <Link href="/admin/orders" className="text-xs text-[#A52443] hover:underline">View all</Link>
          </div>
          {s.recentOrders.length === 0 ? (
            <div className="text-white/40 text-sm py-6 text-center">No orders yet.</div>
          ) : (
            <div className="space-y-2">
              {s.recentOrders.map(o => (
                <Link key={o.id} href={`/admin/orders?open=${o.id}`} className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/5 hover:bg-white/[0.06]">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{o.code} · <span className="text-white/60 text-sm">{o.contact?.name || 'Anonymous'}</span></div>
                    <div className="text-xs text-white/50 mt-0.5">{o.method?.toUpperCase()} · {new Date(o.createdAt).toLocaleString()}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold">${(o.totals?.total||0).toFixed(2)}</div>
                    <span className={`inline-block text-[10px] px-2 py-0.5 rounded-full border ${STATUS_STYLES[o.status]||'text-white/70 bg-white/10 border-white/20'}`}>{(o.status||'').replace('_',' ')}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="nz-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="text-sm font-semibold">Recent quote requests</div>
            <Link href="/admin/designs" className="text-xs text-[#A52443] hover:underline">View all</Link>
          </div>
          {s.recentDesigns.length === 0 ? (
            <div className="text-white/40 text-sm py-6 text-center">No quotes yet.</div>
          ) : (
            <div className="space-y-2">
              {s.recentDesigns.map(d => (
                <div key={d.code} className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/5">
                  <div>
                    <div className="font-medium">{d.code}</div>
                    <div className="text-xs text-white/50">{d.config?.productId} · qty {d.config?.quantity} · {new Date(d.createdAt).toLocaleString()}</div>
                  </div>
                  <div className="font-semibold">${(d.total||0).toFixed(2)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  )
}

export const dynamic = 'force-dynamic'
