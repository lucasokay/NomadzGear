import { MongoClient } from 'mongodb'
import { v4 as uuidv4 } from 'uuid'
import { NextResponse } from 'next/server'
import Stripe from 'stripe'
import { calcQuote, PRODUCTS, PRINT_SIZES } from '@/lib/pricing'
import { signToken, verifyToken, ADMIN_COOKIE } from '@/lib/auth'
import { chat as geminiChat, analyzeImage as geminiAnalyze, NOMADZ_SYSTEM_PROMPT } from '@/lib/gemini'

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

    // ----- Public chat with Gemini AI -----
    if (route === '/chat' && method === 'POST') {
      const { sessionId, message, image } = await request.json()
      if (!sessionId) return handleCORS(NextResponse.json({ error: 'sessionId required' }, { status: 400 }))
      if (!message && !image) return handleCORS(NextResponse.json({ error: 'message or image required' }, { status: 400 }))

      // Load / create conversation
      let convo = await db.collection('conversations').findOne({ sessionId })
      if (!convo) {
        convo = { id: uuidv4(), sessionId, messages: [], createdAt: new Date().toISOString(), status: 'ai', unreadForAdmin: 0 }
        await db.collection('conversations').insertOne(convo)
      }

      const userMsg = { role: 'user', content: message || '(image only)', image: image || null, ts: new Date().toISOString() }
      const history = (convo.messages || []).slice(-12).map(m => ({ role: m.role, content: m.content }))

      let reply = null, aiError = null
      try {
        const imageB64 = image ? String(image).split(',').pop() : null
        const res = await geminiChat({
          system: NOMADZ_SYSTEM_PROMPT,
          history,
          message: message || 'Please look at the image I sent.',
          imageBase64: imageB64,
          imageMime: image?.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png',
        })
        reply = res.text?.trim() || 'Sorry, I could not respond just now.'
      } catch (e) {
        aiError = String(e?.message || e)
        reply = "Our AI is temporarily unavailable — a human teammate will follow up here shortly. In the meantime you can email us or call the number on the Contact page."
      }
      const botMsg = { role: 'assistant', content: reply, ts: new Date().toISOString(), aiError: aiError || undefined }
      await db.collection('conversations').updateOne(
        { sessionId },
        { $push: { messages: { $each: [userMsg, botMsg] } }, $inc: { unreadForAdmin: 1 }, $set: { lastAt: new Date().toISOString() } }
      )
      return handleCORS(NextResponse.json({ reply, aiError }))
    }

    // Fetch conversation
    const chatMatch = route.match(/^\/chat\/([\w-]+)$/)
    if (chatMatch && method === 'GET') {
      const sid = chatMatch[1]
      const convo = await db.collection('conversations').findOne({ sessionId: sid })
      if (!convo) return handleCORS(NextResponse.json({ messages: [] }))
      const { _id, ...clean } = convo
      return handleCORS(NextResponse.json(clean))
    }

    // ----- AI Print Quality Checker (uses Gemini vision) -----
    if (route === '/ai/quality-check' && method === 'POST') {
      const { image, printSizeInches = 8 } = await request.json()
      if (!image) return handleCORS(NextResponse.json({ error: 'image required' }, { status: 400 }))
      const b64 = String(image).split(',').pop()
      const mime = image?.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png'
      try {
        const res = await geminiAnalyze({
          imageBase64: b64, imageMime: mime,
          instructions: `You are a DTF print quality expert. Analyze this artwork for printing on a T-shirt at approximately ${printSizeInches}"×${printSizeInches}". Reply in strict JSON with keys: "verdict" (one of: "excellent", "good", "warning", "reject"), "resolution_note" (1 sentence), "issues" (array of short strings for any concerns: low resolution, transparency issue, tiny text, low contrast, jpeg compression artifacts, dominant white background that may not print on dark garments), "recommendations" (array of 1-3 short tips), "max_print_inches" (integer, max recommended size). Return ONLY the JSON, no prose.`
        })
        let parsed = null
        try {
          let raw = (res.text || '').trim()
          // Strip code fences and leading json markers robustly
          raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim()
          // Extract the first {...} block if there's surrounding prose
          const m = raw.match(/\{[\s\S]*\}/)
          if (m) raw = m[0]
          parsed = JSON.parse(raw)
        } catch {
          parsed = { verdict: 'good', resolution_note: (res.text || '').slice(0, 220), issues: [], recommendations: [], max_print_inches: 12 }
        }
        return handleCORS(NextResponse.json(parsed))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: 'AI unavailable', detail: e?.message }, { status: 502 }))
      }
    }

    // ----- Admin: list conversations -----
    if (route === '/admin/conversations' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const raw = await db.collection('conversations').find({}).sort({ lastAt: -1 }).limit(200).toArray()
      return handleCORS(NextResponse.json({ conversations: raw.map(({ _id, ...c }) => c) }))
    }

    // Admin reply as human
    const convReplyMatch = route.match(/^\/admin\/conversations\/([\w-]+)\/reply$/)
    if (convReplyMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const sid = convReplyMatch[1]
      const { content } = await request.json()
      if (!content?.trim()) return handleCORS(NextResponse.json({ error: 'content required' }, { status: 400 }))
      const msg = { role: 'assistant', content: content.trim(), ts: new Date().toISOString(), fromHuman: true }
      await db.collection('conversations').updateOne(
        { sessionId: sid },
        { $push: { messages: msg }, $set: { status: 'human', lastAt: new Date().toISOString(), unreadForAdmin: 0 } }
      )
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // Admin mark conversation read
    const convReadMatch = route.match(/^\/admin\/conversations\/([\w-]+)\/read$/)
    if (convReadMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const sid = convReadMatch[1]
      await db.collection('conversations').updateOne({ sessionId: sid }, { $set: { unreadForAdmin: 0 } })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // ----- Custom Checkout (PIN-gated) — admin-approved custom pricing -----
    if (route === '/checkout/custom' && method === 'POST') {
      const { items = [], contact = {}, customTotal, pin, notes } = await request.json()
      if (pin !== '3401') return handleCORS(NextResponse.json({ error: 'Invalid PIN' }, { status: 403 }))
      if (!customTotal || Number(customTotal) <= 0) return handleCORS(NextResponse.json({ error: 'Enter a positive amount' }, { status: 400 }))
      if (items.length === 0) return handleCORS(NextResponse.json({ error: 'Cart is empty' }, { status: 400 }))
      const orderCode = 'NZO-' + Math.random().toString(36).slice(2, 8).toUpperCase()
      const doc = {
        id: uuidv4(), code: orderCode, method: 'custom',
        items, contact, notes: notes || '',
        totals: { subtotal: Number(customTotal), shipping: 0, total: Number(customTotal) },
        status: 'pending_admin_approval',
        createdAt: new Date().toISOString(),
      }
      await db.collection('orders').insertOne(doc)
      return handleCORS(NextResponse.json({ orderCode, status: doc.status, total: doc.totals.total }))
    }

    // ----- Public gallery (Recent Work) -----
    if (route === '/gallery' && method === 'GET') {
      const raw = await db.collection('gallery').find({ published: { $ne: false } }).sort({ createdAt: -1 }).limit(60).toArray()
      return handleCORS(NextResponse.json({ items: raw.map(({ _id, ...g }) => g) }))
    }

    // ----- Admin gallery mgmt -----
    if (route === '/admin/gallery' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const raw = await db.collection('gallery').find({}).sort({ createdAt: -1 }).toArray()
      return handleCORS(NextResponse.json({ items: raw.map(({ _id, ...g }) => g) }))
    }
    if (route === '/admin/gallery' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json()
      const doc = { id: uuidv4(), imageUrl: body.imageUrl, caption: body.caption || '', productType: body.productType || 'tshirt', published: body.published !== false, createdAt: new Date().toISOString() }
      await db.collection('gallery').insertOne(doc)
      const { _id, ...clean } = doc
      return handleCORS(NextResponse.json(clean))
    }
    const galDelMatch = route.match(/^\/admin\/gallery\/([\w-]+)$/)
    if (galDelMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      await db.collection('gallery').deleteOne({ id: galDelMatch[1] })
      return handleCORS(NextResponse.json({ ok: true }))
    }
    if (galDelMatch && method === 'PUT') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const patch = await request.json()
      await db.collection('gallery').updateOne({ id: galDelMatch[1] }, { $set: patch })
      return handleCORS(NextResponse.json({ ok: true }))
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
