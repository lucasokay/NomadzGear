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
  const [orders, designs, quotes, messages] = await Promise.all([
    db.collection('orders').find({}).sort({ createdAt: -1 }).toArray(),
    db.collection('designs').find({}).sort({ createdAt: -1 }).toArray(),
    db.collection('quotes').find({}).sort({ createdAt: -1 }).toArray(),
    db.collection('contact_messages').find({ read: { $ne: true } }).limit(500).toArray().catch(()=>[]),
  ])
  await client.close()

  // Paid Revenue and the "orders paid" count must survive later fulfillment status
  // changes (completed / shipped / delivered / in_production …). Match the exact
  // logic used by /api/admin/stats: an order is "paid" when paymentStatus === 'paid'
  // OR paidAt is set OR status === 'paid'; refunded / cancelled orders are
  // excluded regardless of which of those three fields is set.
  const isPaidOrder = (o) => (
    (o.paymentStatus === 'paid' || o.paidAt || o.status === 'paid') &&
    o.paymentStatus !== 'refunded' &&
    o.status !== 'refunded' &&
    o.status !== 'cancelled'
  )
  const paidOrders = orders.filter(isPaidOrder)
  const revPaid    = paidOrders.reduce((s,o)=>s + (o.totals?.total||0), 0)
  const revPending = orders.filter(o=>o.status==='pending_payment' || o.status==='pending_verification').reduce((s,o)=>s + (o.totals?.total||0), 0)
  const countBy = (s) => orders.filter(o=>o.status===s).length
  const qCountBy = (s) => quotes.filter(q=>q.status===s).length
  return {
    totalOrders: orders.length,
    // "orders paid" must use the same rule as revPaid (any paid order that
    // has since been shipped / delivered / completed still counts).
    paidCount: paidOrders.length,
    pendingPayment: countBy('pending_payment'),
    pendingVerification: countBy('pending_verification'),
    inProduction: countBy('in_production'),
    readyForPickup: countBy('ready_for_pickup'),
    shipped: countBy('shipped'),
    completed: countBy('completed'),
    unpaidOrders: orders.filter(o=>['pending_payment','pending_verification','pending_admin_approval','approved_awaiting_payment'].includes(o.status)).length,
    revPaid, revPending,
    aov: orders.length ? (revPaid + revPending) / orders.length : 0,
    designsCount: designs.length,
    quotesTotal: quotes.length,
    openQuotes: quotes.filter(q => ['draft','sent','viewed','link_sent'].includes(q.status)).length,
    acceptedQuotes: qCountBy('accepted'),
    paidQuotes: qCountBy('paid'),
    unreadMessages: messages.length || 0,
    recentOrders: orders.slice(0, 6).map(({ _id, ...o }) => o),
    recentQuotes: quotes.slice(0, 5).map(({ _id, ...q }) => ({ code: q.code, customerName: q.customerName, customerEmail: q.customerEmail, createdAt: q.createdAt, total: q.totals?.total, status: q.status })),
    recentDesigns: designs.slice(0, 5).map(({ _id, ...d }) => ({ code: d.code, config: d.config, createdAt: d.createdAt, total: d.quote?.total })),
  }
}

function StatCard({ icon: Icon, label, value, sub, accent, href, badge }) {
  const inner = (
    <>
      {accent && <div className="absolute -top-12 -right-12 w-32 h-32 rounded-full" style={{background:'radial-gradient(circle,#7A102855,transparent 70%)'}}/>}
      {badge && Number(badge) > 0 && (
        <span className="absolute top-3 right-3 min-w-[20px] h-5 px-1.5 rounded-full bg-[#A52443] text-white text-[10px] font-bold flex items-center justify-center">{badge}</span>
      )}
      <div className="relative">
        <div className="flex items-center justify-between text-white/50 text-xs"><span>{label}</span><Icon className="w-4 h-4 text-[#A52443]"/></div>
        <div className="mt-3 text-3xl font-semibold nz-text-gradient">{value}</div>
        {sub && <div className="text-xs text-white/50 mt-1">{sub}</div>}
      </div>
    </>
  )
  const cls = "nz-card p-5 relative overflow-hidden transition hover:border-[#A52443]/50"
  return href ? <Link href={href} className={`${cls} block`}>{inner}</Link> : <div className={cls}>{inner}</div>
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
        <StatCard icon={DollarSign}    label="Paid Revenue"      value={`$${s.revPaid.toFixed(2)}`}    sub={`${s.paidCount} orders paid`} accent href="/admin/orders?tab=orders" />
        <StatCard icon={TrendingUp}    label="Pending Revenue"   value={`$${s.revPending.toFixed(2)}`} sub={`${s.pendingPayment + s.pendingVerification} to verify`} href="/admin/orders" />
        <StatCard icon={ShoppingCart}  label="Total Orders"      value={s.totalOrders}                 sub={`AOV $${s.aov.toFixed(2)}`} href="/admin/orders" />
        <StatCard icon={ClipboardList} label="Open Quotes"       value={s.openQuotes}                  sub={`${s.quotesTotal} total quotes`} href="/admin/orders?tab=quotes" badge={s.openQuotes} />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4">
        <StatCard icon={Clock}        label="Unpaid orders"        value={s.unpaidOrders}      href="/admin/orders?tab=orders" badge={s.unpaidOrders} />
        <StatCard icon={Package}      label="In production"        value={s.inProduction}      href="/admin/orders?tab=orders" />
        <StatCard icon={CheckCircle2} label="Ready for pickup"     value={s.readyForPickup}    href="/admin/orders?tab=orders" badge={s.readyForPickup} />
        <StatCard icon={Activity}     label="Unread messages"      value={s.unreadMessages}    href="/admin/messages" badge={s.unreadMessages} />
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
            <div className="text-sm font-semibold">Recent customer quotes</div>
            <Link href="/admin/orders?tab=quotes" className="text-xs text-[#A52443] hover:underline">View all</Link>
          </div>
          {s.recentQuotes.length === 0 ? (
            <div className="text-white/40 text-sm py-6 text-center">No quotes yet.</div>
          ) : (
            <div className="space-y-2">
              {s.recentQuotes.map(q => (
                <Link key={q.code} href={`/admin/orders?tab=quotes`} className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/5 hover:bg-white/[0.06]">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{q.code} · <span className="text-white/60 text-sm">{q.customerName}</span></div>
                    <div className="text-xs text-white/50 mt-0.5 truncate">{q.customerEmail} · {new Date(q.createdAt).toLocaleString()}</div>
                  </div>
                  <div className="text-right shrink-0 ml-3">
                    <div className="font-semibold">${(q.total||0).toFixed(2)}</div>
                    <span className="inline-block text-[10px] px-2 py-0.5 rounded-full border text-white/70 bg-white/10 border-white/20 mt-0.5">{q.status || 'draft'}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  )
}

export const dynamic = 'force-dynamic'
