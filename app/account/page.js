'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { User, LogOut, Package, Clock, ShieldCheck, CreditCard, DollarSign, Copy, Loader2, Check, X, ArrowRight, Sparkles, Bell } from 'lucide-react'
import NzNav from '@/components/nz/nav'
import ReviewWrite from '@/components/nz/review-write'
import { useCustomer } from '@/lib/customer'

const STATUS_LABEL = {
  pending_payment: 'Awaiting payment',
  pending_verification: 'Payment verification',
  pending_admin_approval: 'Waiting for admin approval',
  approved_awaiting_payment: 'Approved — Ready to pay',
  paid: 'Paid',
  in_production: 'In production',
  ready_for_pickup: 'Ready for pickup',
  shipped: 'Shipped',
  completed: 'Completed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
}
const STATUS_STYLES = {
  pending_payment:          'text-yellow-300 bg-yellow-500/10 border-yellow-500/30',
  pending_verification:     'text-orange-300 bg-orange-500/10 border-orange-500/30',
  pending_admin_approval:   'text-fuchsia-300 bg-fuchsia-500/10 border-fuchsia-500/30',
  approved_awaiting_payment:'text-teal-300 bg-teal-500/10 border-teal-500/30',
  paid:                 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  in_production:        'text-blue-300 bg-blue-500/10 border-blue-500/30',
  ready_for_pickup:     'text-purple-300 bg-purple-500/10 border-purple-500/30',
  shipped:              'text-cyan-300 bg-cyan-500/10 border-cyan-500/30',
  completed:            'text-white/80 bg-white/10 border-white/20',
  cancelled:            'text-red-300 bg-red-500/10 border-red-500/30',
  refunded:             'text-pink-300 bg-pink-500/10 border-pink-500/30',
}

const PAY_METHODS = [
  { id: 'stripe',  label: 'Card / Apple Pay / Google Pay', icon: CreditCard },
  { id: 'venmo',   label: 'Venmo',    icon: DollarSign },
  { id: 'cashapp', label: 'Cash App', icon: DollarSign },
  { id: 'zelle',   label: 'Zelle',    icon: DollarSign },
]

