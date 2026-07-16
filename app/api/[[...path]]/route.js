import { MongoClient } from 'mongodb'
import { v4 as uuidv4 } from 'uuid'
import { NextResponse } from 'next/server'
import Stripe from 'stripe'
import { calcQuote, PRODUCTS, PRINT_SIZES } from '@/lib/pricing'
import { signToken, verifyToken, ADMIN_COOKIE } from '@/lib/auth'

let client
let db
async function connectToMongo() {
  if (!client) {
    client = new MongoClient(process.env.MONGO_URL)
    await client.connect()
    db = client.db(process.env.DB_NAME || 'nomadz_gear')
  }
  return db
}

const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null

function handleCORS(response) {
  response.headers.set('Access-Control-Allow-Origin', process.env.CORS_ORIGINS || '*')
  response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  response.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  return response
}
export async function OPTIONS() { return handleCORS(new NextResponse(null, { status: 200 })) }

function genOrderCode() { return 'NZO-' + Math.random().toString(36).slice(2, 8).toUpperCase() }
function genQuoteCode() { return 'NZ-'  + Math.random().toString(36).slice(2, 8).toUpperCase() }

async function handleRoute(request, { params }) {
  const { path = [] } = await params
  const route = `/${path.join('/')}`
  const method = request.method

  try {
    const db = await connectToMongo()

    if ((route === '/' || route === '/root') && method === 'GET') {
      return handleCORS(NextResponse.json({ message: 'Nomadz Gear API', ok: true }))
    }

    if (route === '/products' && method === 'GET') {
      return handleCORS(NextResponse.json({ products: PRODUCTS, printSizes: PRINT_SIZES }))
    }

    if (route === '/quote' && method === 'POST') {
      const body = await request.json()
      const quote = calcQuote(body)
      if (quote.error) return handleCORS(NextResponse.json(quote, { status: 400 }))
      return handleCORS(NextResponse.json(quote))
    }

    // Save design / quote request
    if (route === '/designs' && method === 'POST') {
      const body = await request.json()
      const quote = calcQuote(body.config || {})
      const doc = {
        id: uuidv4(),
        code: genQuoteCode(),
        config: body.config || {},
        layers: body.layers || [],
        contact: body.contact || null,
        quote,
        createdAt: new Date().toISOString(),
        status: 'quote_requested',
      }
      await db.collection('designs').insertOne(doc)
      const { _id, ...clean } = doc
      return handleCORS(NextResponse.json(clean))
    }

    const designMatch = route.match(/^\/designs\/([\w-]+)$/)
    if (designMatch && method === 'GET') {
      const id = designMatch[1]
      const doc = await db.collection('designs').findOne({ $or: [{ id }, { code: id.toUpperCase() }] })
      if (!doc) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      const { _id, ...clean } = doc
      return handleCORS(NextResponse.json(clean))
    }

    // ----- Stripe checkout session -----
    if (route === '/checkout/stripe' && method === 'POST') {
      if (!stripe) return handleCORS(NextResponse.json({ error: 'Stripe not configured' }, { status: 500 }))
      const body = await request.json()
      const items = body.items || []
      const contact = body.contact || {}
      if (items.length === 0) return handleCORS(NextResponse.json({ error: 'Cart is empty' }, { status: 400 }))

      // Recompute totals server-side
      let subtotal = 0, shipping = 0, allPickup = true
      const line_items = []
      for (const it of items) {
        const q = calcQuote({ productId: it.productId, quantity: it.quantity, printSizeId: it.printSize, locations: 1, rush: it.rush, pickup: it.pickup })
        if (q.error) return handleCORS(NextResponse.json({ error: q.error }, { status: 400 }))
        subtotal += q.subtotal
        if (!it.pickup) { shipping += q.shipping; allPickup = false }
        line_items.push({
          price_data: {
            currency: 'usd',
            product_data: {
              name: `${it.productName} — ${it.colorName} · ${it.size} · ${it.location}${it.rush ? ' · RUSH' : ''}`,
              description: `Print size: ${q.printSize}${it.pickup ? ' · Local pickup' : ' · Ship'}`,
            },
            unit_amount: Math.round(q.unitPrice * 100),
          },
          quantity: it.quantity,
        })
      }
      if (shipping > 0) {
        line_items.push({ price_data: { currency:'usd', product_data:{ name:'Shipping' }, unit_amount: Math.round(shipping*100) }, quantity: 1 })
      }

      const orderId = uuidv4()
      const orderCode = genOrderCode()
      const base = process.env.NEXT_PUBLIC_BASE_URL
      let session
      try {
        session = await stripe.checkout.sessions.create({
          mode: 'payment',
          line_items,
          customer_email: contact.email || undefined,
          success_url: `${base}/order/success?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${base}/order/cancel`,
          metadata: { orderId, orderCode, name: contact.name || '', phone: contact.phone || '' },
        })
      } catch (err) {
        console.error('Stripe error:', err?.message)
        return handleCORS(NextResponse.json({ error: 'Stripe rejected the request. Your key may be missing permissions for checkout.sessions:write. Please rotate the key with proper scopes or use an alternate payment method.', detail: err?.message }, { status: 400 }))
      }

      const order = {
        id: orderId, code: orderCode, method: 'stripe',
        items, contact,
        totals: { subtotal:+subtotal.toFixed(2), shipping:+shipping.toFixed(2), total:+(subtotal+shipping).toFixed(2) },
        stripeSessionId: session.id,
        status: 'pending_payment',
        createdAt: new Date().toISOString(),
      }
      await db.collection('orders').insertOne(order)
      return handleCORS(NextResponse.json({ url: session.url, orderCode }))
    }

    // Verify Stripe session (used by success page)
    if (route === '/checkout/stripe/verify' && method === 'GET') {
      if (!stripe) return handleCORS(NextResponse.json({ error: 'Stripe not configured' }, { status: 500 }))
      const url = new URL(request.url)
      const sid = url.searchParams.get('session_id')
      if (!sid) return handleCORS(NextResponse.json({ error: 'Missing session_id' }, { status: 400 }))
      try {
        const session = await stripe.checkout.sessions.retrieve(sid)
        const order = await db.collection('orders').findOne({ stripeSessionId: sid })
        if (order && session.payment_status === 'paid' && order.status !== 'paid') {
          await db.collection('orders').updateOne({ id: order.id }, { $set: { status: 'paid', paidAt: new Date().toISOString(), stripePaymentIntent: session.payment_intent } })
        }
        return handleCORS(NextResponse.json({ orderCode: order?.code, total: order?.totals?.total, paid: session.payment_status === 'paid' }))
      } catch (err) {
        return handleCORS(NextResponse.json({ error: 'Session retrieval failed', detail: err?.message }, { status: 400 }))
      }
    }

    // ----- Manual payment (Venmo / Zelle / Cash App) -----
    if (route === '/checkout/manual' && method === 'POST') {
      const body = await request.json()
      const { items = [], contact = {}, method: pm, confirmationCode } = body
      if (!['venmo','zelle','cashapp'].includes(pm)) return handleCORS(NextResponse.json({ error: 'Invalid payment method' }, { status: 400 }))
      if (items.length === 0) return handleCORS(NextResponse.json({ error: 'Cart is empty' }, { status: 400 }))
      if (!confirmationCode || !String(confirmationCode).trim()) return handleCORS(NextResponse.json({ error: 'Confirmation code required' }, { status: 400 }))

      let subtotal = 0, shipping = 0
      for (const it of items) {
        const q = calcQuote({ productId: it.productId, quantity: it.quantity, printSizeId: it.printSize, locations: 1, rush: it.rush, pickup: it.pickup })
        subtotal += q.subtotal
        if (!it.pickup) shipping += q.shipping
      }
      const orderCode = genOrderCode()
      const doc = {
        id: uuidv4(), code: orderCode, method: pm,
        items, contact, confirmationCode: String(confirmationCode).trim(),
        totals: { subtotal:+subtotal.toFixed(2), shipping:+shipping.toFixed(2), total:+(subtotal+shipping).toFixed(2) },
        status: 'pending_verification',
        createdAt: new Date().toISOString(),
      }
      await db.collection('orders').insertOne(doc)
      return handleCORS(NextResponse.json({ orderCode, status: doc.status, total: doc.totals.total }))
    }

    // ----- Admin endpoints -----
    // Helper: require admin from cookie
    const getAdminUser = () => {
      const token = request.cookies.get(ADMIN_COOKIE)?.value
      return verifyToken(token)
    }

    if (route === '/admin/login' && method === 'POST') {
      const { username, password } = await request.json()
      if (username !== process.env.ADMIN_USERNAME || password !== process.env.ADMIN_PASSWORD) {
        return handleCORS(NextResponse.json({ error: 'Invalid credentials' }, { status: 401 }))
      }
      const token = signToken({ u: username, role: 'admin' })
      const res = NextResponse.json({ ok: true, user: { u: username, role: 'admin' } })
      res.cookies.set(ADMIN_COOKIE, token, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 60*60*24*7, path: '/' })
      return handleCORS(res)
    }

    if (route === '/admin/logout' && method === 'POST') {
      const res = NextResponse.json({ ok: true })
      res.cookies.set(ADMIN_COOKIE, '', { httpOnly: true, secure: true, maxAge: 0, path: '/' })
      return handleCORS(res)
    }

    if (route === '/admin/me' && method === 'GET') {
      const u = getAdminUser()
      if (!u) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      return handleCORS(NextResponse.json({ user: u }))
    }

    if (route === '/admin/stats' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const orders = await db.collection('orders').find({}).toArray()
      const designs = await db.collection('designs').countDocuments()
      const revPaid = orders.filter(o=>o.status==='paid').reduce((s,o)=>s+(o.totals?.total||0),0)
      return handleCORS(NextResponse.json({ ordersCount: orders.length, revPaid, designsCount: designs }))
    }

    // Orders update status
    const ordMatch = route.match(/^\/admin\/orders\/([\w-]+)$/)
    if (ordMatch && method === 'PUT') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const id = ordMatch[1]
      const body = await request.json()
      const upd = {}
      if (body.status) upd.status = body.status
      if (body.internalNotes !== undefined) upd.internalNotes = body.internalNotes
      if (body.trackingNumber !== undefined) upd.trackingNumber = body.trackingNumber
      upd.updatedAt = new Date().toISOString()
      const r = await db.collection('orders').updateOne({ id }, { $set: upd })
      if (r.matchedCount === 0) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      return handleCORS(NextResponse.json({ ok: true, ...upd }))
    }

    // Settings
    if (route === '/admin/settings' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const s = await db.collection('settings').findOne({ id: 'main' })
      const { _id, ...clean } = s || {}
      return handleCORS(NextResponse.json(clean))
    }
    if (route === '/admin/settings' && method === 'PUT') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json()
      await db.collection('settings').updateOne({ id: 'main' }, { $set: { id: 'main', ...body, updatedAt: new Date().toISOString() } }, { upsert: true })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // Public settings (payment recipients) - used by checkout page
    if (route === '/settings/public' && method === 'GET') {
      const s = await db.collection('settings').findOne({ id: 'main' })
      return handleCORS(NextResponse.json({
        venmo: s?.venmo || process.env.PAYMENT_VENMO || '@ashleyvvhite',
        cashapp: s?.cashapp || process.env.PAYMENT_CASHAPP || '$techsnooty',
        zelle: s?.zelle || process.env.PAYMENT_ZELLE || '714-914-1272',
      }))
    }

    return handleCORS(NextResponse.json({ error: `Route ${route} not found` }, { status: 404 }))
  } catch (error) {
    console.error('API Error:', error)
    return handleCORS(NextResponse.json({ error: 'Internal server error', detail: String(error) }, { status: 500 }))
  }
}

export const GET = handleRoute
export const POST = handleRoute
export const PUT = handleRoute
export const DELETE = handleRoute
export const PATCH = handleRoute