export default function AccountPage() {
  const router = useRouter()
  const { customer, loading, logout } = useCustomer()
  const [orders, setOrders] = useState([])
  const [ordersLoading, setOrdersLoading] = useState(true)
  const [payFor, setPayFor] = useState(null) // order to pay
  const [payMethod, setPayMethod] = useState('stripe')
  const [manualCode, setManualCode] = useState('')
  const [paying, setPaying] = useState(false)
  const [error, setError] = useState(null)
  const [payTo, setPayTo] = useState({ venmo: '@ashleyvvhite', cashapp: '$techsnooty', zelle: '714-914-1272' })
  const [notifications, setNotifications] = useState([])
  const [showNotifications, setShowNotifications] = useState(false)

  const loadNotifications = async () => {
    try {
      const r = await fetch('/api/notifications', { cache: 'no-store' })
      if (r.ok) { const j = await r.json(); setNotifications(j.notifications || []) }
    } catch(_) {}
  }
  const markAllRead = async () => {
    try {
      await fetch('/api/notifications/mark-read', { method: 'POST' })
      setNotifications(prev => prev.map(n => ({ ...n, read: true })))
    } catch(_) {}
  }

  useEffect(() => {
    if (!loading && !customer) router.replace('/login?next=/account')
  }, [loading, customer, router])

  const loadOrders = async () => {
    setOrdersLoading(true)
    try {
      const r = await fetch('/api/auth/orders', { cache: 'no-store' })
      if (r.ok) { const j = await r.json(); setOrders(j.orders || []) }
    } finally { setOrdersLoading(false) }
  }

  useEffect(() => {
    if (customer) {
      loadOrders()
      loadNotifications()
      fetch('/api/settings/public').then(r=>r.json()).then(j => setPayTo({ venmo: j.venmo, cashapp: j.cashapp, zelle: j.zelle })).catch(()=>{})
    }
  }, [customer])

  const doLogout = async () => { await logout(); router.push('/') }

  const openPay = (o) => { setPayFor(o); setPayMethod('stripe'); setManualCode(''); setError(null) }
  const closePay = () => { setPayFor(null); setError(null) }

  const submitPay = async () => {
    setError(null); setPaying(true)
    try {
      const body = { orderId: payFor.id, method: payMethod }
      if (payMethod !== 'stripe') body.confirmationCode = manualCode
      const r = await fetch('/api/checkout/custom/pay', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify(body)
      })
      const j = await r.json()
      if (r.ok) {
        if (j.url) { window.location.href = j.url; return }
        await loadOrders()
        closePay()
      } else setError(j.error || 'Payment failed')
    } catch { setError('Network error') }
    setPaying(false)
  }

  if (loading || !customer) {
    return (<div className="min-h-screen nz-ambient"><NzNav/><div className="pt-40 text-center text-white/50"><Loader2 className="w-6 h-6 animate-spin inline-block"/></div></div>)
  }

  const pendingApproval = orders.filter(o => o.method === 'custom' && o.status === 'pending_admin_approval')
  const approvedToPay   = orders.filter(o => o.method === 'custom' && o.status === 'approved_awaiting_payment')
  const others          = orders.filter(o => !(o.method === 'custom' && ['pending_admin_approval','approved_awaiting_payment'].includes(o.status)))

  return (
    <div className="min-h-screen nz-ambient">
      <NzNav />
      <div className="pt-28 pb-16 max-w-6xl mx-auto px-5">
        <div className="mb-8 flex items-end justify-between gap-4 flex-wrap">
          <div>
            <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">My Account</div>
            <h1 className="mt-1 text-4xl md:text-5xl font-semibold nz-text-gradient">Hi, {customer.name?.split(' ')[0] || 'friend'}.</h1>
            <p className="text-white/60 text-sm mt-1">{customer.email}</p>
          </div>
          <button onClick={doLogout} className="nz-ghost-btn px-4 py-2 rounded-full text-sm inline-flex items-center gap-1.5"><LogOut className="w-3.5 h-3.5"/>Sign out</button>
        </div>

        {/* Notifications from admin */}
        {notifications.length > 0 && (
          <div className="mb-6">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#A52443]"/>
                <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Messages · {notifications.filter(n=>!n.read).length} unread</div>
              </div>
              {notifications.some(n=>!n.read) && (
                <button onClick={markAllRead} className="text-[11px] text-white/60 hover:text-white tracking-wide">Mark all read</button>
              )}
            </div>
            <div className="space-y-2">
              {notifications.slice(0, 6).map(n => (
                <div key={n.id} className={`nz-card p-4 flex items-start gap-3 ${!n.read ? 'border-[rgba(122,16,40,0.55)]' : ''}`}>
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${!n.read ? 'bg-[rgba(122,16,40,0.20)] border border-[rgba(122,16,40,0.55)]' : 'bg-white/5 border border-white/10'}`}>
                    <Bell className="w-4 h-4 text-[#A52443]"/>
                  </div>
                  <div className="min-w-0 flex-1">
                    {n.title && <div className="font-semibold text-sm">{n.title}</div>}
                    <div className="text-sm text-[#B7B7B7] whitespace-pre-wrap break-words">{n.body}</div>
                    <div className="text-[10px] text-white/40 mt-1.5 tracking-wide">{n.createdAt ? new Date(n.createdAt).toLocaleString() : ''}</div>
                  </div>
                  {!n.read && <span className="w-2 h-2 rounded-full bg-[#A52443] mt-2 shrink-0"/>}
                </div>
              ))}
              {notifications.length > 6 && (
                <div className="text-xs text-white/40 text-center pt-1">+ {notifications.length - 6} older messages</div>
              )}
            </div>
          </div>
        )}

        {/* Approved custom offers - ready to pay */}
        {approvedToPay.length > 0 && (
          <div className="mb-6">
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="w-4 h-4 text-[#A52443]"/>
              <div className="text-xs uppercase tracking-widest text-[#A52443]">Approved offers · ready to pay</div>
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              {approvedToPay.map(o => (
                <motion.div key={o.id} initial={{opacity:0, y:8}} animate={{opacity:1, y:0}} className="nz-card p-5 relative overflow-hidden border-[#A52443]/40">
                  <div className="absolute -top-16 -right-16 w-40 h-40 rounded-full" style={{background:'radial-gradient(circle,#7A102855,transparent 70%)'}}/>
                  <div className="relative">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-[11px] text-white/50 uppercase tracking-widest">Order · {o.code}</div>
                        <div className="text-2xl font-semibold mt-1">${o.totals?.total?.toFixed(2)}</div>
                        {o.notes && <div className="text-xs text-white/60 mt-1 italic">“{o.notes}”</div>}
                        <div className="text-xs text-white/50 mt-2">Approved · {o.items?.length || 0} item{(o.items?.length||0)!==1?'s':''}</div>
                      </div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border ${STATUS_STYLES[o.status]}`}>Ready to pay</span>
                    </div>
                    <button onClick={()=>openPay(o)} className="nz-orange-btn w-full mt-4 py-3 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium">
                      Pay ${o.totals?.total?.toFixed(2)} <ArrowRight className="w-4 h-4"/>
                    </button>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        )}

        {/* Pending approval */}
        {pendingApproval.length > 0 && (
          <div className="mb-6">
            <div className="flex items-center gap-2 mb-3">
              <Clock className="w-4 h-4 text-white/50"/>
              <div className="text-xs uppercase tracking-widest text-white/50">Pending admin approval</div>
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              {pendingApproval.map(o => (
                <div key={o.id} className="nz-card p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[11px] text-white/50 uppercase tracking-widest">Order · {o.code}</div>
                      <div className="text-2xl font-semibold mt-1">${o.totals?.total?.toFixed(2)}</div>
                      {o.notes && <div className="text-xs text-white/60 mt-1 italic">“{o.notes}”</div>}
                    </div>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full border ${STATUS_STYLES[o.status]}`}>Waiting</span>
                  </div>
                  <div className="text-xs text-white/50 mt-3">We’re reviewing your custom offer. You’ll see it here once approved.</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Leave a review */}
        {orders.some(o => ['paid','shipped','completed','ready_for_pickup'].includes(o.status)) && (
          <div className="mb-6">
            <ReviewWrite/>
          </div>
        )}

        {/* Regular order history */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Package className="w-4 h-4 text-white/50"/>
            <div className="text-xs uppercase tracking-widest text-white/50">Order history</div>
          </div>          {ordersLoading ? (
            <div className="nz-card p-10 text-center text-white/50"><Loader2 className="w-5 h-5 animate-spin inline-block"/></div>
          ) : others.length === 0 && pendingApproval.length === 0 && approvedToPay.length === 0 ? (
            <div className="nz-card p-10 text-center">
              <Package className="w-10 h-10 mx-auto text-white/40"/>
              <div className="mt-3 text-lg font-medium">No orders yet.</div>
              <div className="text-white/60 text-sm mt-1">Head to the studio to design your first piece.</div>
              <Link href="/studio" className="nz-orange-btn inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm mt-5">Open Designer Studio <ArrowRight className="w-4 h-4"/></Link>
            </div>
          ) : others.length === 0 ? (
            <div className="text-white/40 text-sm py-4">No past orders yet.</div>
          ) : (
            <div className="nz-card overflow-hidden">
              {others.map(o => (
                <div key={o.id} className="grid grid-cols-12 gap-3 px-5 py-3.5 border-b border-white/5 last:border-b-0">
                  <div className="col-span-4">
                    <div className="font-semibold">{o.code}</div>
                    <div className="text-xs text-white/50">{new Date(o.createdAt).toLocaleString()}</div>
                  </div>
                  <div className="col-span-3 text-sm text-white/70 uppercase text-xs self-center">{o.method}</div>
                  <div className="col-span-2 font-semibold self-center">${(o.totals?.total||0).toFixed(2)}</div>
                  <div className="col-span-3 self-center">
                    <span className={`text-[10px] px-2 py-0.5 rounded-full border ${STATUS_STYLES[o.status]||'text-white/70 bg-white/10 border-white/20'}`}>{STATUS_LABEL[o.status] || o.status}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Pay modal for approved custom offer */}
      <AnimatePresence>
        {payFor && (
          <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-md flex items-center justify-center p-4" onClick={closePay}>
            <motion.div initial={{scale:0.95, y:20, opacity:0}} animate={{scale:1, y:0, opacity:1}} exit={{scale:0.95, opacity:0}} onClick={e=>e.stopPropagation()} className="nz-card max-w-lg w-full p-6 relative overflow-hidden max-h-[90vh] overflow-y-auto">
              <div className="absolute -top-24 -right-24 w-64 h-64 rounded-full" style={{background:'radial-gradient(circle,#7A102855,transparent 70%)'}}/>
              <div className="relative">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <div className="text-xs uppercase tracking-widest text-[#A52443]">Pay approved offer</div>
                    <div className="text-2xl font-semibold mt-1">{payFor.code} · <span className="nz-orange-text">${payFor.totals?.total?.toFixed(2)}</span></div>
                  </div>
                  <button onClick={closePay}><X className="w-5 h-5"/></button>
                </div>

                <div className="text-xs uppercase tracking-widest text-white/50 mb-2">Choose payment method</div>
                <div className="grid grid-cols-2 gap-2">
                  {PAY_METHODS.map(m => (
                    <button key={m.id} onClick={()=>setPayMethod(m.id)} className={`nz-tab flex flex-col items-center gap-1 ${payMethod===m.id?'active':''}`}>
                      <m.icon className="w-4 h-4"/>
                      <span className="text-[11px] leading-tight text-center">{m.label}</span>
                    </button>
                  ))}
                </div>

                <div className="mt-4">
                {payMethod === 'stripe' ? (
                  <div className="p-4 rounded-xl bg-white/[0.04] border border-white/10">
                    <div className="text-sm text-white/80 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[#A52443]"/>Secure checkout via Stripe.</div>
                    <button onClick={submitPay} disabled={paying} className="mt-4 nz-orange-btn w-full py-3 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium">
                      {paying ? <><Loader2 className="w-4 h-4 animate-spin"/>Redirecting…</> : <><CreditCard className="w-4 h-4"/>Pay ${payFor.totals?.total?.toFixed(2)} securely</>}
                    </button>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-white/[0.04] border border-white/10 space-y-4">
                    <div>
                      <div className="text-sm font-medium">Step 1 — Send <span className="nz-orange-text">${payFor.totals?.total?.toFixed(2)}</span></div>
                      <div className="text-xs text-white/60 mt-1">Transfer the exact total to the account below.</div>
                    </div>
                    <div className="rounded-xl bg-black/30 border border-white/10 p-4 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[10px] uppercase tracking-widest text-white/50">{PAY_METHODS.find(m=>m.id===payMethod).label}</div>
                        <div className="text-xl font-semibold mt-1">{payTo[payMethod]}</div>
                      </div>
                      <button onClick={()=>navigator.clipboard.writeText(payTo[payMethod])} className="nz-ghost-btn px-3 py-2 rounded-full text-xs inline-flex items-center gap-1"><Copy className="w-3.5 h-3.5"/>Copy</button>
                    </div>
                    <div className="text-sm font-medium">Step 2 — Paste your confirmation number</div>
                    <input value={manualCode} onChange={e=>setManualCode(e.target.value)} placeholder="e.g. #3412-..." className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[#A52443]"/>
                    <button onClick={submitPay} disabled={paying || !manualCode.trim()} className="nz-orange-btn w-full py-3 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium">
                      {paying ? <><Loader2 className="w-4 h-4 animate-spin"/>Submitting…</> : <>Submit payment</>}
                    </button>
                  </div>
                )}
                </div>
                {error && <div className="mt-3 text-sm text-red-400">{error}</div>}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
