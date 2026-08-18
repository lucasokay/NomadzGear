import { MongoClient } from 'mongodb'
import { v4 as uuidv4 } from 'uuid'
import { NextResponse } from 'next/server'
import Stripe from 'stripe'
import { calcQuote, PRODUCTS, PRINT_SIZES, computeProductPrice, mergePricing } from '@/lib/pricing'
import { getPricingConfig, invalidatePricingCache } from '@/lib/pricing-config'
import { priceTransfer, priceGangSheet, priceTransferWithConfig, priceGangSheetWithConfig, TRANSFER_SIZES, GANG_SHEETS } from '@/lib/transfers'
import { SHOP_SIZES, SHOP_STATUS, slugify as shopSlugify, generateShopSku, validateShopProduct, defaultShopProduct, toPublicShopProduct, computeShopItemForCheckout } from '@/lib/shop-utils'
import { ensureProfilesSeed, normalizeCart, buildParcels, orderFingerprint, applyShippingRules, getShippingSettings, DEFAULT_PROFILE_SEED, normalizeAddress } from '@/lib/shippo-cart'
import { shippoStatus, shippoConfigured, shippoMode, shippoValidateAddress, shippoCreateShipment, shippoBuyLabel, shippoVoidLabel, shippoTrack, verifyShippoWebhook, normalizeCarrier } from '@/lib/shippo'
import { normalizeShippoLabelToThermal, inspectThermalPdf } from '@/lib/label-normalize'
import { resolveProductTaxCode, resolveProductTaxable, shippingTaxCode, toStripeAddress, isAddressReadyForTax, calculateStripeTax, listTaxRegistrations, serializeTaxSnapshot } from '@/lib/tax'
import { signToken, verifyToken, ADMIN_COOKIE } from '@/lib/auth'
import { signCustomerToken, verifyCustomerToken, CUSTOMER_COOKIE } from '@/lib/customer-auth'
import { chat as geminiChat, analyzeImage as geminiAnalyze, NOMADZ_SYSTEM_PROMPT } from '@/lib/gemini'
import { sendEmail, sendCustomerReply, sendWelcomeEmail, sendPasswordResetEmail, sendPrivateCouponEmail, smtpHealth, wrapHtmlEmail, textToHtml, sendOrderConfirmationEmail, sendOrderStatusEmail, sendReviewRequestEmail, escapeHtml } from '@/lib/mailer'
import { signReviewToken, verifyReviewToken } from '@/lib/review-token'
import { fetchNewInboxEmails, fetchNewSentEmails, fetchTrashEmails, stripQuotedReply } from '@/lib/imap-poller'
import { moveMessage, setFlags, resolveFolders } from '@/lib/imap-actions'
import * as builderStore from '@/lib/site-builder/store'
import * as templatesStore from '@/lib/site-builder/templates'
import * as homepageOverrides from '@/lib/homepage/overrides'
import { auditPageTree } from '@/lib/site-builder/audit'
import { isBuilderEnabled, isHomepageBuilderEnabled } from '@/lib/site-builder/feature-flag'
import { listBlockTypes, sanitizeTree } from '@/lib/site-builder/blocks'
import { migrateHomepage, restoreLegacyHomepage } from '@/lib/site-builder/homepage-migrate'
import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import { v2 as cloudinary } from 'cloudinary'

if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key:    process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure:     true,
  })
}


let client
let db
async function connectToMongo() {
  if (!client) {
    client = new MongoClient(process.env.MONGO_URL)
    await client.connect()
  }
  if (!db) db = client.db(process.env.DB_NAME || 'nomadz_gear')
  return db
}

let couponsSeeded = false
async function ensureDefaultCoupons(db) {
  if (couponsSeeded) return
  try {
    const existing = await db.collection('coupons').findOne({ code: 'WELCOME10' })
    if (!existing) {
      await db.collection('coupons').insertOne({
        id: 'coupon_welcome10',
        code: 'WELCOME10',
        discountPct: 0.10,
        description: '10% off · Welcome gift for new members',
        perCustomer: true,
        active: true,
        createdAt: new Date().toISOString(),
      })
    }
    couponsSeeded = true
  } catch (e) { /* non-blocking */ }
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

    // Helper: get current customer (available across all routes)
    const getCustomer = () => {
      const token = request.cookies.get(CUSTOMER_COOKIE)?.value
      return verifyCustomerToken(token)
    }

    // Helper: require admin from cookie
    const getAdminUser = () => {
      const token = request.cookies.get(ADMIN_COOKIE)?.value
      return verifyToken(token)
    }

    // Helper: read the global "Apply Sales Tax" toggle from settings (default = true).
    // When false, every Stripe checkout session is created with automatic_tax disabled,
    // so guests / manual quotes are billed without sales tax added by Stripe Tax.
    const getApplySalesTax = async () => {
      try {
        const s = await db.collection('settings').findOne({ id: 'main' })
        // Explicit false disables. Everything else (including undefined) enables.
        return s?.applySalesTax === false ? false : true
      } catch { return true }
    }

    // Item 12 · Load transfer & gang-sheet pricing config from DB (single doc,
    // id='main'). Falls back to the hardcoded defaults when the collection is
    // empty. Every checkout endpoint that prices transfers uses this so admin
    // edits take effect instantly across custom checkout, quote validate, etc.
    const getTransferPricingConfig = async () => {
      try {
        const c = await db.collection('transfer_pricing').findOne({ id: 'main' })
        if (c && Array.isArray(c.transfers) && c.transfers.length && Array.isArray(c.gangSheets) && c.gangSheets.length) return c
      } catch (_) {}
      return { transfers: TRANSFER_SIZES, gangSheets: GANG_SHEETS }
    }

    // Ensure default coupons exist (lazy, idempotent)
    await ensureDefaultCoupons(db)

    // Phase 9 · Post-purchase review-request helper.  Fires ONLY when an order
    // reaches `delivered` (shipped path) or `picked_up` (local pickup path).
    // Idempotent — writes reviewRequestSentAt on the order and refuses to fire
    // twice for the same order unless reviewRequestForceResend is explicitly set
    // by the admin resend endpoint.
    const REVIEW_ELIGIBLE_STATUSES = new Set(['delivered', 'picked_up', 'shipped', 'completed'])
    const triggerReviewRequest = async (order, triggerSource = 'unknown') => {
      try {
        if (!order || !order.id) return { ok: false, error: 'No order' }
        // Refuse to send unless the order is delivered/picked_up.
        const st = String(order.status || '').toLowerCase()
        if (!REVIEW_ELIGIBLE_STATUSES.has(st)) {
          return { ok: false, skipped: true, reason: `status_not_eligible:${st || 'none'}` }
        }
        // Refuse cancelled / refunded orders even if the caller passes delivered.
        if (order.paymentStatus === 'refunded' || order.status === 'cancelled') {
          return { ok: false, skipped: true, reason: 'order_cancelled_or_refunded' }
        }
        const to = order?.contact?.email || order?.customerEmail
        if (!to) return { ok: false, skipped: true, reason: 'no_customer_email' }
        // Idempotent: skip if we already sent one
        const fresh = await db.collection('orders').findOne({ id: order.id })
        if (fresh?.reviewRequestSentAt && !fresh?.reviewRequestForceResend) return { ok: true, skipped: true, reason: 'already_sent' }
        const token = signReviewToken({ orderId: order.id, email: to })
        const base = (process.env.NEXT_PUBLIC_BASE_URL || '').replace(/\/$/, '')
        const siteReviewUrl = `${base}/reviews/submit?token=${encodeURIComponent(token)}`
        const emailRes = await sendReviewRequestEmail({ order: fresh || order, siteReviewUrl })
        // Preserve original send timestamp on resend attempts.
        const setPatch = {
          reviewRequestSentAt: new Date().toISOString(),
          reviewRequestStatus: emailRes?.ok ? 'sent' : (emailRes?.skipped ? 'skipped' : 'failed'),
          reviewRequestError: emailRes?.ok ? null : (emailRes?.error || emailRes?.reason || 'unknown'),
          reviewRequestTriggerStatus: st,
          reviewRequestTriggerSource: triggerSource,
          reviewRequestEmailMessageId: emailRes?.messageId || null,
          reviewRequestForceResend: false,
        }
        if (fresh?.reviewRequestSentAt) {
          setPatch.reviewRequestFirstSentAt = fresh.reviewRequestFirstSentAt || fresh.reviewRequestSentAt
        } else {
          setPatch.reviewRequestFirstSentAt = new Date().toISOString()
        }
        await db.collection('orders').updateOne({ id: order.id }, { $set: setPatch, $inc: { reviewRequestSendAttempts: 1 } })
        return emailRes
      } catch (e) {
        return { ok: false, error: e?.message || String(e) }
      }
    }


    // Helper: validate + resolve a coupon code for a specific subtotal & customer.
    // Returns { code, discountPct, discount, description, grant } on success, or null.
    const resolveCoupon = async (rawCode, subtotal) => {
      const code = String(rawCode || '').trim().toUpperCase()
      if (!code) return null
      const coupon = await db.collection('coupons').findOne({ code, active: { $ne: false } })
      if (!coupon) return null
      const u = getCustomer()
      let grant = null
      // Guest access: allowGuests defaults to true when perCustomer is false (public coupon),
      // false when perCustomer is true (grant required = signed-in only).
      const allowGuests = coupon.allowGuests !== undefined ? !!coupon.allowGuests : !coupon.perCustomer
      if (coupon.perCustomer) {
        if (!u) return null
        grant = await db.collection('coupon_grants').findOne({ code, customerId: u.cid })
        if (!grant || grant.used) return null
      } else if (!allowGuests && !u) {
        // Sign-in required but no per-customer grant
        return null
      }
      const pct = Number(coupon.discountPct || 0)
      const discount = subtotal > 0 ? +(subtotal * pct).toFixed(2) : 0
      return { code, discountPct: pct, discount, description: coupon.description || `${Math.round(pct*100)}% off`, grant, customerId: u?.cid || null, customerEmail: u?.email || null }
    }

    // Helper: mark grant used + write coupon_usages
    const consumeCoupon = async (resolvedCoupon, orderId) => {
      if (!resolvedCoupon) return
      await db.collection('coupon_usages').insertOne({
        id: uuidv4(),
        code: resolvedCoupon.code,
        customerId: resolvedCoupon.customerId,
        customerEmail: resolvedCoupon.customerEmail,
        orderId,
        discountAmount: resolvedCoupon.discount,
        discountPct: resolvedCoupon.discountPct,
        usedAt: new Date().toISOString(),
      })
      if (resolvedCoupon.grant) {
        await db.collection('coupon_grants').updateOne({ id: resolvedCoupon.grant.id }, { $set: { used: true, usedAt: new Date().toISOString(), orderId } })
      }
    }

    if ((route === '/' || route === '/root') && method === 'GET') {
      return handleCORS(NextResponse.json({ message: 'Nomadz Gear API', ok: true }))
    }

    if (route === '/products' && method === 'GET') {
      // Merge the live pricing config into the static catalog so the storefront always
      // reflects the current admin-managed prices.
      const cfg = await getPricingConfig(db).catch(() => null)
      const merged = mergePricing(cfg || {})
      return handleCORS(NextResponse.json({ products: merged, printSizes: PRINT_SIZES }))
    }

    // Public: current live pricing config (used by cart/checkout/studio to hydrate).
    if (route === '/pricing' && method === 'GET') {
      const cfg = await getPricingConfig(db).catch(() => ({}))
      // Only expose active products publicly.
      const publicCfg = {}
      for (const [pid, c] of Object.entries(cfg)) {
        if (c.status !== 'inactive') publicCfg[pid] = {
          basePrice: c.basePrice,
          includedDesigns: c.includedDesigns,
          additionalDesignFee: c.additionalDesignFee,
          status: c.status,
          // Per-product sizes so /studio only offers what admin has enabled.
          sizes: Array.isArray(c.sizes) && c.sizes.length ? c.sizes : (Array.isArray(PRODUCTS[pid]?.sizes) ? PRODUCTS[pid].sizes : []),
        }
      }
      return handleCORS(NextResponse.json({ pricing: publicCfg }))
    }

    if (route === '/quote' && method === 'POST') {
      const body = await request.json()
      const cfg = await getPricingConfig(db).catch(() => null)
      const quote = calcQuote({ ...body, config: cfg })
      if (quote.error) return handleCORS(NextResponse.json(quote, { status: 400 }))
      return handleCORS(NextResponse.json(quote))
    }

    // Save design / quote request
    if (route === '/designs' && method === 'POST') {
      const body = await request.json()
      const cfg = await getPricingConfig(db).catch(() => null)
      const quote = calcQuote({ ...(body.config || {}), config: cfg })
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
      const couponCode = body.couponCode || null
      // Delivery info sent by the checkout page — includes shipping address, calculated shipping cost, and pickup preference.
      const delivery = body.delivery || null
      if (items.length === 0) return handleCORS(NextResponse.json({ error: 'Cart is empty' }, { status: 400 }))

      // Load fresh pricing config so backend NEVER trusts client-side unit prices.
      const pricingCfg = await getPricingConfig(db).catch(() => null)

      // Recompute totals server-side
      let subtotal = 0, shipping = 0, allPickup = true
      const line_items = []
      // Phase 8: Track per-line references we can reuse for Stripe Tax calculation later.
      const taxLineRefs = []
      for (const it of items) {
        // Pre-Designed Shop items: fetch product from DB, validate variant, compute price server-side.
        if (it.type === 'shop') {
          const r = await computeShopItemForCheckout(db, it)
          if (r.error) return handleCORS(NextResponse.json({ error: r.error, code: r.code }, { status: 400 }))
          it.priceBreakdown = r.priceBreakdown
          it.productName = r.product.title
          it.colorId    = r.resolved.colorId
          it.colorName  = r.resolved.colorName
          it.colorHex   = r.resolved.colorHex
          it.size       = r.resolved.size
          it.sku        = r.product.sku
          it.slug       = r.product.slug
          it.unitPrice  = r.unitPrice
          it.stripeTaxCode = r.product?.stripeTaxCode || null
          subtotal += r.subtotal
          if (!it.pickup && r.needsShipping) allPickup = false
          const taxCode = resolveProductTaxCode({ type: 'shop', stripeTaxCode: r.product?.stripeTaxCode })
          const taxable = resolveProductTaxable(it, r.product)
          const ref = `shop:${r.product.id}:${it.colorId || ''}:${it.size || ''}:${line_items.length}`
          line_items.push({
            price_data: {
              currency: 'usd',
              product_data: {
                name: r.displayName,
                description: r.description || undefined,
                tax_code: taxCode,
              },
              unit_amount: r.unitAmountCents,
              tax_behavior: 'exclusive',
            },
            quantity: r.quantity,
          })
          taxLineRefs.push({ reference: ref, amountCents: Math.round(r.unitAmountCents * r.quantity), quantity: r.quantity, tax_code: taxCode, taxable })
          continue
        }
        // Handle DTF Transfer items separately — their pricing is different (size × qty tiers or gang-sheet flat).
        if (it.productId === 'transfer' && it.transferMode === 'individual') {
          const p = priceTransferWithConfig(await getTransferPricingConfig(), it.transferSizeId, it.quantity)
          if (p.error) return handleCORS(NextResponse.json({ error: p.error }, { status: 400 }))
          subtotal += p.total
          if (!it.pickup) allPickup = false
          const unit = Math.round((p.total / it.quantity) * 100)
          const taxCode = resolveProductTaxCode({ type: 'transfer' })
          const ref = `transfer:${it.transferSizeId}:${line_items.length}`
          line_items.push({
            price_data: { currency:'usd', product_data:{ name: `${it.productName || 'DTF Transfer'} · Qty ${it.quantity}`, tax_code: taxCode }, unit_amount: unit, tax_behavior: 'exclusive' },
            quantity: it.quantity,
          })
          taxLineRefs.push({ reference: ref, amountCents: unit * it.quantity, quantity: it.quantity, tax_code: taxCode, taxable: true })
          continue
        }
        if (it.productId === 'transfer-gang' && it.transferMode === 'gang') {
          const p = priceGangSheetWithConfig(await getTransferPricingConfig(), it.transferSizeId)
          if (p.error) return handleCORS(NextResponse.json({ error: p.error }, { status: 400 }))
          subtotal += p.total
          if (!it.pickup) allPickup = false
          const unit = Math.round(p.total * 100)
          const taxCode = resolveProductTaxCode({ type: 'transfer-gang' })
          const ref = `gangsheet:${it.transferSizeId}:${line_items.length}`
          line_items.push({
            price_data: { currency:'usd', product_data:{ name: it.productName || 'DTF Gang Sheet', tax_code: taxCode }, unit_amount: unit, tax_behavior: 'exclusive' },
            quantity: 1,
          })
          taxLineRefs.push({ reference: ref, amountCents: unit, quantity: 1, tax_code: taxCode, taxable: true })
          continue
        }
        const q = calcQuote({ productId: it.productId, quantity: it.quantity, printSizeId: it.printSize, designCount: it.designCount, locations: it.locations || 1, rush: it.rush, pickup: it.pickup, config: pricingCfg })
        if (q.error) return handleCORS(NextResponse.json({ error: q.error }, { status: 400 }))
        // Snapshot the pricing breakdown onto the cart item so the order/quote row will
        // preserve WHAT the customer actually paid — even if the admin changes pricing later.
        it.priceBreakdown = {
          basePrice: q.basePrice,
          includedDesigns: q.includedDesigns,
          additionalDesignFee: q.additionalDesignFee,
          designCount: q.designCount,
          extraDesigns: q.extraDesigns,
          printSize: q.printSize,
          printFee: q.printFee,
          discountPct: q.discountPct,
          unitPrice: q.unitPrice,
        }
        subtotal += q.subtotal
        if (!it.pickup) { shipping += q.shipping; allPickup = false }
        const unit = Math.round(q.unitPrice * 100)
        const taxCode = resolveProductTaxCode({ type: it.productId })
        const ref = `custom:${it.productId}:${it.colorId || ''}:${it.size || ''}:${line_items.length}`
        line_items.push({
          price_data: {
            currency: 'usd',
            product_data: {
              name: `${it.productName} — ${it.colorName} · ${it.size} · ${it.location}${it.rush ? ' · RUSH' : ''}`,
              description: `Print size: ${q.printSize}${it.pickup ? ' · Local pickup' : ' · Ship'}`,
              tax_code: taxCode,
            },
            unit_amount: unit,
            tax_behavior: 'exclusive',
          },
          quantity: it.quantity,
        })
        taxLineRefs.push({ reference: ref, amountCents: unit * it.quantity, quantity: it.quantity, tax_code: taxCode, taxable: true })
      }

      // Resolve coupon → build discount stripe line item (negative not allowed; use Stripe coupon)
      let resolvedCoupon = null
      let stripeDiscounts = undefined
      if (couponCode) {
        resolvedCoupon = await resolveCoupon(couponCode, subtotal)
        if (resolvedCoupon) {
          try {
            const stripeCoupon = await stripe.coupons.create({
              percent_off: Math.round(resolvedCoupon.discountPct * 100),
              duration: 'once',
              name: `${resolvedCoupon.code} — ${resolvedCoupon.description}`,
            })
            stripeDiscounts = [{ coupon: stripeCoupon.id }]
          } catch (e) { /* if Stripe coupon fails, silently skip discount to not break checkout */ }
        }
      }

      // Phase 7 (Shippo): If the checkout page provided a shippingQuoteId, VALIDATE server-side
      // against the persisted quote, its fingerprint, and its expiry — then use the
      // server-recorded customerAmount as the shipping charge (never trust the client value).
      let shippingSource = 'client'
      if (delivery?.shippingQuoteId && !delivery?.pickup) {
        const q = await db.collection('shipping_quotes').findOne({ id: String(delivery.shippingQuoteId) })
        if (!q)                                            return handleCORS(NextResponse.json({ error: 'Shipping quote not found. Please recalculate shipping.' }, { status: 409 }))
        if (new Date(q.expiresAt).getTime() < Date.now())  return handleCORS(NextResponse.json({ error: 'Shipping rate expired. Please recalculate shipping.' }, { status: 410 }))
        // Normalize address (client sends {line1,line2}, quote uses {street1,street2}) so
        // fingerprints match. This is the root cause of the persistent
        // "Cart or address changed" bug.
        const fp = orderFingerprint(items || [], normalizeAddress(delivery.shippingAddress))
        if (fp !== q.fingerprint)                          return handleCORS(NextResponse.json({ error: 'Cart or address changed. Please recalculate shipping.' }, { status: 409 }))
        shipping = Number(q.customerAmount) || 0
        shippingSource = 'shippo-quote'
      } else if (delivery?.needsShipping && typeof delivery.shippingCost === 'number' && delivery.shippingCost >= 0) {
        // Legacy path: state-based estimate from the existing /lib/shipping.js zone calc.
        shipping = delivery.shippingCost
      }
      if (shipping > 0) {
        // Phase 8: Move shipping into shipping_options so Stripe Tax can apply
        // jurisdiction-correct shipping taxability. Do NOT add shipping as a separate
        // line item (that would double-count tax).
      }

      // Pre-load shipping snapshot (needed for both shipping_options and order write below).
      let shippingSnapshot = null
      if (delivery?.shippingQuoteId && !delivery?.pickup && shippingSource === 'shippo-quote') {
        const q2 = await db.collection('shipping_quotes').findOne({ id: String(delivery.shippingQuoteId) })
        if (q2) shippingSnapshot = {
          quoteId: q2.id, rateId: q2.rateId, shipmentId: q2.shipmentId,
          carrier: q2.carrier, service: q2.service,
          customerAmount: q2.customerAmount, actualCost: q2.rawAmount, subsidy: q2.subsidy,
          deliveryDays: q2.deliveryDays, deliveryDate: q2.deliveryDate,
          parcelSnapshot: q2.parcelSnapshot, isMock: !!q2.mock,
        }
      }
      const shippingSnapshotForRate = shippingSnapshot

      const orderId = uuidv4()
      const orderCode = genOrderCode()
      const base = process.env.NEXT_PUBLIC_BASE_URL
      let session
      let stripeCustomerId = null
      const shippingAddrNorm = normalizeAddress(delivery?.shippingAddress)
      const taxReady = !delivery?.pickup && shippingAddrNorm
      // Hoisted so it's visible to the order document written after Stripe returns.
      const applySalesTax = await getApplySalesTax()
      try {
        // Phase 8: Pre-create (or reuse) a Stripe Customer with the shipping
        // address so Stripe Tax has an address to compute tax against, and so
        // customer_update: {shipping:'auto', address:'auto'} can copy the
        // Stripe-Collected address back to the customer on completion.
        if (contact.email || taxReady) {
          const custPayload = {
            email: contact.email || undefined,
            name: contact.name || undefined,
            phone: contact.phone || undefined,
          }
          if (taxReady) {
            custPayload.shipping = {
              name: contact.name || 'Customer',
              phone: contact.phone || undefined,
              address: toStripeAddress(shippingAddrNorm),
            }
            custPayload.address = toStripeAddress(shippingAddrNorm)
          }
          const cust = await stripe.customers.create(custPayload)
          stripeCustomerId = cust.id
        }

        const sessionParams = {
          mode: 'payment',
          line_items,
          discounts: stripeDiscounts,
          success_url: `${base}/order/success?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${base}/order/cancel`,
          metadata: { orderId, orderCode, name: contact.name || '', phone: contact.phone || '', couponCode: resolvedCoupon?.code || '' },
          // Phase 8: automatic sales tax via Stripe Tax (uses customer address).
          // Item 5: admin can globally disable sales tax via /admin/settings.
          automatic_tax: { enabled: applySalesTax },
        }
        if (stripeCustomerId) {
          sessionParams.customer = stripeCustomerId
          sessionParams.customer_update = { shipping: 'auto', address: 'auto', name: 'auto' }
        } else {
          sessionParams.customer_email = contact.email || undefined
        }
        // For shipped orders, present the single validated Shippo rate as the
        // Stripe shipping_option so Stripe Tax can treat shipping correctly.
        if (shipping > 0) {
          sessionParams.shipping_options = [{
            shipping_rate_data: {
              type: 'fixed_amount',
              fixed_amount: { amount: Math.round(shipping * 100), currency: 'usd' },
              display_name: shippingSnapshotForRate ? `${shippingSnapshotForRate.carrier} ${shippingSnapshotForRate.service}` : 'Shipping',
              tax_behavior: 'exclusive',
              tax_code: shippingTaxCode(),
              delivery_estimate: shippingSnapshotForRate?.deliveryDays ? {
                minimum: { unit: 'business_day', value: Math.max(1, shippingSnapshotForRate.deliveryDays - 1) },
                maximum: { unit: 'business_day', value: shippingSnapshotForRate.deliveryDays + 1 },
              } : undefined,
            },
          }]
        }
        // Local pickup — no shipping_options so shipping stays $0. Still ensure
        // billing address is collected so Stripe Tax has a tax location.
        if (!taxReady) {
          sessionParams.billing_address_collection = 'required'
        }
        // Attempt to create the session. If Stripe Tax is enabled but not fully
        // configured on the merchant's dashboard (e.g. no MO registration yet)
        // Stripe returns a validation error — we retry without automatic_tax
        // so checkout keeps working while Ashley finishes onboarding.
        let taxFallback = false
        try {
          session = await stripe.checkout.sessions.create(sessionParams)
        } catch (firstErr) {
          const msg = String(firstErr?.message || '')
          const shouldRetryWithoutTax = applySalesTax && (
            msg.includes('automatic_tax') ||
            msg.includes('Tax') ||
            msg.includes('tax_id') ||
            msg.includes('registration') ||
            msg.includes('origin address') ||
            msg.includes('shipping address')
          )
          if (!shouldRetryWithoutTax) throw firstErr
          console.warn('[stripe] automatic_tax failed, retrying without it:', msg)
          taxFallback = true
          sessionParams.automatic_tax = { enabled: false }
          // Strip tax_behavior + tax_code so Stripe doesn't reject those either.
          sessionParams.line_items = sessionParams.line_items.map(li => ({
            ...li,
            price_data: { ...li.price_data, tax_behavior: undefined, product_data: { ...li.price_data.product_data, tax_code: undefined } },
          }))
          if (sessionParams.shipping_options) {
            sessionParams.shipping_options = sessionParams.shipping_options.map(o => ({
              shipping_rate_data: { ...o.shipping_rate_data, tax_behavior: undefined, tax_code: undefined },
            }))
          }
          session = await stripe.checkout.sessions.create(sessionParams)
        }
        if (taxFallback) console.warn('[stripe] session created with tax fallback:', session.id)
      } catch (err) {
        console.error('[/api/checkout/stripe] Stripe rejected:', err?.type, err?.code, err?.message, err?.raw?.param)
        const friendly = err?.message?.includes('tax')
          ? 'Sales tax setup on your Stripe account is incomplete. Please enable Stripe Tax and add a Missouri tax registration in your Stripe dashboard, or turn off Apply Sales Tax in admin settings.'
          : (err?.message || 'Unable to start checkout. Please try again in a moment.')
        return handleCORS(NextResponse.json({ error: friendly, code: err?.code || 'stripe_error', detail: err?.message }, { status: 400 }))
      }

      const discount = resolvedCoupon?.discount || 0
      const total = +(subtotal - discount + shipping).toFixed(2)
      // Note: shippingSnapshot already loaded above before Session creation.
      const order = {
        id: orderId, code: orderCode, method: 'stripe',
        items, contact, delivery: delivery || null,
        customerId: getCustomer()?.cid || null,
        customerEmail: (getCustomer()?.email || contact.email || '').toLowerCase() || null,
        coupon: resolvedCoupon ? { code: resolvedCoupon.code, discountPct: resolvedCoupon.discountPct, discount } : null,
        totals: { subtotal:+subtotal.toFixed(2), discount, shipping:+shipping.toFixed(2), total },
        stripeSessionId: session.id,
        stripeCustomerId: stripeCustomerId || null,
        // Phase 8 · Stripe Tax — final tax values are stored by the webhook /
        // /checkout/stripe/verify handler after Stripe confirms payment.
        automaticTaxEnabled: applySalesTax,
        tax: null,
        status: 'pending_payment',
        // Phase 5A shipping fields (Phase 5B will add tracking + label URL)
        deliveryMethod: delivery?.pickup ? 'local_pickup' : (shipping > 0 ? 'shipping' : 'none'),
        shippingAddressSnapshot: delivery?.shippingAddress || null,
        shippingCarrier: shippingSnapshot?.carrier || null,
        shippingService: shippingSnapshot?.service || null,
        shippingAmount:  shippingSnapshot?.customerAmount ?? +shipping.toFixed(2),
        shippingCurrency: 'USD',
        shippingEstimateDays: shippingSnapshot?.deliveryDays || null,
        shippingEstimateDate: shippingSnapshot?.deliveryDate || null,
        easypostShipmentId: shippingSnapshot?.shipmentId || null,
        easypostRateId: shippingSnapshot?.rateId || null,
        shippoShipmentId: shippingSnapshot?.shipmentId || null,
        shippoRateId: shippingSnapshot?.rateId || null,
        parcelSnapshot: shippingSnapshot?.parcelSnapshot || null,
        shippingQuoteSnapshot: shippingSnapshot,
        createdAt: new Date().toISOString(),
      }
      await db.collection('orders').insertOne(order)
      // Mark the quote as used so it can't be re-consumed (Phase 5B label uses this snapshot).
      if (shippingSnapshot?.quoteId) {
        await db.collection('shipping_quotes').updateOne({ id: shippingSnapshot.quoteId }, { $set: { used: true, usedByOrderId: orderId, usedAt: new Date().toISOString() } })
      }
      if (resolvedCoupon) await consumeCoupon(resolvedCoupon, orderId)
      return handleCORS(NextResponse.json({ url: session.url, orderCode }))
    }

    // Verify Stripe session (used by success page)
    if (route === '/checkout/stripe/verify' && method === 'GET') {
      if (!stripe) return handleCORS(NextResponse.json({ error: 'Stripe not configured' }, { status: 500 }))
      const url = new URL(request.url)
      const sid = url.searchParams.get('session_id')
      if (!sid) return handleCORS(NextResponse.json({ error: 'Missing session_id' }, { status: 400 }))
      try {
        const session = await stripe.checkout.sessions.retrieve(sid, {
          expand: ['total_details.breakdown.taxes', 'total_details.breakdown.discounts', 'line_items.data.discounts', 'customer_details.tax_exempt', 'shipping_cost.shipping_rate'],
        })
        const order = await db.collection('orders').findOne({ stripeSessionId: sid })
        if (order && session.payment_status === 'paid' && order.status !== 'paid') {
          // Phase 8: Persist Stripe Tax data on the order. Cents everywhere.
          const td = session.total_details || {}
          const taxSnapshot = {
            automaticTaxEnabled: session.automatic_tax?.enabled ?? true,
            taxStatus: session.automatic_tax?.status || null,
            amountSubtotalCents: session.amount_subtotal || 0,
            amountShippingCents: session.shipping_cost?.amount_total || (session.total_details?.amount_shipping || 0),
            amountDiscountCents: td.amount_discount || 0,
            amountTaxCents: session.total_details?.amount_tax || 0,
            amountTotalCents: session.amount_total || 0,
            currency: session.currency || 'usd',
            customerTaxLocation: session.customer_details?.address ? {
              country: session.customer_details.address.country,
              state: session.customer_details.address.state,
              city: session.customer_details.address.city,
              postal_code: session.customer_details.address.postal_code,
            } : null,
            taxBreakdown: (td.breakdown?.taxes || []).map(t => ({
              amount: t.amount,
              rate: t.rate?.percentage || null,
              displayName: t.rate?.display_name || null,
              taxType: t.taxability_reason || null,
              jurisdiction: t.rate?.jurisdiction || null,
              inclusive: t.rate?.inclusive || false,
            })),
            paidAt: new Date().toISOString(),
          }
          const patch = {
            status: 'paid',
            paymentStatus: 'paid',
            paidAt: taxSnapshot.paidAt,
            stripePaymentIntent: session.payment_intent,
            tax: taxSnapshot,
            'totals.subtotal': +(taxSnapshot.amountSubtotalCents / 100).toFixed(2),
            'totals.shipping': +(taxSnapshot.amountShippingCents / 100).toFixed(2),
            'totals.discount': +(taxSnapshot.amountDiscountCents / 100).toFixed(2),
            'totals.tax': +(taxSnapshot.amountTaxCents / 100).toFixed(2),
            'totals.total': +(taxSnapshot.amountTotalCents / 100).toFixed(2),
          }
          await db.collection('orders').updateOne({ id: order.id }, { $set: patch })
          // Phase 5B — decrement variant inventory (idempotent per order id)
          decrementInventoryForOrder({ ...order, status: 'paid' }).catch(() => {})
          // Send branded confirmation email now that Stripe has confirmed payment.
          sendOrderConfirmationEmail({ order: { ...order, status: 'paid', tax: taxSnapshot, totals: { ...(order.totals||{}), tax: +(taxSnapshot.amountTaxCents/100).toFixed(2), total: +(taxSnapshot.amountTotalCents/100).toFixed(2), shipping: +(taxSnapshot.amountShippingCents/100).toFixed(2), subtotal: +(taxSnapshot.amountSubtotalCents/100).toFixed(2), discount: +(taxSnapshot.amountDiscountCents/100).toFixed(2) } }, paidNow: true }).catch(() => {})
          // Phase 9: Review request is NEVER fired here.  It is only sent once
          // the order status becomes `delivered` (shipping) or `picked_up`
          // (local pickup) — triggered from the admin status update or from the
          // Shippo tracking webhook.
        }
        const refreshed = await db.collection('orders').findOne({ stripeSessionId: sid })
        return handleCORS(NextResponse.json({ orderCode: refreshed?.code, total: refreshed?.totals?.total, tax: refreshed?.totals?.tax || 0, shipping: refreshed?.totals?.shipping || 0, subtotal: refreshed?.totals?.subtotal || 0, paid: session.payment_status === 'paid' }))
      } catch (err) {
        return handleCORS(NextResponse.json({ error: 'Session retrieval failed', detail: err?.message }, { status: 400 }))
      }
    }

    // ----- Phase 8 · Stripe Webhook (source of truth for tax + payment) -----
    // Endpoint: {NEXT_PUBLIC_BASE_URL}/api/webhooks/stripe
    // Add STRIPE_WEBHOOK_SECRET to env vars and register the endpoint in Stripe Dashboard.
    if (route === '/webhooks/stripe' && method === 'POST') {
      if (!stripe) return handleCORS(NextResponse.json({ error: 'Stripe not configured' }, { status: 503 }))
      const raw = await request.text()
      const sig = request.headers.get('stripe-signature') || ''
      const secret = process.env.STRIPE_WEBHOOK_SECRET || ''
      let event
      if (secret) {
        try {
          event = stripe.webhooks.constructEvent(raw, sig, secret)
        } catch (e) {
          return handleCORS(NextResponse.json({ error: 'Invalid webhook signature', detail: e?.message }, { status: 401 }))
        }
      } else {
        // If not configured, accept unsigned payloads for dev-only best-effort.
        try { event = JSON.parse(raw) } catch { return handleCORS(NextResponse.json({ error: 'Bad JSON' }, { status: 400 })) }
      }
      const eventId = event?.id || uuidv4()
      const seen = await db.collection('webhook_events').findOne({ id: eventId })
      if (seen) return handleCORS(NextResponse.json({ ok: true, duplicate: true }))
      await db.collection('webhook_events').insertOne({ id: eventId, source: 'stripe', event: event?.type || null, receivedAt: new Date().toISOString() })

      if (event?.type === 'checkout.session.completed' || event?.type === 'checkout.session.async_payment_succeeded') {
        const sessionId = event.data?.object?.id
        if (sessionId) {
          try {
            const session = await stripe.checkout.sessions.retrieve(sessionId, {
              expand: ['total_details.breakdown.taxes', 'total_details.breakdown.discounts', 'line_items.data.discounts', 'shipping_cost.shipping_rate'],
            })
            const order = await db.collection('orders').findOne({ stripeSessionId: sessionId })
            if (order && session.payment_status === 'paid' && order.status !== 'paid') {
              const td = session.total_details || {}
              const taxSnapshot = {
                automaticTaxEnabled: session.automatic_tax?.enabled ?? true,
                taxStatus: session.automatic_tax?.status || null,
                amountSubtotalCents: session.amount_subtotal || 0,
                amountShippingCents: session.shipping_cost?.amount_total || (td.amount_shipping || 0),
                amountDiscountCents: td.amount_discount || 0,
                amountTaxCents: td.amount_tax || 0,
                amountTotalCents: session.amount_total || 0,
                currency: session.currency || 'usd',
                customerTaxLocation: session.customer_details?.address ? {
                  country: session.customer_details.address.country,
                  state: session.customer_details.address.state,
                  city: session.customer_details.address.city,
                  postal_code: session.customer_details.address.postal_code,
                } : null,
                taxBreakdown: (td.breakdown?.taxes || []).map(t => ({
                  amount: t.amount,
                  rate: t.rate?.percentage || null,
                  displayName: t.rate?.display_name || null,
                  taxType: t.taxability_reason || null,
                  jurisdiction: t.rate?.jurisdiction || null,
                  inclusive: t.rate?.inclusive || false,
                })),
                paidAt: new Date().toISOString(),
              }
              await db.collection('orders').updateOne({ id: order.id }, { $set: {
                status: 'paid',
                paymentStatus: 'paid',
                paidAt: taxSnapshot.paidAt,
                stripePaymentIntent: session.payment_intent,
                tax: taxSnapshot,
                'totals.subtotal': +(taxSnapshot.amountSubtotalCents / 100).toFixed(2),
                'totals.shipping': +(taxSnapshot.amountShippingCents / 100).toFixed(2),
                'totals.discount': +(taxSnapshot.amountDiscountCents / 100).toFixed(2),
                'totals.tax': +(taxSnapshot.amountTaxCents / 100).toFixed(2),
                'totals.total': +(taxSnapshot.amountTotalCents / 100).toFixed(2),
              }})
              decrementInventoryForOrder({ ...order, status: 'paid' }).catch(() => {})
              sendOrderConfirmationEmail({ order: { ...order, status: 'paid', tax: taxSnapshot, totals: { subtotal: +(taxSnapshot.amountSubtotalCents/100).toFixed(2), discount: +(taxSnapshot.amountDiscountCents/100).toFixed(2), shipping: +(taxSnapshot.amountShippingCents/100).toFixed(2), tax: +(taxSnapshot.amountTaxCents/100).toFixed(2), total: +(taxSnapshot.amountTotalCents/100).toFixed(2) } }, paidNow: true }).catch(() => {})
              // Phase 9: Do NOT fire review request from payment webhooks.
            }
          } catch (e) { console.error('stripe webhook session retrieve error:', e?.message) }
        }
      }
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // ----- Phase 8 · Tax preview -----
    // Called from the checkout page whenever the customer's address or cart changes.
    // Returns server-computed tax + total (never trusts the client).
    if (route === '/tax/preview' && method === 'POST') {
      if (!stripe) return handleCORS(NextResponse.json({ error: 'Stripe not configured' }, { status: 503 }))
      const body = await request.json().catch(() => ({}))
      const items = Array.isArray(body.items) ? body.items : []
      const address = normalizeAddress(body.address || body.shippingAddress)
      const pickup = !!body.pickup
      const couponCode = body.couponCode || null
      const shippingQuoteId = body.shippingQuoteId || null
      if (items.length === 0) return handleCORS(NextResponse.json({ error: 'Cart is empty' }, { status: 400 }))
      if (!address) return handleCORS(NextResponse.json({ ok: false, ready: false, reason: 'Enter your complete address to calculate tax.' }))

      // Rebuild trusted subtotal + tax line items (mirrors /checkout/stripe logic).
      const pricingCfg = await getPricingConfig(db).catch(() => null)
      let subtotal = 0
      let shippingCents = 0
      const taxLineRefs = []
      for (const it of items) {
        if (it.type === 'shop') {
          const r = await computeShopItemForCheckout(db, it)
          if (r.error) return handleCORS(NextResponse.json({ error: r.error, code: r.code }, { status: 400 }))
          subtotal += r.subtotal
          const taxCode = resolveProductTaxCode({ type: 'shop', stripeTaxCode: r.product?.stripeTaxCode })
          taxLineRefs.push({ reference: `shop:${r.product.id}:${it.colorId || ''}:${it.size || ''}:${taxLineRefs.length}`, amountCents: Math.round(r.unitAmountCents * r.quantity), quantity: r.quantity, tax_code: taxCode })
          continue
        }
        if (it.productId === 'transfer' && it.transferMode === 'individual') {
          const p = priceTransferWithConfig(await getTransferPricingConfig(), it.transferSizeId, it.quantity)
          if (p.error) return handleCORS(NextResponse.json({ error: p.error }, { status: 400 }))
          subtotal += p.total
          const unit = Math.round((p.total / it.quantity) * 100)
          taxLineRefs.push({ reference: `transfer:${it.transferSizeId}:${taxLineRefs.length}`, amountCents: unit * it.quantity, quantity: it.quantity, tax_code: resolveProductTaxCode({ type: 'transfer' }) })
          continue
        }
        if (it.productId === 'transfer-gang' && it.transferMode === 'gang') {
          const p = priceGangSheetWithConfig(await getTransferPricingConfig(), it.transferSizeId)
          if (p.error) return handleCORS(NextResponse.json({ error: p.error }, { status: 400 }))
          subtotal += p.total
          const unit = Math.round(p.total * 100)
          taxLineRefs.push({ reference: `gangsheet:${it.transferSizeId}:${taxLineRefs.length}`, amountCents: unit, quantity: 1, tax_code: resolveProductTaxCode({ type: 'transfer-gang' }) })
          continue
        }
        const q = calcQuote({ productId: it.productId, quantity: it.quantity, printSizeId: it.printSize, designCount: it.designCount, locations: it.locations || 1, rush: it.rush, pickup: it.pickup, config: pricingCfg })
        if (q.error) return handleCORS(NextResponse.json({ error: q.error }, { status: 400 }))
        subtotal += q.subtotal
        const unit = Math.round(q.unitPrice * 100)
        taxLineRefs.push({ reference: `custom:${it.productId}:${it.colorId || ''}:${it.size || ''}:${taxLineRefs.length}`, amountCents: unit * it.quantity, quantity: it.quantity, tax_code: resolveProductTaxCode({ type: it.productId }) })
      }
      // Coupon discount
      let discount = 0
      let resolvedCoupon = null
      if (couponCode) {
        resolvedCoupon = await resolveCoupon(couponCode, subtotal)
        if (resolvedCoupon) discount = resolvedCoupon.discount || 0
      }
      // Apply discount proportionally across taxable line items (mirrors Stripe's own logic).
      if (discount > 0 && subtotal > 0) {
        const discountRatio = discount / subtotal
        for (const l of taxLineRefs) l.amountCents = Math.round(l.amountCents * (1 - discountRatio))
      }
      // Shipping
      if (!pickup && shippingQuoteId) {
        const q = await db.collection('shipping_quotes').findOne({ id: String(shippingQuoteId) })
        if (q && new Date(q.expiresAt).getTime() >= Date.now()) shippingCents = Math.round((Number(q.customerAmount) || 0) * 100)
      }
      try {
        const taxRes = await calculateStripeTax({
          stripe,
          taxLineItems: taxLineRefs.map(l => ({ amount: l.amountCents, reference: l.reference, tax_code: l.tax_code, quantity: l.quantity, tax_behavior: 'exclusive' })),
          shippingCents,
          address,
        })
        // Extract per-jurisdiction breakdown for a clearer preview + surface Stripe's
        // taxability reason so the customer / admin understand a $0 tax result.
        const jurisdictionBreakdown = (taxRes.calculation?.tax_breakdown || []).map(t => ({
          amount: t.amount,
          taxableAmount: t.taxable_amount || null,
          rate: t.tax_rate_details?.percentage_decimal ? Number(t.tax_rate_details.percentage_decimal) : null,
          jurisdiction: t.tax_rate_details?.state || t.tax_rate_details?.country || null,
          taxType: t.tax_rate_details?.tax_type || null,
          reason: t.taxability_reason || null,
          inclusive: !!t.inclusive,
        }))
        // Bubble up the strongest taxability reason so UI can display it.
        const primaryReason = jurisdictionBreakdown.find(b => b.reason)?.reason || null
        return handleCORS(NextResponse.json({
          ok: true, ready: true,
          currency: taxRes.currency,
          subtotal: +(taxRes.subtotal / 100).toFixed(2),
          discount: +(discount).toFixed(2),
          shipping: +(taxRes.shipping / 100).toFixed(2),
          tax: +(taxRes.tax / 100).toFixed(2),
          total: +(taxRes.total / 100).toFixed(2),
          calculationId: taxRes.calculationId,
          location: taxRes.location,
          breakdown: taxRes.breakdown,
          jurisdictionBreakdown,
          taxabilityReason: primaryReason,
        }))
      } catch (e) {
        return handleCORS(NextResponse.json({ ok: false, ready: false, reason: 'We couldn\'t calculate tax right now. ' + String(e?.message || '').slice(0, 200) }))
      }
    }

    // ----- Phase 8 · Stripe Tax status (admin) -----
    if (route === '/admin/tax/status' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      if (!stripe) return handleCORS(NextResponse.json({ enabled: false, error: 'Stripe not configured' }))
      const regs = await listTaxRegistrations(stripe)
      const key = String(process.env.STRIPE_SECRET_KEY || '')
      const mode = (key.startsWith('sk_live_') || key.startsWith('rk_live_')) ? 'live' : 'test'
      return handleCORS(NextResponse.json({
        enabled: true,
        mode,
        registrations: regs,
        checkedAt: new Date().toISOString(),
      }))
    }

    // ----- Phase 8 · Tax reporting (admin) -----
    if (route === '/admin/tax/report' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const url = new URL(request.url)
      const from = url.searchParams.get('from')
      const to = url.searchParams.get('to')
      const q = { status: 'paid' }
      if (from) q.paidAt = { ...(q.paidAt || {}), $gte: from }
      if (to)   q.paidAt = { ...(q.paidAt || {}), $lte: to }
      const paid = await db.collection('orders').find(q).sort({ paidAt: 1 }).limit(5000).toArray()
      let gross = 0, taxable = 0, nonTaxable = 0, taxCollected = 0, refundedTax = 0, orders = 0
      const byState = {}
      for (const o of paid) {
        orders++
        const total = Number(o.totals?.total) || 0
        const tax = Number(o.totals?.tax || o.tax?.amountTaxCents / 100) || 0
        const subtotal = Number(o.totals?.subtotal) || 0
        gross += total
        taxCollected += tax
        if (tax > 0) taxable += subtotal; else nonTaxable += subtotal
        refundedTax += Number(o.refundedTax) || 0
        const st = o.tax?.customerTaxLocation?.state || o.shippingAddressSnapshot?.state || 'Unknown'
        byState[st] = byState[st] || { orders: 0, taxable: 0, tax: 0, gross: 0 }
        byState[st].orders++
        byState[st].taxable += (tax > 0 ? subtotal : 0)
        byState[st].tax += tax
        byState[st].gross += total
      }
      const rows = Object.entries(byState).map(([st, v]) => ({ state: st, orders: v.orders, taxableSales: +v.taxable.toFixed(2), taxCollected: +v.tax.toFixed(2), grossSales: +v.gross.toFixed(2) })).sort((a,b) => b.taxCollected - a.taxCollected)
      const csv = ['State,Orders,Taxable Sales,Tax Collected,Gross Sales', ...rows.map(r => `${r.state},${r.orders},${r.taxableSales.toFixed(2)},${r.taxCollected.toFixed(2)},${r.grossSales.toFixed(2)}`)].join('\n')
      return handleCORS(NextResponse.json({
        ok: true, range: { from: from || null, to: to || null },
        totals: {
          orders, grossSales: +gross.toFixed(2), taxableSales: +taxable.toFixed(2),
          nonTaxableSales: +nonTaxable.toFixed(2), taxCollected: +taxCollected.toFixed(2),
          refundedTax: +refundedTax.toFixed(2), netTax: +(taxCollected - refundedTax).toFixed(2),
        },
        byState: rows, csv,
      }))
    }

    // ----- Manual payment (Venmo / Zelle / Cash App) -----
    if (route === '/checkout/manual' && method === 'POST') {
      const body = await request.json()
      const { items = [], contact = {}, method: pm, confirmationCode, couponCode, delivery = null, taxLocation = null } = body
      if (!['venmo','zelle','cashapp'].includes(pm)) return handleCORS(NextResponse.json({ error: 'Invalid payment method' }, { status: 400 }))
      if (items.length === 0) return handleCORS(NextResponse.json({ error: 'Cart is empty' }, { status: 400 }))
      if (!confirmationCode || !String(confirmationCode).trim()) return handleCORS(NextResponse.json({ error: 'Confirmation code required' }, { status: 400 }))

      let subtotal = 0, shipping = 0
      const taxLineRefs = []
      // Load fresh pricing config so the backend NEVER trusts client-side unit prices.
      const pricingCfg = await getPricingConfig(db).catch(() => null)
      for (const it of items) {
        // Pre-Designed Shop items: authoritative server-side pricing.
        if (it.type === 'shop') {
          const r = await computeShopItemForCheckout(db, it)
          if (r.error) return handleCORS(NextResponse.json({ error: r.error, code: r.code }, { status: 400 }))
          it.priceBreakdown = r.priceBreakdown
          it.productName = r.product.title
          it.colorId    = r.resolved.colorId
          it.colorName  = r.resolved.colorName
          it.colorHex   = r.resolved.colorHex
          it.size       = r.resolved.size
          it.sku        = r.product.sku
          it.slug       = r.product.slug
          it.unitPrice  = r.unitPrice
          subtotal += r.subtotal
          const taxCode = resolveProductTaxCode({ type: 'shop', stripeTaxCode: r.product?.stripeTaxCode })
          taxLineRefs.push({ reference: `shop:${r.product.id}:${taxLineRefs.length}`, amountCents: Math.round(r.unitAmountCents * r.quantity), quantity: r.quantity, tax_code: taxCode })
          continue
        }
        if (it.productId === 'transfer' && it.transferMode === 'individual') {
          const p = priceTransferWithConfig(await getTransferPricingConfig(), it.transferSizeId, it.quantity)
          if (p.error) return handleCORS(NextResponse.json({ error: p.error }, { status: 400 }))
          subtotal += p.total
          const unit = Math.round((p.total / it.quantity) * 100)
          taxLineRefs.push({ reference: `transfer:${taxLineRefs.length}`, amountCents: unit * it.quantity, quantity: it.quantity, tax_code: resolveProductTaxCode({ type: 'transfer' }) })
          continue
        }
        if (it.productId === 'transfer-gang' && it.transferMode === 'gang') {
          const p = priceGangSheetWithConfig(await getTransferPricingConfig(), it.transferSizeId)
          if (p.error) return handleCORS(NextResponse.json({ error: p.error }, { status: 400 }))
          subtotal += p.total
          const unit = Math.round(p.total * 100)
          taxLineRefs.push({ reference: `gangsheet:${taxLineRefs.length}`, amountCents: unit, quantity: 1, tax_code: resolveProductTaxCode({ type: 'transfer-gang' }) })
          continue
        }
        const q = calcQuote({ productId: it.productId, quantity: it.quantity, printSizeId: it.printSize, designCount: it.designCount, locations: it.locations || 1, rush: it.rush, pickup: it.pickup, config: pricingCfg })
        it.priceBreakdown = {
          basePrice: q.basePrice, includedDesigns: q.includedDesigns, additionalDesignFee: q.additionalDesignFee,
          designCount: q.designCount, extraDesigns: q.extraDesigns, printSize: q.printSize, printFee: q.printFee,
          discountPct: q.discountPct, unitPrice: q.unitPrice,
        }
        subtotal += q.subtotal
        if (!it.pickup) shipping += q.shipping
        const unit = Math.round(q.unitPrice * 100)
        taxLineRefs.push({ reference: `custom:${taxLineRefs.length}`, amountCents: unit * it.quantity, quantity: it.quantity, tax_code: resolveProductTaxCode({ type: it.productId }) })
      }
      // Phase 7 Shippo: validate the server-recorded quote (mirrors /checkout/stripe).
      if (delivery?.shippingQuoteId && !delivery?.pickup) {
        const q = await db.collection('shipping_quotes').findOne({ id: String(delivery.shippingQuoteId) })
        if (!q)                                            return handleCORS(NextResponse.json({ error: 'Shipping quote not found. Please recalculate shipping.' }, { status: 409 }))
        if (new Date(q.expiresAt).getTime() < Date.now())  return handleCORS(NextResponse.json({ error: 'Shipping rate expired. Please recalculate shipping.' }, { status: 410 }))
        const fp = orderFingerprint(items || [], normalizeAddress(delivery.shippingAddress))
        if (fp !== q.fingerprint)                          return handleCORS(NextResponse.json({ error: 'Cart or address changed. Please recalculate shipping.' }, { status: 409 }))
        shipping = Number(q.customerAmount) || 0
      } else if (delivery?.needsShipping && typeof delivery.shippingCost === 'number' && delivery.shippingCost >= 0) {
        shipping = delivery.shippingCost
      }

      const resolvedCoupon = couponCode ? await resolveCoupon(couponCode, subtotal) : null
      const discount = resolvedCoupon?.discount || 0

      // Phase 8: Run Stripe Tax Calculation server-side so manual payments cannot bypass sales tax.
      let taxSnapshot = null
      let taxCents = 0
      // Item · Same tax across Stripe and Venmo/Zelle/Cash App. When the customer
      // has no shipping address (pickup) we still need a jurisdiction — fall back
      // to the client-supplied taxLocation (IP-detected or manually chosen).
      let addressForTax = normalizeAddress(delivery?.shippingAddress)
      if (!addressForTax && taxLocation?.state) {
        addressForTax = normalizeAddress({
          name: contact.name || 'Customer',
          street1: 'Local Pickup', line1: 'Local Pickup',
          city: taxLocation.city || 'St. Louis',
          state: taxLocation.state,
          zip: taxLocation.postal || '',
          country: 'US',
        })
      }
      if (stripe && addressForTax) {
        try {
          // Apply discount proportionally so tax base matches Stripe Checkout behavior.
          const adjRefs = taxLineRefs.map(l => ({ ...l }))
          if (discount > 0 && subtotal > 0) {
            const r = discount / subtotal
            for (const l of adjRefs) l.amountCents = Math.round(l.amountCents * (1 - r))
          }
          const taxRes = await calculateStripeTax({
            stripe,
            taxLineItems: adjRefs.map(l => ({ amount: l.amountCents, reference: l.reference, tax_code: l.tax_code, quantity: l.quantity, tax_behavior: 'exclusive' })),
            shippingCents: Math.round(shipping * 100),
            address: addressForTax,
          })
          taxCents = taxRes.tax
          taxSnapshot = {
            automaticTaxEnabled: true, taxStatus: 'complete',
            amountSubtotalCents: taxRes.subtotal,
            amountShippingCents: taxRes.shipping,
            amountDiscountCents: Math.round(discount * 100),
            amountTaxCents: taxRes.tax,
            amountTotalCents: taxRes.total,
            currency: taxRes.currency,
            customerTaxLocation: taxRes.location,
            taxBreakdown: (taxRes.breakdown || []).flatMap(b => (b.taxBreakdown || []).map(t => ({
              amount: t.amount,
              rate: t.tax_rate_details?.percentage_decimal || null,
              displayName: t.tax_rate_details?.display_name || null,
              jurisdiction: t.jurisdiction || null,
              inclusive: !!t.inclusive,
            }))),
            calculationId: taxRes.calculationId,
          }
        } catch (e) {
          return handleCORS(NextResponse.json({ error: 'Tax could not be calculated. Please review your shipping address.', detail: String(e?.message || '').slice(0, 200) }, { status: 502 }))
        }
      }

      const total = +(subtotal - discount + shipping + (taxCents / 100)).toFixed(2)

      const orderCode = genOrderCode()
      const orderId = uuidv4()
      // Snapshot the Shippo quote too, so admin can create label later.
      let shippingSnapshot = null
      if (delivery?.shippingQuoteId && !delivery?.pickup) {
        const q = await db.collection('shipping_quotes').findOne({ id: String(delivery.shippingQuoteId) })
        if (q) shippingSnapshot = {
          quoteId: q.id, rateId: q.rateId, shipmentId: q.shipmentId,
          carrier: q.carrier, service: q.service,
          customerAmount: q.customerAmount, actualCost: q.rawAmount, subsidy: q.subsidy,
          deliveryDays: q.deliveryDays, deliveryDate: q.deliveryDate,
          parcelSnapshot: q.parcelSnapshot, isMock: !!q.mock,
        }
      }
      const doc = {
        id: orderId, code: orderCode, method: pm,
        items, contact, delivery, confirmationCode: String(confirmationCode).trim(),
        customerId: getCustomer()?.cid || null,
        customerEmail: (getCustomer()?.email || contact.email || '').toLowerCase() || null,
        coupon: resolvedCoupon ? { code: resolvedCoupon.code, discountPct: resolvedCoupon.discountPct, discount } : null,
        totals: {
          subtotal: +subtotal.toFixed(2), discount, shipping: +shipping.toFixed(2),
          tax: +(taxCents / 100).toFixed(2), total,
        },
        automaticTaxEnabled: !!taxSnapshot,
        tax: taxSnapshot,
        deliveryMethod: delivery?.pickup ? 'local_pickup' : (shipping > 0 ? 'shipping' : 'none'),
        shippingAddressSnapshot: delivery?.shippingAddress || null,
        shippingCarrier: shippingSnapshot?.carrier || null,
        shippingService: shippingSnapshot?.service || null,
        shippingAmount: shippingSnapshot?.customerAmount ?? +shipping.toFixed(2),
        shippingCurrency: 'USD',
        shippingEstimateDays: shippingSnapshot?.deliveryDays || null,
        shippoShipmentId: shippingSnapshot?.shipmentId || null,
        shippoRateId: shippingSnapshot?.rateId || null,
        parcelSnapshot: shippingSnapshot?.parcelSnapshot || null,
        shippingQuoteSnapshot: shippingSnapshot,
        status: 'pending_verification',
        createdAt: new Date().toISOString(),
      }
      await db.collection('orders').insertOne(doc)
      if (shippingSnapshot?.quoteId) {
        await db.collection('shipping_quotes').updateOne({ id: shippingSnapshot.quoteId }, { $set: { used: true, usedByOrderId: orderId, usedAt: new Date().toISOString() } })
      }
      if (resolvedCoupon) await consumeCoupon(resolvedCoupon, orderId)
      // Fire-and-forget confirmation email so a failing SMTP doesn't block checkout.
      sendOrderConfirmationEmail({ order: doc, paidNow: false }).catch(() => {})
      return handleCORS(NextResponse.json({ orderCode, status: doc.status, total: doc.totals.total, tax: doc.totals.tax, discount }))
    }

    // ----- Customer Auth (Email/Password) -----
    if (route === '/auth/register' && method === 'POST') {
      const body = await request.json()
      const email = String(body.email || '').trim().toLowerCase()
      const password = String(body.password || '')
      const name = String(body.name || '').trim()
      const phone = String(body.phone || '').trim()
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return handleCORS(NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 }))
      if (password.length < 6) return handleCORS(NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 }))
      if (!name) return handleCORS(NextResponse.json({ error: 'Name is required.' }, { status: 400 }))
      const existing = await db.collection('customers').findOne({ email })
      if (existing) return handleCORS(NextResponse.json({ error: 'This email is already registered. Please sign in or reset your password.' }, { status: 409 }))
      const passwordHash = await bcrypt.hash(password, 10)
      const doc = { id: uuidv4(), email, name, phone, passwordHash, createdAt: new Date().toISOString() }
      await db.collection('customers').insertOne(doc)

      // Issue a personal WELCOME10 grant (one-time use per customer)
      try {
        await db.collection('coupon_grants').insertOne({
          id: uuidv4(),
          code: 'WELCOME10',
          customerId: doc.id,
          customerEmail: email,
          used: false,
          issuedAt: new Date().toISOString(),
        })
      } catch (e) { /* non-blocking */ }

      // Fire-and-forget welcome email (do not block signup on SMTP)
      sendWelcomeEmail({ to: email, customerName: name, couponCode: 'WELCOME10' })
        .then(r => { if (!r.ok) console.warn('welcome email failed:', r.error) })
        .catch(err => console.warn('welcome email error:', err?.message))

      const token = signCustomerToken({ cid: doc.id, email, name })
      const res = NextResponse.json({ ok: true, customer: { id: doc.id, email, name, phone } })
      res.cookies.set(CUSTOMER_COOKIE, token, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 60*60*24*30, path: '/' })
      return handleCORS(res)
    }

    // Forgot password — always returns 200 to avoid email enumeration.
    if (route === '/auth/forgot-password' && method === 'POST') {
      const body = await request.json()
      const email = String(body.email || '').trim().toLowerCase()
      const generic = { ok: true, message: 'If an account with that email exists, we sent a reset link.' }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return handleCORS(NextResponse.json(generic))
      const user = await db.collection('customers').findOne({ email })
      if (!user) return handleCORS(NextResponse.json(generic))
      // Invalidate previous unused tokens for this user
      try { await db.collection('password_resets').updateMany({ customerId: user.id, used: false }, { $set: { used: true, invalidated: true } }) } catch {}
      const rawToken = crypto.randomBytes(32).toString('base64url')
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex')
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString() // 1 hour
      await db.collection('password_resets').insertOne({
        id: uuidv4(), tokenHash, customerId: user.id, email: user.email,
        used: false, expiresAt, createdAt: new Date().toISOString()
      })
      const base = process.env.NEXT_PUBLIC_BASE_URL || ''
      const link = `${base.replace(/\/$/, '')}/reset-password/${rawToken}`
      // Fire and forget
      sendPasswordResetEmail({ to: user.email, customerName: user.name, resetLink: link })
        .then(r => { if (!r.ok) console.warn('reset email failed:', r.error) })
        .catch(err => console.warn('reset email error:', err?.message))
      return handleCORS(NextResponse.json(generic))
    }

    if (route === '/auth/reset-password' && method === 'POST') {
      const body = await request.json()
      const rawToken = String(body.token || '').trim()
      const newPassword = String(body.password || '')
      if (!rawToken) return handleCORS(NextResponse.json({ error: 'Missing token' }, { status: 400 }))
      if (newPassword.length < 6) return handleCORS(NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 }))
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex')
      const tokenDoc = await db.collection('password_resets').findOne({ tokenHash, used: false })
      if (!tokenDoc) return handleCORS(NextResponse.json({ error: 'This reset link is invalid or has already been used.' }, { status: 400 }))
      if (new Date(tokenDoc.expiresAt).getTime() < Date.now()) return handleCORS(NextResponse.json({ error: 'This reset link has expired. Please request a new one.' }, { status: 400 }))
      const passwordHash = await bcrypt.hash(newPassword, 10)
      await db.collection('customers').updateOne({ id: tokenDoc.customerId }, { $set: { passwordHash, passwordUpdatedAt: new Date().toISOString() } })
      await db.collection('password_resets').updateOne({ id: tokenDoc.id }, { $set: { used: true, usedAt: new Date().toISOString() } })
      return handleCORS(NextResponse.json({ ok: true, message: 'Your password has been reset. You can now sign in.' }))
    }

    // Validate a coupon (used at checkout). Optional customerId/email for per-customer rules.
    if (route === '/coupons/validate' && method === 'POST') {
      const body = await request.json()
      const code = String(body.code || '').trim().toUpperCase()
      const subtotal = Number(body.subtotal || 0)
      if (!code) return handleCORS(NextResponse.json({ valid: false, error: 'Enter a promo code.' }))
      const coupon = await db.collection('coupons').findOne({ code, active: { $ne: false } })
      if (!coupon) return handleCORS(NextResponse.json({ valid: false, error: 'This code isn’t valid.' }))
      const u = getCustomer()
      const allowGuests = coupon.allowGuests !== undefined ? !!coupon.allowGuests : !coupon.perCustomer
      // WELCOME10 (and other perCustomer=true coupons) require a matching one-time grant per customer
      if (coupon.perCustomer) {
        if (!u) return handleCORS(NextResponse.json({ valid: false, error: 'Please sign in to use this code.' }))
        const grant = await db.collection('coupon_grants').findOne({ code, customerId: u.cid })
        if (!grant) return handleCORS(NextResponse.json({ valid: false, error: 'This code isn’t available for your account.' }))
        if (grant.used) return handleCORS(NextResponse.json({ valid: false, error: 'You’ve already used this code.' }))
      } else if (!allowGuests && !u) {
        return handleCORS(NextResponse.json({ valid: false, error: 'Please sign in to use this code.' }))
      }
      const discountPct = Number(coupon.discountPct || 0)
      const discount = subtotal > 0 ? +(subtotal * discountPct).toFixed(2) : 0
      return handleCORS(NextResponse.json({
        valid: true, code, discountPct, discount,
        description: coupon.description || `${Math.round(discountPct*100)}% off`,
      }))
    }

    if (route === '/auth/login' && method === 'POST') {
      const body = await request.json()
      const email = String(body.email || '').trim().toLowerCase()
      const password = String(body.password || '')
      if (!email || !password) return handleCORS(NextResponse.json({ error: 'Email and password required' }, { status: 400 }))
      const user = await db.collection('customers').findOne({ email })
      if (!user) return handleCORS(NextResponse.json({ error: 'Invalid email or password' }, { status: 401 }))
      const ok = await bcrypt.compare(password, user.passwordHash || '')
      if (!ok) return handleCORS(NextResponse.json({ error: 'Invalid email or password' }, { status: 401 }))
      const token = signCustomerToken({ cid: user.id, email: user.email, name: user.name })
      const res = NextResponse.json({ ok: true, customer: { id: user.id, email: user.email, name: user.name, phone: user.phone || '' } })
      res.cookies.set(CUSTOMER_COOKIE, token, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 60*60*24*30, path: '/' })
      return handleCORS(res)
    }

    if (route === '/auth/logout' && method === 'POST') {
      const res = NextResponse.json({ ok: true })
      res.cookies.set(CUSTOMER_COOKIE, '', { httpOnly: true, secure: true, maxAge: 0, path: '/' })
      return handleCORS(res)
    }

    if (route === '/auth/me' && method === 'GET') {
      const u = getCustomer()
      if (!u) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const user = await db.collection('customers').findOne({ id: u.cid })
      if (!user) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      return handleCORS(NextResponse.json({ customer: { id: user.id, email: user.email, name: user.name, phone: user.phone || '' } }))
    }

    // Customer's orders (all) — used by /account
    if (route === '/auth/orders' && method === 'GET') {
      const u = getCustomer()
      if (!u) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const raw = await db.collection('orders').find({ $or: [{ customerId: u.cid }, { 'contact.email': u.email }] }).sort({ createdAt: -1 }).limit(100).toArray()
      return handleCORS(NextResponse.json({ orders: raw.map(({ _id, ...o }) => o) }))
    }

    // Admin: reset website data (nuke test data)
    if (route === '/admin/reset' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const includeCustomers = !!body.includeCustomers
      const collections = ['orders','designs','conversations','coupon_usages','coupon_grants','password_resets','reviews','custom_mockups','notifications']
      const results = {}
      for (const c of collections) {
        try { const r = await db.collection(c).deleteMany({}); results[c] = r.deletedCount } catch { results[c] = 0 }
      }
      if (includeCustomers) {
        try { const r = await db.collection('customers').deleteMany({}); results.customers = r.deletedCount } catch { results.customers = 0 }
      }
      return handleCORS(NextResponse.json({ ok: true, deleted: results, includeCustomers }))
    }

    // ----- Reviews (customer-generated) -----
    // Public: list approved reviews
    if (route === '/reviews' && method === 'GET') {
      const raw = await db.collection('reviews').find({ status: 'approved' }).sort({ createdAt: -1 }).limit(50).toArray()
      return handleCORS(NextResponse.json({ reviews: raw.map(({ _id, ...r }) => r) }))
    }

    // Customer: submit a review (must be signed in)
    if (route === '/reviews' && method === 'POST') {
      const u = getCustomer()
      if (!u) return handleCORS(NextResponse.json({ error: 'Please sign in to leave a review.' }, { status: 401 }))
      const body = await request.json()
      const rating = Math.max(1, Math.min(5, Math.round(Number(body.rating || 0))))
      const text = String(body.text || '').trim()
      const imageDataUrl = body.imageDataUrl ? String(body.imageDataUrl) : null
      const productId = String(body.productId || '')
      if (!rating) return handleCORS(NextResponse.json({ error: 'Please choose a star rating.' }, { status: 400 }))
      if (text.length < 3) return handleCORS(NextResponse.json({ error: 'Please write at least a few words.' }, { status: 400 }))
      const doc = {
        id: uuidv4(), rating, text, imageDataUrl, productId,
        customerId: u.cid, customerName: u.name || u.email.split('@')[0], customerEmail: u.email,
        status: 'pending', createdAt: new Date().toISOString(),
      }
      await db.collection('reviews').insertOne(doc)
      return handleCORS(NextResponse.json({ ok: true, review: { ...doc, imageDataUrl: !!imageDataUrl } }))
    }

    // Admin: list all reviews
    if (route === '/admin/reviews' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const raw = await db.collection('reviews').find({}).sort({ createdAt: -1 }).limit(500).toArray()
      return handleCORS(NextResponse.json({ reviews: raw.map(({ _id, ...r }) => r) }))
    }

    // Admin: update review status (approve/hide/reject) or delete
    const reviewMatch = route.match(/^\/admin\/reviews\/([\w-]+)$/)
    if (reviewMatch && method === 'PUT') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json()
      const status = String(body.status || '')
      if (!['approved','pending','hidden','rejected'].includes(status)) return handleCORS(NextResponse.json({ error: 'Invalid status' }, { status: 400 }))
      await db.collection('reviews').updateOne({ id: reviewMatch[1] }, { $set: { status, moderatedAt: new Date().toISOString() } })
      return handleCORS(NextResponse.json({ ok: true }))
    }
    if (reviewMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      await db.collection('reviews').deleteOne({ id: reviewMatch[1] })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // ----- Review Request Token Flow (post-payment CTA) -----
    // Public: verify a signed review token from an emailed link.
    if (route === '/review/verify' && method === 'GET') {
      const url = new URL(request.url)
      const token = url.searchParams.get('token')
      const v = verifyReviewToken(token)
      if (!v || !v.orderId) return handleCORS(NextResponse.json({ error: 'Invalid or expired token' }, { status: 400 }))
      const order = await db.collection('orders').findOne({ id: v.orderId })
      if (!order) return handleCORS(NextResponse.json({ error: 'Order not found' }, { status: 404 }))
      const existing = await db.collection('reviews').findOne({ orderId: order.id })
      // Give the /reviews/submit page enough to identify the customer & pre-fill the form.
      return handleCORS(NextResponse.json({
        ok: true,
        alreadySubmitted: !!existing,
        order: {
          id: order.id,
          code: order.code,
          customerName: order.contact?.name || order.customerName || '',
          customerEmail: order.contact?.email || order.customerEmail || v.email,
          items: (order.items || []).map(i => ({ name: i.productName || i.name || 'Custom item', qty: i.quantity || i.qty || 1 })),
          createdAt: order.createdAt,
        },
      }))
    }

    // Public: submit a review using a signed token (no login required).
    if (route === '/reviews/from-token' && method === 'POST') {
      const body = await request.json().catch(() => ({}))
      const v = verifyReviewToken(body.token)
      if (!v || !v.orderId) return handleCORS(NextResponse.json({ error: 'Invalid or expired token' }, { status: 400 }))
      const order = await db.collection('orders').findOne({ id: v.orderId })
      if (!order) return handleCORS(NextResponse.json({ error: 'Order not found' }, { status: 404 }))
      const rating = Math.max(1, Math.min(5, Math.round(Number(body.rating || 0))))
      const text = String(body.text || '').trim()
      const imageDataUrl = body.imageDataUrl ? String(body.imageDataUrl) : null
      const displayName = String(body.customerName || order.contact?.name || order.customerName || '').trim() || 'Customer'
      if (!rating) return handleCORS(NextResponse.json({ error: 'Please choose a star rating.' }, { status: 400 }))
      if (text.length < 3) return handleCORS(NextResponse.json({ error: 'Please write at least a few words.' }, { status: 400 }))
      // Only one review per order via this token
      const existing = await db.collection('reviews').findOne({ orderId: order.id })
      if (existing) return handleCORS(NextResponse.json({ error: 'A review has already been submitted for this order. Thank you!' }, { status: 409 }))
      const doc = {
        id: uuidv4(),
        rating, text, imageDataUrl,
        orderId: order.id, orderCode: order.code,
        customerId: order.customerId || null,
        customerName: displayName,
        customerEmail: order.contact?.email || order.customerEmail || v.email,
        source: 'token',
        status: 'pending',
        createdAt: new Date().toISOString(),
      }
      await db.collection('reviews').insertOne(doc)
      await db.collection('orders').updateOne({ id: order.id }, { $set: { reviewSubmittedAt: doc.createdAt, reviewId: doc.id } })
      return handleCORS(NextResponse.json({ ok: true, review: { id: doc.id, rating, text, hasImage: !!imageDataUrl } }))
    }

    // Admin: manually (re)send a review request email for a specific order.
    // Phase 9: Only permitted when the order is `delivered`, `picked_up`,
    // `shipped`, or `completed`.
    const adminReviewSendMatch = route.match(/^\/admin\/orders\/([\w-]+)\/send-review-request$/)
    if (adminReviewSendMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const order = await db.collection('orders').findOne({ id: adminReviewSendMatch[1] })
      if (!order) return handleCORS(NextResponse.json({ error: 'Order not found' }, { status: 404 }))
      const st = String(order.status || '').toLowerCase()
      if (!['delivered', 'picked_up', 'shipped', 'completed'].includes(st)) {
        return handleCORS(NextResponse.json({ ok: false, error: `Review request can only be sent for shipped, completed, delivered or picked-up orders (current status: ${st || 'none'}).` }, { status: 409 }))
      }
      // Force resend even if already sent
      await db.collection('orders').updateOne({ id: order.id }, { $set: { reviewRequestForceResend: true } })
      const res = await triggerReviewRequest(order, 'admin_manual_resend')
      return handleCORS(NextResponse.json({ ok: !!res?.ok, ...res }))
    }

    // Admin: list orders in a review-eligible or already-sent state.
    if (route === '/admin/review-requests' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const orders = await db.collection('orders')
        .find({ $or: [ { status: { $in: ['delivered', 'picked_up', 'shipped', 'completed'] } }, { reviewRequestSentAt: { $ne: null } } ] })
        .sort({ deliveredAt: -1, paidAt: -1, createdAt: -1 })
        .limit(200)
        .toArray()
      const rows = orders.map(o => ({
        id: o.id,
        code: o.code,
        status: o.status,
        paidAt: o.paidAt || o.createdAt,
        deliveredAt: o.deliveredAt || null,
        createdAt: o.createdAt,
        customerName: o.contact?.name || o.customerName || '',
        customerEmail: o.contact?.email || o.customerEmail || '',
        totals: o.totals || null,
        reviewRequestSentAt: o.reviewRequestSentAt || null,
        reviewRequestFirstSentAt: o.reviewRequestFirstSentAt || null,
        reviewRequestStatus: o.reviewRequestStatus || null,
        reviewRequestTriggerStatus: o.reviewRequestTriggerStatus || null,
        reviewRequestTriggerSource: o.reviewRequestTriggerSource || null,
        reviewRequestError: o.reviewRequestError || null,
        reviewRequestSendAttempts: o.reviewRequestSendAttempts || 0,
        reviewSubmittedAt: o.reviewSubmittedAt || null,
        reviewId: o.reviewId || null,
      }))
      return handleCORS(NextResponse.json({ orders: rows }))
    }

    // ----- Admin: Product Pricing Management -----
    // GET /api/admin/pricing → returns the FULL config (including inactive products)
    if (route === '/admin/pricing' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const cfg = await getPricingConfig(db)
      // Build a display-friendly rows array so the admin table can bind directly.
      const rows = Object.entries(PRODUCTS).map(([pid, p]) => {
        const c = cfg[pid] || {}
        return {
          productId: pid,
          name: p.name,
          defaultSizes: Array.isArray(p.sizes) ? p.sizes : [],
          sizes: Array.isArray(c.sizes) && c.sizes.length ? c.sizes : (Array.isArray(p.sizes) ? p.sizes : []),
          basePrice: Number.isFinite(Number(c.basePrice)) ? Number(c.basePrice) : Number(p.basePrice),
          includedDesigns: Number.isFinite(Number(c.includedDesigns)) ? Number(c.includedDesigns) : Number(p.includedDesigns ?? 1),
          additionalDesignFee: Number.isFinite(Number(c.additionalDesignFee)) ? Number(c.additionalDesignFee) : Number(p.additionalDesignFee ?? p.extraLocationFee ?? 3),
          status: c.status || 'active',
          updatedAt: c.updatedAt || null,
        }
      })
      return handleCORS(NextResponse.json({ pricing: rows }))
    }

    // PUT /api/admin/pricing/:productId → update one product's pricing config
    const adminPricingMatch = route.match(/^\/admin\/pricing\/([\w-]+)$/)
    if (adminPricingMatch && method === 'PUT') {
      const admin = getAdminUser()
      if (!admin) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const productId = adminPricingMatch[1]
      if (!PRODUCTS[productId]) return handleCORS(NextResponse.json({ error: 'Unknown product' }, { status: 404 }))
      const body = await request.json().catch(() => ({}))
      // Validation
      const upd = {}
      if (body.basePrice !== undefined) {
        const v = Number(body.basePrice)
        if (!Number.isFinite(v) || v < 0) return handleCORS(NextResponse.json({ error: 'Base price must be 0 or greater.' }, { status: 400 }))
        upd.basePrice = +v.toFixed(2)
      }
      if (body.includedDesigns !== undefined) {
        const raw = Number(body.includedDesigns)
        if (!Number.isFinite(raw) || raw < 0 || !Number.isInteger(raw)) return handleCORS(NextResponse.json({ error: 'Included designs must be a whole number 0 or greater.' }, { status: 400 }))
        upd.includedDesigns = raw
      }
      if (body.additionalDesignFee !== undefined) {
        const v = Number(body.additionalDesignFee)
        if (!Number.isFinite(v) || v < 0) return handleCORS(NextResponse.json({ error: 'Additional design fee must be 0 or greater.' }, { status: 400 }))
        upd.additionalDesignFee = +v.toFixed(2)
      }
      if (body.status !== undefined) {
        if (!['active', 'inactive'].includes(body.status)) return handleCORS(NextResponse.json({ error: 'Status must be "active" or "inactive".' }, { status: 400 }))
        upd.status = body.status
      }
      // Per-product available sizes (Designer Studio). Filters out unknown entries.
      if (body.sizes !== undefined) {
        if (!Array.isArray(body.sizes)) return handleCORS(NextResponse.json({ error: 'Sizes must be an array.' }, { status: 400 }))
        const defaults = Array.isArray(PRODUCTS[productId]?.sizes) ? PRODUCTS[productId].sizes : []
        const allowed = new Set([...defaults, ...['XS','S','M','L','XL','2XL','3XL','4XL','5XL','Standard','Bifold','Cardholder']])
        const cleaned = body.sizes.map(s => String(s).trim()).filter(s => allowed.has(s))
        if (cleaned.length === 0) return handleCORS(NextResponse.json({ error: 'At least one size must remain active.' }, { status: 400 }))
        upd.sizes = cleaned
      }
      if (Object.keys(upd).length === 0) return handleCORS(NextResponse.json({ error: 'Nothing to update.' }, { status: 400 }))
      upd.updatedAt = new Date().toISOString()
      upd.updatedBy = admin?.username || 'admin'
      await db.collection('product_pricing').updateOne(
        { productId },
        {
          $set: upd,
          $setOnInsert: { productId, name: PRODUCTS[productId].name, createdAt: new Date().toISOString() },
        },
        { upsert: true }
      )
      invalidatePricingCache()
      // Return the fresh row so the UI can rebind without a second fetch.
      const doc = await db.collection('product_pricing').findOne({ productId })
      return handleCORS(NextResponse.json({
        ok: true,
        message: 'Product pricing updated successfully.',
        product: {
          productId,
          name: doc?.name || PRODUCTS[productId].name,
          basePrice: Number(doc?.basePrice),
          includedDesigns: Number(doc?.includedDesigns),
          additionalDesignFee: Number(doc?.additionalDesignFee),
          status: doc?.status || 'active',
          updatedAt: doc?.updatedAt,
        },
      }))
    }





    // ----- Hoodie Waitlist (Coming Soon signup) -----
    if (route === '/hoodie-waitlist' && method === 'POST') {
      const body = await request.json().catch(() => ({}))
      const email = String(body.email || '').trim().toLowerCase()
      const rx = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
      if (!rx.test(email)) return handleCORS(NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 }))
      const exists = await db.collection('hoodie_waitlist').findOne({ email })
      if (exists) return handleCORS(NextResponse.json({ ok: true, alreadyOnList: true, message: "You're already on the list — we'll let you know!" }))
      const doc = {
        id: uuidv4(),
        email,
        source: String(body.source || 'homepage'),
        createdAt: new Date().toISOString(),
      }
      try {
        await db.collection('hoodie_waitlist').insertOne(doc)
      } catch (e) {
        // race-condition duplicate — treat as success
        if (String(e?.code) === '11000') return handleCORS(NextResponse.json({ ok: true, alreadyOnList: true }))
        throw e
      }
      return handleCORS(NextResponse.json({ ok: true, alreadyOnList: false, message: "You're on the list! We'll email when premium hoodies drop." }))
    }

    if (route === '/admin/hoodie-waitlist' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const raw = await db.collection('hoodie_waitlist').find({}).sort({ createdAt: -1 }).limit(5000).toArray()
      return handleCORS(NextResponse.json({ entries: raw.map(({ _id, ...r }) => r), count: raw.length }))
    }

    const hoodieDelMatch = route.match(/^\/admin\/hoodie-waitlist\/([\w-]+)$/)
    if (hoodieDelMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      await db.collection('hoodie_waitlist').deleteOne({ id: hoodieDelMatch[1] })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // ===== Product Colors (Manage Products) =====
    // Public — customer uploads their own mockup during checkout (goes to Cloudinary)
    if (route === '/upload-mockup' && method === 'POST') {
      if (!process.env.CLOUDINARY_CLOUD_NAME) return handleCORS(NextResponse.json({ error: 'Uploads temporarily unavailable.' }, { status: 500 }))
      const body = await request.json().catch(() => ({}))
      const dataUrl = String(body.dataUrl || '')
      if (!dataUrl.startsWith('data:')) return handleCORS(NextResponse.json({ error: 'Invalid file data.' }, { status: 400 }))
      if (dataUrl.length > 100 * 1024 * 1024 * 1.4) return handleCORS(NextResponse.json({ error: 'File too large (max 100MB).' }, { status: 400 }))
      try {
        // Optimise large raster images with sharp before Cloudinary — matches the
        // pipeline used by /admin/upload-image so mockup uploads accept the same
        // 100 MB source files.  Non-image data (PDF/video) passes through.
        let uploadPayload = dataUrl
        const rasterMatch = dataUrl.match(/^data:image\/(png|jpe?g|webp|gif|avif|heic);base64,/i)
        if (rasterMatch) {
          const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
          const buf = Buffer.from(b64, 'base64')
          if (buf.length > 4 * 1024 * 1024) {
            try {
              const sharp = require('sharp')
              const outBuf = await sharp(buf, { failOn: 'none' })
                .rotate()
                .resize({ width: 3000, height: 3000, fit: 'inside', withoutEnlargement: true })
                .webp({ quality: 85, effort: 4 })
                .toBuffer()
              uploadPayload = 'data:image/webp;base64,' + outBuf.toString('base64')
            } catch (optErr) {
              console.warn('[upload-mockup] sharp optimise failed, uploading original', optErr?.message)
            }
          }
        }
        const res = await cloudinary.uploader.upload(uploadPayload, {
          folder: 'nomadz-gear/customer-mockups',
          resource_type: 'auto', // image, pdf, video, raw
          overwrite: false,
          use_filename: true,
          unique_filename: true,
        })
        return handleCORS(NextResponse.json({ ok: true, url: res.secure_url, publicId: res.public_id, format: res.format, bytes: res.bytes }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: 'Upload failed. ' + (e?.message || '') }, { status: 500 }))
      }
    }

    // Admin — upload image to Cloudinary. Accepts { dataUrl: 'data:image/png;base64,...' }.
    // Server-side pipeline: (1) sanitise MIME, (2) enforce a 100 MB hard cap on
    // the source file, (3) if the decoded buffer is > 4 MB and NOT an SVG,
    // run it through `sharp` — resize to a max edge of 2400 px and re-encode
    // as WebP q=82 (preserves transparency) so the FINAL Cloudinary asset is
    // web-optimised regardless of how large the source was.
    if (route === '/admin/upload-image' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      if (!process.env.CLOUDINARY_CLOUD_NAME) return handleCORS(NextResponse.json({ error: 'Cloudinary is not configured.' }, { status: 500 }))
      const body = await request.json().catch(() => ({}))
      const dataUrl = String(body.dataUrl || '')
      if (!dataUrl.startsWith('data:image/')) return handleCORS(NextResponse.json({ error: 'Invalid image data.' }, { status: 400 }))
      // Enforce ~100MB max (matches all other upload flows across the site)
      if (dataUrl.length > 100 * 1024 * 1024 * 1.4) return handleCORS(NextResponse.json({ error: 'Image too large (max 100MB).' }, { status: 400 }))
      // MIME allow-list — Cloudinary rejects everything else anyway but we
      // fail fast here so the admin sees a clear error.
      const mimeMatch = dataUrl.match(/^data:(image\/(png|jpe?g|webp|svg\+xml|gif|avif|heic));base64,/i)
      if (!mimeMatch) return handleCORS(NextResponse.json({ error: 'Unsupported image type — use PNG, JPG, WEBP, SVG, GIF, AVIF or HEIC.' }, { status: 415 }))
      const mime = mimeMatch[1].toLowerCase()
      try {
        let uploadPayload = dataUrl
        // Optimise large raster sources with sharp before we send to Cloudinary.
        // SVGs are passed through untouched (Cloudinary sanitises them and we
        // don't want to lose vector fidelity).
        if (mime !== 'image/svg+xml') {
          const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
          const buf = Buffer.from(b64, 'base64')
          if (buf.length > 4 * 1024 * 1024) {
            try {
              const sharp = require('sharp')
              const outBuf = await sharp(buf, { failOn: 'none' })
                .rotate() // honour EXIF orientation
                .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
                .webp({ quality: 82, effort: 4 })
                .toBuffer()
              uploadPayload = 'data:image/webp;base64,' + outBuf.toString('base64')
            } catch (optErr) {
              console.warn('[upload-image] sharp optimise failed, uploading original', optErr?.message)
              // Fall through with the untouched dataUrl.
            }
          }
        }
        const res = await cloudinary.uploader.upload(uploadPayload, {
          folder: 'nomadz-gear/product-colors',
          resource_type: 'image',
          overwrite: false,
          use_filename: false,
          transformation: [{ quality: 'auto:good', fetch_format: 'auto' }],
        })
        return handleCORS(NextResponse.json({ ok: true, url: res.secure_url, publicId: res.public_id }))
      } catch (e) {
        console.error('Cloudinary upload failed', e)
        return handleCORS(NextResponse.json({ error: 'Upload failed. ' + (e?.message || '') }, { status: 500 }))
      }
    }

    // Public read — list active colors grouped by product for Studio & homepage
    if (route === '/product-colors' && method === 'GET') {
      const rows = await db.collection('product_colors').find({ active: true }).sort({ productId: 1, displayOrder: 1, createdAt: 1 }).toArray()
      return handleCORS(NextResponse.json({ colors: rows.map(({ _id, ...r }) => r) }))
    }

    // Admin — list ALL colors (including inactive/archived)
    if (route === '/admin/product-colors' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const rows = await db.collection('product_colors').find({}).sort({ productId: 1, displayOrder: 1, createdAt: 1 }).toArray()
      return handleCORS(NextResponse.json({ colors: rows.map(({ _id, ...r }) => r) }))
    }

    // Admin — create a new color
    if (route === '/admin/product-colors' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const productId = String(body.productId || '').trim()
      const name = String(body.name || '').trim()
      const hex = String(body.hex || '').trim().toLowerCase()
      const frontImageUrl = String(body.frontImageUrl || '').trim()
      if (!['tshirt', 'tote', 'wallet'].includes(productId)) return handleCORS(NextResponse.json({ error: 'Invalid product' }, { status: 400 }))
      if (!name) return handleCORS(NextResponse.json({ error: 'Color name required' }, { status: 400 }))
      if (!/^#[0-9a-f]{6}$/i.test(hex)) return handleCORS(NextResponse.json({ error: 'Invalid hex code (e.g. #1a2b3c)' }, { status: 400 }))
      if (!frontImageUrl) return handleCORS(NextResponse.json({ error: 'Front image required' }, { status: 400 }))
      const slug = String(body.slug || name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || uuidv4().slice(0,8)
      // Prevent duplicate slug per product
      const dup = await db.collection('product_colors').findOne({ productId, slug })
      if (dup) return handleCORS(NextResponse.json({ error: 'A color with this slug already exists for this product.' }, { status: 400 }))
      const now = new Date().toISOString()
      const doc = {
        id: uuidv4(),
        productId, name, slug, hex,
        frontImageUrl,
        backImageUrl: body.backImageUrl ? String(body.backImageUrl) : null,
        sideImageUrl: body.sideImageUrl ? String(body.sideImageUrl) : null,
        active: body.active !== false,
        displayOrder: Number.isFinite(body.displayOrder) ? Math.max(0, Math.min(9999, Number(body.displayOrder))) : 100,
        createdAt: now, updatedAt: now,
      }
      await db.collection('product_colors').insertOne(doc)
      const { _id, ...clean } = doc
      return handleCORS(NextResponse.json({ ok: true, color: clean }))
    }

    // Admin — update / archive / delete a color
    const pcMatch = route.match(/^\/admin\/product-colors\/([\w-]+)$/)
    if (pcMatch && (method === 'PATCH' || method === 'DELETE')) {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const id = pcMatch[1]
      const existing = await db.collection('product_colors').findOne({ id })
      if (!existing) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      if (method === 'DELETE') {
        // Archive-first (safety) — set active=false. Permanent delete requires ?force=1.
        const url = new URL(request.url)
        if (url.searchParams.get('force') === '1') {
          await db.collection('product_colors').deleteOne({ id })
          return handleCORS(NextResponse.json({ ok: true, deleted: true }))
        }
        await db.collection('product_colors').updateOne({ id }, { $set: { active: false, updatedAt: new Date().toISOString() } })
        return handleCORS(NextResponse.json({ ok: true, archived: true }))
      }
      // PATCH — partial update
      const body = await request.json().catch(() => ({}))
      const upd = { updatedAt: new Date().toISOString() }
      if (typeof body.name === 'string' && body.name.trim())      upd.name = body.name.trim()
      if (typeof body.hex === 'string' && /^#[0-9a-f]{6}$/i.test(body.hex.trim())) upd.hex = body.hex.trim().toLowerCase()
      if (typeof body.frontImageUrl === 'string') upd.frontImageUrl = body.frontImageUrl
      if ('backImageUrl' in body)                  upd.backImageUrl = body.backImageUrl || null
      if ('sideImageUrl' in body)                  upd.sideImageUrl = body.sideImageUrl || null
      if (typeof body.active === 'boolean')        upd.active = body.active
      if (Number.isFinite(body.displayOrder))      upd.displayOrder = Math.max(0, Math.min(9999, Number(body.displayOrder)))
      await db.collection('product_colors').updateOne({ id }, { $set: upd })
      const fresh = await db.collection('product_colors').findOne({ id })
      const { _id, ...clean } = fresh
      return handleCORS(NextResponse.json({ ok: true, color: clean }))
    }





    // ----- Custom mockup upload (customer sends a pre-made design/mockup) -----
    if (route === '/custom-mockups' && method === 'POST') {
      const u = getCustomer()
      const body = await request.json()
      const placement = ['front','back','front_back'].includes(body.placement) ? body.placement : 'front'
      const designCount = placement === 'front_back' ? 2 : 1
      const doc = {
        id: uuidv4(),
        productId: String(body.productId || ''),
        colorId: String(body.colorId || ''),
        quantity: Math.max(1, Math.min(500, parseInt(body.quantity) || 1)),
        note: String(body.note || ''),
        imageDataUrl: String(body.imageDataUrl || ''),
        placement,
        designCount,
        customerId: u?.cid || null,
        customerEmail: (u?.email || body.email || '').toLowerCase().trim() || null,
        customerName: (u?.name || body.name || '').trim() || null,
        customerPhone: String(body.phone || '').trim() || null,
        status: 'new',
        quotedPrice: 0,
        createdAt: new Date().toISOString(),
      }
      if (!doc.imageDataUrl) return handleCORS(NextResponse.json({ error: 'Please upload a mockup image.' }, { status: 400 }))
      // Enforce 100MB max (matches upload-mockup / admin uploads)
      if (doc.imageDataUrl.length > 100 * 1024 * 1024 * 1.4) return handleCORS(NextResponse.json({ error: 'File too large (max 100MB).' }, { status: 400 }))
      if (!doc.customerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(doc.customerEmail)) return handleCORS(NextResponse.json({ error: 'A valid email is required so we can send the payment link.' }, { status: 400 }))
      if (!doc.customerName) return handleCORS(NextResponse.json({ error: 'Please enter your full name.' }, { status: 400 }))
      if (!doc.customerPhone) return handleCORS(NextResponse.json({ error: 'Please enter your phone number.' }, { status: 400 }))
      await db.collection('custom_mockups').insertOne(doc)
      return handleCORS(NextResponse.json({ ok: true, id: doc.id, status: doc.status }))
    }
    if (route === '/admin/custom-mockups' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const raw = await db.collection('custom_mockups').find({}).sort({ createdAt: -1 }).limit(200).toArray()
      return handleCORS(NextResponse.json({ mockups: raw.map(({ _id, ...m }) => m) }))
    }

    // Admin: update custom mockup (approve, set price, notes)
    const cmMatch = route.match(/^\/admin\/custom-mockups\/([\w-]+)$/)
    if (cmMatch && method === 'PUT') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json()
      const upd = { updatedAt: new Date().toISOString() }
      if (body.status) upd.status = body.status // new | approved | rejected | paid | quote_sent | link_sent | converted
      if (body.quotedPrice !== undefined) upd.quotedPrice = Math.max(0, Number(body.quotedPrice))
      if (body.designCount !== undefined) upd.designCount = Math.max(0, parseInt(body.designCount) || 0)
      if (body.placement && ['front','back','front_back','both','multi'].includes(body.placement)) upd.placement = body.placement
      if (body.adminNotes !== undefined) upd.adminNotes = String(body.adminNotes || '')
      if (body.linkedQuoteId) upd.linkedQuoteId = String(body.linkedQuoteId)
      if (body.linkedQuoteCode) upd.linkedQuoteCode = String(body.linkedQuoteCode)
      if (body.archived !== undefined) upd.archived = !!body.archived
      await db.collection('custom_mockups').updateOne({ id: cmMatch[1] }, { $set: upd })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // Admin: send payment link (Stripe) to the guest / customer email
    const cmPayMatch = route.match(/^\/admin\/custom-mockups\/([\w-]+)\/send-payment-link$/)
    if (cmPayMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      if (!stripe) return handleCORS(NextResponse.json({ error: 'Stripe not configured' }, { status: 500 }))
      const m = await db.collection('custom_mockups').findOne({ id: cmPayMatch[1] })
      if (!m) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      const price = Number(m.quotedPrice || 0)
      if (!price || price <= 0) return handleCORS(NextResponse.json({ error: 'Set a quoted price first' }, { status: 400 }))
      if (!m.customerEmail) return handleCORS(NextResponse.json({ error: 'No customer email on file' }, { status: 400 }))
      const base = process.env.NEXT_PUBLIC_BASE_URL
      // Item 4/5 · Respect global sales-tax toggle. Item 1 · Respect pickup flag on the mockup.
      const applySalesTax = await getApplySalesTax()
      const isPickup = m.delivery?.pickup === true || m.pickup === true
      try {
        const params = {
          mode: 'payment',
          line_items: [{
            price_data: {
              currency: 'usd',
              product_data: { name: `Nomadz Gear Custom Order (Mockup ${m.id.slice(0,8)})`, description: `${m.productId} · ${m.colorId} · qty ${m.quantity}`, tax_code: resolveProductTaxCode({ type: 'custom_mockup' }) },
              unit_amount: Math.round(price * 100),
              tax_behavior: 'exclusive',
            },
            quantity: 1,
          }],
          customer_email: m.customerEmail,
          success_url: `${base}/order/success?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${base}/`,
          metadata: { mockupId: m.id, kind: 'custom_mockup', pickup: isPickup ? '1' : '0' },
          automatic_tax: { enabled: applySalesTax },
          billing_address_collection: 'required',
        }
        if (!isPickup) params.shipping_address_collection = { allowed_countries: ['US'] }
        const session = await stripe.checkout.sessions.create(params)
        // Email the payment link
        const bodyHtml = `
          <p>Hi ${(m.customerName || 'there').split(' ')[0]},</p>
          <p>Great news — your custom Nomadz Gear order has been approved. Here's your secure payment link:</p>
          <p><a href="${session.url}" target="_blank" rel="noopener" style="display:inline-block;padding:14px 26px;border-radius:999px;background:#7A1028;color:#0a0a0a;text-decoration:none;font-weight:700;">Pay $${price.toFixed(2)} securely</a></p>
          <p style="word-break:break-all;font-size:12px;"><a href="${session.url}" target="_blank" style="color:#7A1028;">${session.url}</a></p>
          ${m.adminNotes ? `<p style="border-left:3px solid #A52443;padding:8px 12px;background:#fff7f0;margin-top:14px;"><em>${String(m.adminNotes).replace(/</g,'&lt;')}</em></p>` : ''}
          <p>Reply to this email if you need anything.</p>`
        const html = wrapHtmlEmail({ subject: 'Your Nomadz Gear payment link', bodyHtml })
        const emailRes = await sendEmail({ to: m.customerEmail, subject: 'Your Nomadz Gear payment link', html })
        await db.collection('custom_mockups').updateOne({ id: m.id }, { $set: { status: 'link_sent', stripeSessionId: session.id, paymentLink: session.url, linkSentAt: new Date().toISOString() } })
        return handleCORS(NextResponse.json({ ok: true, url: session.url, email: emailRes }))
      } catch (err) {
        return handleCORS(NextResponse.json({ error: 'Stripe error', detail: err?.message }, { status: 400 }))
      }
    }

    // ----- Custom Mockup: Reject submission -----
    const cmRejectMatch = route.match(/^\/admin\/custom-mockups\/([\w-]+)\/reject$/)
    if (cmRejectMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const { reason } = await request.json().catch(()=>({}))
      await db.collection('custom_mockups').updateOne(
        { id: cmRejectMatch[1] },
        { $set: { status: 'rejected', archived: true, rejectedAt: new Date().toISOString(), rejectReason: reason || null } }
      )
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // ----- Custom Mockup: Convert to Order (creates a proper `orders` row) -----
    const cmConvertMatch = route.match(/^\/admin\/custom-mockups\/([\w-]+)\/convert-to-order$/)
    if (cmConvertMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const m = await db.collection('custom_mockups').findOne({ id: cmConvertMatch[1] })
      if (!m) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      if (m.convertedOrderId) return handleCORS(NextResponse.json({ ok: true, orderId: m.convertedOrderId, orderCode: m.convertedOrderCode, alreadyConverted: true }))
      const orderId = uuidv4()
      const orderCode = `NZ-CM-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
      const now = new Date().toISOString()
      const qty = Math.max(1, parseInt(body.quantity ?? m.quantity) || 1)
      const price = Number(body.unitPrice ?? m.quotedPrice ?? 0)
      const methodType = body.method === 'ship' ? 'ship' : 'pickup'
      const paymentStatus = ['paid', 'partial', 'unpaid'].includes(body.paymentStatus) ? body.paymentStatus : 'unpaid'
      const orderStatus = paymentStatus === 'paid' ? 'paid' : 'processing'
      const subtotal = +(price * qty).toFixed(2)
      const order = {
        id: orderId, code: orderCode,
        source: 'custom_mockup', customMockupId: m.id,
        items: [{ name: `Custom ${m.productId || 'product'}${m.colorId ? ' · '+m.colorId : ''}`, qty, price, printNotes: m.note || m.notes || null }],
        contact: { name: m.customerName || null, email: m.customerEmail || null, phone: m.customerPhone || null },
        customerName: m.customerName || null, customerEmail: m.customerEmail || null, customerPhone: m.customerPhone || null,
        totals: { subtotal, discount: 0, tax: 0, shipping: 0, fees: 0, total: subtotal },
        method: methodType, paymentMethod: 'other', paymentStatus,
        status: orderStatus,
        notes: m.adminNotes || m.note || null,
        attachments: (m.attachments || m.uploadedFiles || []).map(a => ({ url: a.url || a, filename: a.filename || 'file' })).concat(
          m.imageDataUrl && m.imageDataUrl.startsWith('http') ? [{ url: m.imageDataUrl, filename: 'mockup.png' }] : []
        ),
        activity: [{ at: now, kind: 'created', by: 'admin', text: `Converted from custom mockup ${m.id.slice(0,8)}` }],
        createdAt: now,
      }
      await db.collection('orders').insertOne(order)
      await db.collection('custom_mockups').updateOne(
        { id: m.id },
        { $set: { status: 'converted', convertedOrderId: orderId, convertedOrderCode: orderCode, convertedAt: now } }
      )
      // Phase 9: Review request is NEVER auto-fired here — only when the order
      // status becomes `delivered` (shipping) or `picked_up` (local pickup).
      // The admin can still resend manually via /admin/orders/:id/send-review-request.
      return handleCORS(NextResponse.json({ ok: true, orderId, orderCode }))
    }

    // ----- Reset Table endpoint (shared by Orders, Custom Mockups, Quotes) -----
    // Body: { collection: 'orders'|'custom_mockups'|'quotes', mode: 'all'|'before', before: ISO }
    if (route === '/admin/reset-table' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const { collection, mode = 'all', before } = await request.json()
      const ALLOWED = new Set(['orders', 'custom_mockups', 'quotes'])
      if (!ALLOWED.has(collection)) return handleCORS(NextResponse.json({ error: 'Unsupported collection' }, { status: 400 }))
      const filter = mode === 'before' && before ? { createdAt: { $lt: new Date(before).toISOString() } } : {}
      if (mode === 'before' && !before) return handleCORS(NextResponse.json({ error: 'before timestamp required' }, { status: 400 }))
      const res = await db.collection(collection).deleteMany(filter)
      return handleCORS(NextResponse.json({ ok: true, deleted: res.deletedCount, collection, mode }))
    }

    // ----- Nomadz AI Designer (Gemini text · free tier) -----
    // Rate-limited chat that helps customers refine design ideas, suggest slogans/palettes,
    // and analyze uploaded reference images (multimodal vision). Image GENERATION is NOT free
    // on Gemini, so this endpoint intentionally offers TEXT + VISION only.
    if (route === '/ai-designer/chat' && method === 'POST') {
      const body = await request.json()
      const sessionId = String(body.sessionId || '').trim()
      const userMessage = String(body.message || '').trim().slice(0, 2000)
      const history = Array.isArray(body.history) ? body.history.slice(-10) : []
      const imageBase64 = body.imageBase64 ? String(body.imageBase64).slice(0, 6_000_000) : null
      const imageMime = body.imageMime || 'image/png'
      if (!sessionId) return handleCORS(NextResponse.json({ error: 'Missing session id' }, { status: 400 }))
      if (!userMessage && !imageBase64) return handleCORS(NextResponse.json({ error: 'Message or image required' }, { status: 400 }))
      // Per-session daily limit (free-tier friendly)
      const dayKey = new Date().toISOString().slice(0, 10)
      const usage = await db.collection('ai_usage').findOne({ sessionId, day: dayKey }) || { count: 0 }
      const settings = await db.collection('settings').findOne({ id: 'main' }) || {}
      const dailyLimit = Number(settings.aiDesignerDailyLimit || 20)
      if (usage.count >= dailyLimit) {
        return handleCORS(NextResponse.json({
          error: `Nomadz AI Designer has reached today's free creation limit (${dailyLimit}). Please try again tomorrow or continue in the Studio.`,
          limitReached: true,
        }, { status: 429 }))
      }
      try {
        const system = `You are Nomadz Gear's AI Designer — a friendly, expert designer for a custom apparel brand based in St. Louis, MO. You help customers plan T-shirt, tote bag, wallet, and DTF-transfer designs.
Rules:
1. Give VISUAL DESIGN advice: layout, typography, colors, composition, print-ready checklist.
2. Suggest slogans, taglines, and prompt refinements.
3. If the user uploads an image, describe it and give specific feedback on how it will print (contrast, resolution, transparent background, edges).
4. When helpful, propose a next step (e.g. "Open the Studio and I'll tell you where to place this design").
5. NEVER claim you can generate a printable PNG for them right now — you cannot generate images. Suggest they upload their own artwork or use the Studio.
6. Keep answers concise, friendly, and actionable. Max ~200 words unless the user asks for detail.`
        const result = await geminiChat({ system, history, message: userMessage, imageBase64, imageMime })
        await db.collection('ai_usage').updateOne(
          { sessionId, day: dayKey },
          { $inc: { count: 1 }, $set: { lastAt: new Date().toISOString() } },
          { upsert: true }
        )
        return handleCORS(NextResponse.json({
          reply: result.text || 'I got that — could you tell me a bit more about what you\'re looking for?',
          usage: { used: (usage.count || 0) + 1, limit: dailyLimit },
        }))
      } catch (e) {
        return handleCORS(NextResponse.json({
          error: 'The AI Designer is temporarily unavailable — please try again shortly or continue in the Studio.',
          detail: e.message,
        }, { status: 502 }))
      }
    }
    // (Item 13) Returns a de-duplicated, labeled list of contactable customers.
    if (route === '/admin/recipients/search' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const url = new URL(request.url)
      const q = String(url.searchParams.get('q') || '').toLowerCase().trim()
      const emailMap = new Map() // email → { email, name, phone, sources: Set, orderCodes: Set }
      const push = (email, name, phone, source, orderCode) => {
        if (!email) return
        const key = String(email).toLowerCase()
        if (!emailMap.has(key)) emailMap.set(key, { email: key, name: name || '', phone: phone || '', sources: new Set(), orderCodes: new Set() })
        const r = emailMap.get(key)
        if (name && !r.name) r.name = name
        if (phone && !r.phone) r.phone = phone
        if (source) r.sources.add(source)
        if (orderCode) r.orderCodes.add(orderCode)
      }
      // Registered customers
      const custs = await db.collection('customers').find({}).limit(2000).toArray()
      for (const c of custs) push(c.email, c.name, c.phone, 'registered')
      // Guest checkouts (from orders)
      const orders = await db.collection('orders').find({}).sort({ createdAt: -1 }).limit(1000).toArray()
      for (const o of orders) push(o.contact?.email, o.contact?.name, o.contact?.phone, o.customerId ? 'registered' : 'guest_order', o.code)
      // Quote requests (custom_mockups)
      const mocks = await db.collection('custom_mockups').find({}).limit(500).toArray()
      for (const m of mocks) push(m.customerEmail, m.customerName, m.customerPhone, 'quote')
      // Contact form submissions
      const contacts = await db.collection('contact_submissions').find({}).limit(500).toArray()
      for (const c of contacts) push(c.email, c.name, c.phone, 'contact_form')
      // Filter + serialize
      const all = Array.from(emailMap.values()).map(r => ({
        email: r.email, name: r.name, phone: r.phone,
        sources: Array.from(r.sources), orderCodes: Array.from(r.orderCodes),
      }))
      const filtered = q ? all.filter(r =>
        r.email.includes(q) ||
        (r.name || '').toLowerCase().includes(q) ||
        (r.phone || '').toLowerCase().includes(q) ||
        r.orderCodes.some(oc => (oc || '').toLowerCase().includes(q))
      ) : all
      return handleCORS(NextResponse.json({ recipients: filtered.slice(0, 200), total: filtered.length }))
    }

    // ----- Admin: Manual Order (create an order that came from outside the site — Instagram, phone, in-person) -----
    if (route === '/admin/orders/manual' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json()
      const {
        customerName, customerEmail, customerPhone,
        items = [],
        totals = {},
        method: fulfillment = 'pickup',
        paymentMethod = 'other',
        paymentStatus = 'unpaid',
        status = 'processing',
        source = 'manual',
        orderDate,
        notes, adminNote,
        shippingAddress,
      } = body

      if (!customerName || !Array.isArray(items) || items.length === 0) {
        return handleCORS(NextResponse.json({ error: 'customerName and items[] are required' }, { status: 400 }))
      }

      const now = orderDate ? new Date(orderDate).toISOString() : new Date().toISOString()
      const orderId = uuidv4()
      const orderCode = `NZ-M-${Math.random().toString(36).slice(2, 8).toUpperCase()}`

      // Normalize totals — auto-calc subtotal from items if not provided
      const subtotal = totals.subtotal != null ? +Number(totals.subtotal).toFixed(2)
        : +items.reduce((s, it) => s + (Number(it.qty)||0) * (Number(it.price)||0), 0).toFixed(2)
      const discount = +Number(totals.discount || 0).toFixed(2)
      const tax      = +Number(totals.tax || 0).toFixed(2)
      const shipping = +Number(totals.shipping || 0).toFixed(2)
      const fees     = +Number(totals.fees || 0).toFixed(2)
      const total    = totals.total != null ? +Number(totals.total).toFixed(2)
        : +Math.max(0, subtotal - discount + tax + shipping + fees).toFixed(2)

      const order = {
        id: orderId, code: orderCode,
        source, // 'manual' | 'instagram' | 'facebook' | 'phone' | 'in_person'
        method: fulfillment, // 'pickup' | 'shipping' | 'delivery'
        items: items.map(it => ({
          name: it.name || 'Item',
          qty: Number(it.qty) || 1,
          price: Number(it.price) || 0,
          color: it.color || null,
          size: it.size || null,
          productType: it.productType || null,
          printNotes: it.printNotes || null,
        })),
        contact: {
          name: customerName,
          email: customerEmail ? String(customerEmail).toLowerCase() : null,
          phone: customerPhone || null,
        },
        customerName, customerEmail: customerEmail || null, customerPhone: customerPhone || null,
        totals: { subtotal, discount, tax, shipping, fees, total },
        paymentMethod, // 'cash' | 'venmo' | 'cashapp' | 'zelle' | 'card_offline' | 'other'
        paymentStatus, // 'unpaid' | 'partial' | 'paid' | 'refunded'
        status, // 'processing' | 'in_production' | 'ready_for_pickup' | 'shipped' | 'completed' | 'cancelled'
        notes: notes || null,
        adminNote: adminNote || null,
        shippingAddress: shippingAddress || null,
        activity: [{ at: now, kind: 'created', by: 'admin', text: `Manual order ${orderCode} created via ${source}` }],
        createdAt: now,
      }

      await db.collection('orders').insertOne(order)

      // Admin notification email — new manual order
      try {
        const html = wrapHtmlEmail({
          subject: `[Nomadz] Manual order · ${orderCode} · $${total.toFixed(2)}`,
          bodyHtml: `<p style="font-size:16px;">📋 Manual order created via <b>${source}</b>.</p>
            <table style="width:100%;font-size:14px;margin-top:10px;">
              <tr><td><b>Order:</b></td><td>${orderCode}</td></tr>
              <tr><td><b>Customer:</b></td><td>${customerName}${customerEmail ? ' · '+customerEmail : ''}${customerPhone ? ' · '+customerPhone : ''}</td></tr>
              <tr><td><b>Total:</b></td><td>$${total.toFixed(2)}</td></tr>
              <tr><td><b>Payment:</b></td><td>${paymentMethod} · ${paymentStatus}</td></tr>
              <tr><td><b>Fulfillment:</b></td><td>${fulfillment}</td></tr>
            </table>
            <div style="margin-top:14px;"><a href="${process.env.NEXT_PUBLIC_BASE_URL}/admin/orders?open=${orderId}" style="display:inline-block;padding:10px 20px;background:linear-gradient(135deg,#7A1028,#A52443);color:#fff;text-decoration:none;font-weight:700;border-radius:999px;font-size:13px;">Open order →</a></div>`,
          previewText: `${orderCode} · $${total.toFixed(2)}`,
        })
        await sendEmail({ to: 'ashley@nomadzgear.com', subject: `[Nomadz] Manual order · ${orderCode} · $${total.toFixed(2)}`, html })
      } catch {}

      return handleCORS(NextResponse.json({ ok: true, orderId, orderCode, order: { ...order } }))
    }

    // ----- Admin: send a customer quote (item 14) -----
    if (route === '/admin/quotes' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json()
      const { customerName, customerEmail, customerPhone, items = [], totals = {}, expiresAt, note, adminNote, attachments = [], sendNow = true, threadEmail = null, delivery = null } = body
      if (!customerEmail || !customerName || !Array.isArray(items) || items.length === 0) {
        return handleCORS(NextResponse.json({ error: 'customerName, customerEmail, and items[] are required' }, { status: 400 }))
      }
      const quoteId = uuidv4()
      const quoteCode = `NZ-Q-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
      const now = new Date().toISOString()
      // Normalize totals to ensure all extended fields exist (backwards-compatible)
      const t = {
        subtotal:  +Number(totals.subtotal || 0).toFixed(2),
        discount:  +Number(totals.discount || 0).toFixed(2),
        tax:       +Number(totals.tax || 0).toFixed(2),
        shipping:  +Number(totals.shipping || 0).toFixed(2),
        fees:      +Number(totals.fees || 0).toFixed(2),
        deposit:   +Number(totals.deposit || 0).toFixed(2),
        autoTotal: +Number(totals.autoTotal || totals.total || 0).toFixed(2),
        override:  totals.override != null ? +Number(totals.override).toFixed(2) : null,
        total:     +Number(totals.total || 0).toFixed(2),
        remaining: +Number(totals.remaining != null ? totals.remaining : Math.max(0, (totals.total||0) - (totals.deposit||0))).toFixed(2),
      }
      const doc = {
        id: quoteId, code: quoteCode,
        customerName, customerEmail: customerEmail.toLowerCase(), customerPhone: customerPhone || null,
        items, totals: t, expiresAt: expiresAt || null,
        delivery: delivery && typeof delivery === 'object' ? { pickup: !!delivery.pickup } : null,
        note: note || null, adminNote: adminNote || null,
        attachments: (attachments || []).filter(a => a?.url).map(a => ({ url: a.url, filename: a.filename || 'attachment', mime: a.mime || 'application/octet-stream', bytes: a.bytes || 0 })),
        threadEmail: threadEmail ? String(threadEmail).toLowerCase() : (customerEmail ? customerEmail.toLowerCase() : null),
        status: sendNow ? 'sent' : 'draft',
        paymentStatus: t.deposit > 0 ? (t.deposit >= t.total ? 'paid' : 'partial') : 'unpaid',
        activity: [{ at: now, kind: 'created', by: 'admin', text: `Quote ${quoteCode} created${sendNow ? ' and email queued to customer' : ' (draft)'}` }],
        createdAt: now,
      }
      await db.collection('quotes').insertOne(doc)

      // Build a professional branded quote email — extended totals
      let emailStatus = { sent: false, error: null }
      if (sendNow) {
        const firstName = customerName.split(' ')[0]
        const rows = items.map(it => `<tr><td style="padding:8px 0;border-bottom:1px solid #eee;">${String(it.name || 'Item').replace(/[<>]/g,'')}</td><td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;">${String(it.qty || 1)}</td><td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;">$${(Number(it.price)||0).toFixed(2)}</td></tr>`).join('')
        const attachHtml = doc.attachments.length ? `<div style="margin-top:18px;padding:12px 14px;border-radius:10px;background:#f9f6f2;"><div style="font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#7A1028;font-weight:700;margin-bottom:6px;">Attached files</div>${doc.attachments.map(a => `<div style="font-size:12px;margin-top:4px;"><a href="${a.url}" style="color:#7A1028;">${String(a.filename).replace(/[<>]/g,'')}</a></div>`).join('')}</div>` : ''
        const bodyHtml = `
          <p style="margin:0 0 12px 0;font-size:16px;">Hi ${String(firstName).replace(/[<>]/g,'')},</p>
          <p style="margin:0 0 12px 0;">Here&apos;s your custom quote from Nomadz Gear:</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:12px 0 8px 0;padding:12px 16px;background:linear-gradient(135deg,#0a0a0a,#171717);border-radius:12px;color:#fff;">
            <tr><td>
              <div style="font-size:10px;letter-spacing:0.24em;text-transform:uppercase;color:#A52443;font-weight:700;">Quote</div>
              <div style="font-size:22px;font-weight:800;letter-spacing:0.06em;">${quoteCode}</div>
              ${expiresAt ? `<div style="font-size:12px;color:#B7B7B7;margin-top:4px;">Valid until ${new Date(expiresAt).toLocaleDateString('en-US', { year:'numeric', month:'short', day:'numeric' })}</div>` : ''}
            </td></tr>
          </table>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:12px;font-size:13px;">
            <thead><tr><th align="left" style="padding:6px 0;border-bottom:2px solid #0a0a0a;">Item</th><th align="right" style="padding:6px 0;border-bottom:2px solid #0a0a0a;">Qty</th><th align="right" style="padding:6px 0;border-bottom:2px solid #0a0a0a;">Price</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:12px;">
            <tr><td>Subtotal</td><td align="right">$${t.subtotal.toFixed(2)}</td></tr>
            ${t.discount>0 ? `<tr><td>Discount</td><td align="right">−$${t.discount.toFixed(2)}</td></tr>` : ''}
            ${t.tax>0      ? `<tr><td>Tax</td><td align="right">$${t.tax.toFixed(2)}</td></tr>` : ''}
            ${t.shipping>0 ? `<tr><td>Shipping</td><td align="right">$${t.shipping.toFixed(2)}</td></tr>` : ''}
            ${t.fees>0     ? `<tr><td>Additional fees</td><td align="right">$${t.fees.toFixed(2)}</td></tr>` : ''}
            ${t.deposit>0  ? `<tr><td style="color:#0a7043;">Amount already paid</td><td align="right" style="color:#0a7043;">−$${t.deposit.toFixed(2)}</td></tr>` : ''}
            <tr><td style="padding-top:8px;font-weight:700;border-top:2px solid #0a0a0a;">${t.deposit>0 ? 'Balance due' : 'Total'}</td><td style="padding-top:8px;text-align:right;font-weight:700;font-size:16px;border-top:2px solid #0a0a0a;">$${(t.deposit>0 ? t.remaining : t.total).toFixed(2)}</td></tr>
          </table>
          ${note ? `<div style="margin-top:16px;padding:12px 14px;border-left:3px solid #A52443;background:#fff7f0;border-radius:0 8px 8px 0;font-size:14px;color:#4a4a4a;">${String(note).replace(/[<>]/g,'')}</div>` : ''}
          ${attachHtml}
          <div style="text-align:center;margin:22px 0 8px 0;">
            <a href="${process.env.NEXT_PUBLIC_BASE_URL}/q/${quoteCode}" style="display:inline-block;padding:13px 32px;background:linear-gradient(135deg,#7A1028,#A52443);color:#fff;text-decoration:none;font-weight:700;border-radius:999px;font-size:14px;box-shadow:0 8px 22px rgba(122,16,40,0.35);">View, Accept &amp; Pay Online →</a>
          </div>
          <p style="margin:14px 0 0 0;color:#666;font-size:13px;text-align:center;">Or simply reply to this email — we&apos;re happy to help.</p>
        `
        const html = wrapHtmlEmail({ subject: `Your quote from Nomadz Gear · ${quoteCode}`, bodyHtml, previewText: `Quote ${quoteCode} — $${t.total.toFixed(2)}` })
        const r = await sendEmail({ to: customerEmail, subject: `Your quote from Nomadz Gear · ${quoteCode}`, html })
        emailStatus = { sent: !!r.ok, error: r.ok ? null : r.error }
        await db.collection('quotes').updateOne({ id: quoteId }, {
          $set: { lastEmailedAt: now, lastEmailStatus: emailStatus },
          $push: { activity: { at: now, kind: 'email_sent', by: 'system', text: emailStatus.sent ? 'Customer email delivered' : `Email failed: ${emailStatus.error}` } }
        })
      }

      // Admin notification email to ashley@nomadzgear.com — new quote alert
      try {
        const adminBody = `
          <p style="font-size:16px;margin:0 0 10px 0;">🧾 A new quote was created${sendNow ? ' and emailed to the customer' : ' as a draft'}.</p>
          <table style="width:100%;font-size:14px;margin-top:10px;">
            <tr><td><b>Quote:</b></td><td>${quoteCode}</td></tr>
            <tr><td><b>Customer:</b></td><td>${String(customerName).replace(/[<>]/g,'')} · ${String(customerEmail).replace(/[<>]/g,'')}${customerPhone ? ' · '+String(customerPhone).replace(/[<>]/g,'') : ''}</td></tr>
            <tr><td><b>Items:</b></td><td>${items.length}</td></tr>
            <tr><td><b>Total:</b></td><td>$${t.total.toFixed(2)}</td></tr>
            <tr><td><b>Status:</b></td><td>${doc.status}</td></tr>
          </table>
          <div style="margin-top:14px;"><a href="${process.env.NEXT_PUBLIC_BASE_URL}/admin/quotes" style="display:inline-block;padding:10px 20px;background:linear-gradient(135deg,#7A1028,#A52443);color:#fff;text-decoration:none;font-weight:700;border-radius:999px;font-size:13px;">Open quote in admin →</a></div>
        `
        const html = wrapHtmlEmail({ subject: `[Nomadz] New quote · ${quoteCode}`, bodyHtml: adminBody, previewText: `${customerName} · $${t.total.toFixed(2)}` })
        await sendEmail({ to: 'ashley@nomadzgear.com', subject: `[Nomadz] New quote · ${quoteCode} · $${t.total.toFixed(2)}`, html })
      } catch {}

      return handleCORS(NextResponse.json({ ok: true, quoteId, quoteCode, emailStatus }))
    }

    // PATCH · edit an existing quote (customer info, items, totals, notes, attachments, expiry)
    const quotePatchMatch = route.match(/^\/admin\/quotes\/([\w-]+)$/)
    if (quotePatchMatch && (method === 'PATCH' || method === 'PUT')) {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const qid = quotePatchMatch[1]
      const q = await db.collection('quotes').findOne({ id: qid })
      if (!q) return handleCORS(NextResponse.json({ error: 'Quote not found' }, { status: 404 }))
      const body = await request.json()
      const allowed = ['customerName','customerEmail','customerPhone','items','totals','note','adminNote','expiresAt','attachments','status','paymentStatus','delivery']
      const $set = { updatedAt: new Date().toISOString() }
      for (const k of allowed) if (k in body) $set[k] = body[k]
      if ($set.customerEmail) $set.customerEmail = String($set.customerEmail).toLowerCase()
      // Normalize totals if provided
      if ($set.totals) {
        const t = $set.totals
        $set.totals = {
          subtotal:  +Number(t.subtotal || 0).toFixed(2),
          discount:  +Number(t.discount || 0).toFixed(2),
          tax:       +Number(t.tax || 0).toFixed(2),
          shipping:  +Number(t.shipping || 0).toFixed(2),
          fees:      +Number(t.fees || 0).toFixed(2),
          deposit:   +Number(t.deposit || 0).toFixed(2),
          autoTotal: +Number(t.autoTotal || t.total || 0).toFixed(2),
          override:  t.override != null ? +Number(t.override).toFixed(2) : null,
          total:     +Number(t.total || 0).toFixed(2),
          remaining: +Number(t.remaining != null ? t.remaining : Math.max(0, (t.total||0) - (t.deposit||0))).toFixed(2),
        }
      }
      await db.collection('quotes').updateOne({ id: qid }, {
        $set,
        $push: { activity: { at: new Date().toISOString(), kind: 'updated', by: 'admin', text: `Updated: ${Object.keys(body).join(', ')}` } }
      })
      const fresh = await db.collection('quotes').findOne({ id: qid })
      return handleCORS(NextResponse.json({ ok: true, quote: { ...fresh, _id: undefined } }))
    }

    // Duplicate a quote (creates a fresh draft with same content + new code)
    const quoteDupMatch = route.match(/^\/admin\/quotes\/([\w-]+)\/duplicate$/)
    if (quoteDupMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const src = await db.collection('quotes').findOne({ id: quoteDupMatch[1] })
      if (!src) return handleCORS(NextResponse.json({ error: 'Quote not found' }, { status: 404 }))
      const now = new Date().toISOString()
      const dup = {
        ...src, _id: undefined,
        id: uuidv4(),
        code: `NZ-Q-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        status: 'draft',
        paymentStatus: 'unpaid',
        stripeSessionId: null, paymentLink: null, paymentLinkSentAt: null, paidAt: null, stripePaymentIntent: null,
        activity: [{ at: now, kind: 'duplicated', by: 'admin', text: `Duplicated from ${src.code}` }],
        createdAt: now,
        lastEmailedAt: null, lastEmailStatus: null,
      }
      delete dup._id
      await db.collection('quotes').insertOne(dup)
      return handleCORS(NextResponse.json({ ok: true, quoteId: dup.id, quoteCode: dup.code }))
    }

    // Resend an existing quote email — never creates a duplicate quote,
    // only re-queues the customer email using the existing send pipeline.
    // Returns the same quote id/code so the Inbox history refresh keeps
    // the same row (marker only + activity log).
    const quoteResendMatch = route.match(/^\/admin\/quotes\/([\w-]+)\/resend$/)
    if (quoteResendMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const q = await db.collection('quotes').findOne({ id: quoteResendMatch[1] })
      if (!q) return handleCORS(NextResponse.json({ error: 'Quote not found' }, { status: 404 }))
      const now = new Date().toISOString()
      // Build a minimal branded resend email that points to the same public quote link.
      const publicUrl = (process.env.NEXT_PUBLIC_BASE_URL || '').replace(/\/$/, '') + '/quotes/' + q.id
      let sendOk = false, sendErr = null
      try {
        // Reuse existing sendEmail helper if it exists (checked at runtime).
        if (typeof sendCustomerQuote === 'function') {
          await sendCustomerQuote(q)
          sendOk = true
        } else if (typeof sendEmail === 'function') {
          await sendEmail({
            to: q.customerEmail,
            subject: `Reminder · Your Nomadz Gear quote ${q.code}`,
            html: `<p>Hi ${q.customerName || 'there'},</p><p>Just a friendly reminder — your quote <b>${q.code}</b> (total $${(q.totals?.total || 0).toFixed(2)}) is ready to review and accept:</p><p><a href="${publicUrl}">${publicUrl}</a></p><p>— Nomadz Gear</p>`,
            text: `Reminder — quote ${q.code} ($${(q.totals?.total || 0).toFixed(2)}): ${publicUrl}`,
          })
          sendOk = true
        }
      } catch (e) { sendErr = e?.message || String(e) }
      await db.collection('quotes').updateOne({ id: q.id }, {
        $set: { lastEmailedAt: now, lastEmailStatus: sendOk ? 'sent' : (sendErr ? 'failed' : 'skipped'), status: q.status === 'draft' ? 'sent' : q.status, updatedAt: now },
        $push: { activity: { at: now, kind: 'resent', by: 'admin', text: sendOk ? `Quote re-sent to ${q.customerEmail}` : `Resend attempt: ${sendErr || 'no mailer'}` } },
      })
      return handleCORS(NextResponse.json({ ok: true, sent: sendOk, error: sendErr, quoteId: q.id, quoteCode: q.code }))
    }

    // Convert a quote into a confirmed order (creates an entry in `orders` while keeping the quote)
    const quoteConvertMatch = route.match(/^\/admin\/quotes\/([\w-]+)\/convert-to-order$/)
    if (quoteConvertMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const q = await db.collection('quotes').findOne({ id: quoteConvertMatch[1] })
      if (!q) return handleCORS(NextResponse.json({ error: 'Quote not found' }, { status: 404 }))
      if (q.convertedOrderId) return handleCORS(NextResponse.json({ ok: true, orderId: q.convertedOrderId, alreadyConverted: true }))
      const orderId = uuidv4()
      const orderCode = `NZ-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
      const now = new Date().toISOString()
      const order = {
        id: orderId, code: orderCode,
        source: 'quote', quoteId: q.id, quoteCode: q.code,
        items: q.items || [],
        contact: { name: q.customerName, email: q.customerEmail, phone: q.customerPhone || null },
        customerEmail: q.customerEmail, customerName: q.customerName,
        totals: q.totals || {},
        method: 'quote',
        status: q.paymentStatus === 'paid' ? 'paid' : 'pending_payment',
        paymentStatus: q.paymentStatus || 'unpaid',
        notes: q.note || null,
        adminNote: q.adminNote || null,
        attachments: q.attachments || [],
        createdAt: now,
      }
      await db.collection('orders').insertOne(order)
      await db.collection('quotes').updateOne({ id: q.id }, {
        $set: { convertedOrderId: orderId, convertedOrderCode: orderCode, status: 'accepted' },
        $push: { activity: { at: now, kind: 'converted', by: 'admin', text: `Converted to order ${orderCode}` } }
      })
      return handleCORS(NextResponse.json({ ok: true, orderId, orderCode }))
    }

    // Change quote status (with optional customer email notification)
    const quoteStatusMatch = route.match(/^\/admin\/quotes\/([\w-]+)\/status$/)
    if (quoteStatusMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const qid = quoteStatusMatch[1]
      const q = await db.collection('quotes').findOne({ id: qid })
      if (!q) return handleCORS(NextResponse.json({ error: 'Quote not found' }, { status: 404 }))
      const { status, paymentStatus, notifyCustomer = false, message } = await request.json()
      const now = new Date().toISOString()
      const $set = { updatedAt: now }
      if (status)         $set.status = status
      if (paymentStatus)  $set.paymentStatus = paymentStatus
      await db.collection('quotes').updateOne({ id: qid }, {
        $set,
        $push: { activity: { at: now, kind: 'status_change', by: 'admin', text: `${status ? 'Status → '+status : ''}${status && paymentStatus ? ' · ' : ''}${paymentStatus ? 'Payment → '+paymentStatus : ''}${message ? ' · '+message : ''}` } }
      })
      // Optional customer email
      if (notifyCustomer) {
        try {
          const bodyHtml = `
            <p style="font-size:16px;margin:0 0 12px 0;">Hi ${String(q.customerName||'').split(' ')[0] || 'there'},</p>
            <p style="margin:0 0 12px 0;">Your quote <b>${q.code}</b> has an update.</p>
            <table style="width:100%;font-size:14px;margin:12px 0;">
              ${status         ? `<tr><td><b>Status:</b></td><td>${String(status).replace(/_/g,' ')}</td></tr>` : ''}
              ${paymentStatus  ? `<tr><td><b>Payment:</b></td><td>${paymentStatus}</td></tr>` : ''}
              <tr><td><b>Total:</b></td><td>$${Number(q.totals?.total || 0).toFixed(2)}</td></tr>
            </table>
            ${message ? `<div style="padding:12px 14px;border-left:3px solid #A52443;background:#fff7f0;border-radius:0 8px 8px 0;font-size:14px;color:#4a4a4a;">${String(message).replace(/[<>]/g,'')}</div>` : ''}
            <p style="margin:20px 0 0 0;color:#666;font-size:13px;">Reply to this email if you have any questions.</p>
          `
          const html = wrapHtmlEmail({ subject: `Update on your quote · ${q.code}`, bodyHtml, previewText: `Quote ${q.code} updated` })
          await sendEmail({ to: q.customerEmail, subject: `Update on your quote · ${q.code}`, html })
          await db.collection('quotes').updateOne({ id: qid }, { $push: { activity: { at: new Date().toISOString(), kind: 'email_sent', by: 'system', text: 'Customer notified of status change' } } })
        } catch {}
      }
      // Admin notification for accept/decline/paid
      if (status === 'accepted' || status === 'declined' || paymentStatus === 'paid') {
        try {
          const label = paymentStatus === 'paid' ? 'PAID' : status.toUpperCase()
          const emoji = label === 'PAID' ? '💵' : label === 'ACCEPTED' ? '✅' : '❌'
          const html = wrapHtmlEmail({
            subject: `[Nomadz] Quote ${label} · ${q.code}`,
            bodyHtml: `<p style="font-size:16px;">${emoji} Quote <b>${q.code}</b> is now <b>${label}</b>.</p>
              <table style="width:100%;font-size:14px;margin-top:10px;">
                <tr><td><b>Customer:</b></td><td>${q.customerName} · ${q.customerEmail}</td></tr>
                <tr><td><b>Total:</b></td><td>$${Number(q.totals?.total || 0).toFixed(2)}</td></tr>
              </table>
              <div style="margin-top:14px;"><a href="${process.env.NEXT_PUBLIC_BASE_URL}/admin/quotes" style="display:inline-block;padding:10px 20px;background:linear-gradient(135deg,#7A1028,#A52443);color:#fff;text-decoration:none;font-weight:700;border-radius:999px;font-size:13px;">Open quote →</a></div>`,
            previewText: `${q.code} ${label}`,
          })
          await sendEmail({ to: 'ashley@nomadzgear.com', subject: `[Nomadz] Quote ${label} · ${q.code}`, html })
        } catch {}
      }
      const fresh = await db.collection('quotes').findOne({ id: qid })
      return handleCORS(NextResponse.json({ ok: true, quote: { ...fresh, _id: undefined } }))
    }

    // Delete a quote (admin only)
    if (quotePatchMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      await db.collection('quotes').deleteOne({ id: quotePatchMatch[1] })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    if (route === '/admin/quotes' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const raw = await db.collection('quotes').find({}).sort({ createdAt: -1 }).limit(200).toArray()
      return handleCORS(NextResponse.json({ quotes: raw.map(q => ({ ...q, _id: undefined })) }))
    }

    // Admin sends a Stripe "Pay Now" link for a quote (also emails Venmo/Cash App/Zelle info).
    const quotePayLinkMatch = route.match(/^\/admin\/quotes\/([\w-]+)\/send-payment-link$/)
    if (quotePayLinkMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      if (!stripe) return handleCORS(NextResponse.json({ error: 'Stripe not configured' }, { status: 500 }))
      const quoteId = quotePayLinkMatch[1]
      const q = await db.collection('quotes').findOne({ id: quoteId })
      if (!q) return handleCORS(NextResponse.json({ error: 'Quote not found' }, { status: 404 }))
      const totalUsd = Number(q.totals?.total || 0)
      if (!(totalUsd > 0)) return handleCORS(NextResponse.json({ error: 'Quote total must be > $0 to send a payment link' }, { status: 400 }))
      const base = process.env.NEXT_PUBLIC_BASE_URL
      // Item 4 · Enable Stripe Tax on quote checkouts unless the admin has globally
      // disabled sales tax (Item 5). Item 1 · If the quote is marked as pickup, we
      // don't collect a shipping address; otherwise we ask Stripe to collect one so
      // Stripe Tax has a jurisdiction to compute against.
      const applySalesTax = await getApplySalesTax()
      const isPickup = q.delivery?.pickup === true || q.pickup === true
      let session
      try {
        const params = {
          mode: 'payment',
          line_items: [{
            price_data: {
              currency: 'usd',
              product_data: { name: `Nomadz Gear · Quote ${q.code}`, description: (q.items || []).slice(0,3).map(i => i.name).join(' · ').slice(0, 200) || 'Custom quote', tax_code: resolveProductTaxCode({ type: q.taxType || 'quote' }) },
              unit_amount: Math.round(totalUsd * 100),
              tax_behavior: 'exclusive',
            },
            quantity: 1,
          }],
          customer_email: q.customerEmail,
          success_url: `${base}/quote/paid?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${base}/`,
          metadata: { quoteId: q.id, quoteCode: q.code, kind: 'quote', pickup: isPickup ? '1' : '0' },
          automatic_tax: { enabled: applySalesTax },
        }
        // Stripe Tax needs a jurisdiction — always require an address so we can compute correctly.
        // For pickup we ask for billing address only; for shipped we let Stripe collect the shipping address too.
        params.billing_address_collection = 'required'
        if (!isPickup) {
          params.shipping_address_collection = { allowed_countries: ['US'] }
        }
        try {
          session = await stripe.checkout.sessions.create(params)
        } catch (firstErr) {
          // Same graceful fallback as customer-facing quote pay — if Stripe
          // Tax is not fully configured yet, retry without automatic_tax so
          // Ashley can still send a payment link from the Inbox / Quotes UI.
          const msg = String(firstErr?.message || '')
          const shouldRetryWithoutTax = applySalesTax && /automatic_tax|Tax|tax_id|registration|origin address|shipping address/i.test(msg)
          if (!shouldRetryWithoutTax) throw firstErr
          console.warn('[admin quote pay-link] automatic_tax failed, retrying without tax:', msg)
          params.automatic_tax = { enabled: false }
          params.line_items = params.line_items.map(li => ({
            ...li,
            price_data: { ...li.price_data, tax_behavior: undefined, product_data: { ...li.price_data.product_data, tax_code: undefined } },
          }))
          session = await stripe.checkout.sessions.create(params)
        }
      } catch (err) {
        console.error('[admin quote pay-link] Stripe rejected:', err?.type, err?.code, err?.message)
        const friendly = /tax/i.test(err?.message || '')
          ? 'Sales tax setup on the Stripe account is incomplete. Enable Stripe Tax + a Missouri registration in the Stripe dashboard, or turn Apply Sales Tax off in admin settings, then try again.'
          : (err?.message || 'Stripe error')
        return handleCORS(NextResponse.json({ error: friendly, detail: err?.message, code: err?.code || 'stripe_error' }, { status: 400 }))
      }
      const paymentLink = session.url
      await db.collection('quotes').updateOne({ id: q.id }, { $set: { stripeSessionId: session.id, paymentLink, paymentLinkSentAt: new Date().toISOString(), status: 'link_sent', deliveryMethod: isPickup ? 'local_pickup' : 'shipping', automaticTaxEnabled: applySalesTax } })

      // Build a branded pay-now email — includes Stripe link + Venmo / Cash App / Zelle backup
      const firstName = (q.customerName || '').split(' ')[0] || 'there'
      const bodyHtml = `
        <p style="margin:0 0 12px 0;font-size:16px;">Hi ${String(firstName).replace(/[<>]/g,'')},</p>
        <p style="margin:0 0 14px 0;">Your quote <b>${q.code}</b> is ready for payment. Here are the total and options:</p>

        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 18px 0;padding:16px 18px;background:linear-gradient(135deg,#0a0a0a,#171717);border-radius:12px;color:#fff;">
          <tr><td>
            <div style="font-size:10px;letter-spacing:0.24em;text-transform:uppercase;color:#A52443;font-weight:700;">Amount Due</div>
            <div style="font-size:32px;font-weight:800;letter-spacing:0.02em;margin-top:4px;">$${totalUsd.toFixed(2)}</div>
            <div style="font-size:12px;color:#B7B7B7;margin-top:6px;">Quote ${q.code}</div>
          </td></tr>
        </table>

        <div style="text-align:center;margin:20px 0;">
          <a href="${paymentLink}" style="display:inline-block;padding:14px 32px;background:linear-gradient(135deg,#7A1028,#A52443);color:#fff;text-decoration:none;font-weight:700;border-radius:999px;font-size:15px;box-shadow:0 8px 22px rgba(122,16,40,0.35);">Pay Now · $${totalUsd.toFixed(2)}</a>
          <div style="font-size:11px;color:#888;margin-top:8px;">Secure checkout via Stripe · Cards, Apple Pay, Google Pay</div>
        </div>

        <div style="margin:24px 0 12px 0;padding:14px 16px;border-radius:10px;background:#f9f6f2;border-left:3px solid #A52443;">
          <div style="font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#7A1028;font-weight:700;margin-bottom:8px;">Prefer to pay a different way?</div>
          <div style="font-size:13px;color:#4a4a4a;line-height:1.7;">
            <b>Venmo:</b> @ashleyvvhite<br/>
            <b>Cash App:</b> $techsnooty<br/>
            <b>Zelle:</b> 714-914-1272<br/>
          </div>
          <div style="font-size:11px;color:#7a7a7a;margin-top:8px;">Include quote <b>${q.code}</b> in your payment note and reply with the confirmation number — we'll mark you paid within 1 business hour.</div>
        </div>

        ${q.note ? `<div style="margin-top:14px;padding:12px 14px;border-left:3px solid #A52443;background:#fff7f0;border-radius:0 8px 8px 0;font-size:14px;color:#4a4a4a;">${String(q.note).replace(/[<>]/g,'')}</div>` : ''}

        <p style="margin:22px 0 0 0;color:#666;font-size:13px;">Questions? Just reply to this email.</p>
      `
      const html = wrapHtmlEmail({ subject: `Pay your Nomadz Gear quote · ${q.code}`, bodyHtml, previewText: `Pay $${totalUsd.toFixed(2)} for quote ${q.code}` })
      const r = await sendEmail({ to: q.customerEmail, subject: `Pay your Nomadz Gear quote · ${q.code} — $${totalUsd.toFixed(2)}`, html })
      const emailStatus = { sent: !!r.ok, error: r.ok ? null : r.error }
      await db.collection('quotes').updateOne({ id: q.id }, { $set: { lastEmailedAt: new Date().toISOString(), lastEmailStatus: emailStatus } })
      return handleCORS(NextResponse.json({ ok: true, paymentLink, emailStatus, quoteCode: q.code }))
    }

    // Public: verify a quote payment (called from /quote/paid page)
    if (route === '/quote/verify' && method === 'GET') {
      if (!stripe) return handleCORS(NextResponse.json({ error: 'Stripe not configured' }, { status: 500 }))
      const url = new URL(request.url)
      const sid = url.searchParams.get('session_id')
      if (!sid) return handleCORS(NextResponse.json({ error: 'Missing session_id' }, { status: 400 }))
      try {
        const session = await stripe.checkout.sessions.retrieve(sid)
        const quote = await db.collection('quotes').findOne({ stripeSessionId: sid })
        if (quote && session.payment_status === 'paid' && quote.status !== 'paid') {
          await db.collection('quotes').updateOne({ id: quote.id }, { $set: { status: 'paid', paidAt: new Date().toISOString(), stripePaymentIntent: session.payment_intent } })
          // Notify admin so they know a quote was paid
          try {
            const adminHtml = wrapHtmlEmail({
              subject: `Quote paid · ${quote.code} · $${Number(quote.totals?.total || 0).toFixed(2)}`,
              bodyHtml: `<p style="font-size:16px;margin:0 0 10px 0;">A customer just paid a quote.</p>
                <table style="width:100%;font-size:14px;margin-top:10px;">
                  <tr><td><b>Quote:</b></td><td>${quote.code}</td></tr>
                  <tr><td><b>Customer:</b></td><td>${quote.customerName} · ${quote.customerEmail}</td></tr>
                  <tr><td><b>Total:</b></td><td>$${Number(quote.totals?.total || 0).toFixed(2)}</td></tr>
                  <tr><td><b>Paid at:</b></td><td>${new Date().toLocaleString()}</td></tr>
                </table>`,
              previewText: `Quote ${quote.code} paid`,
            })
            const adminTo = process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER
            if (adminTo) await sendEmail({ to: adminTo, subject: `[Nomadz] Quote paid · ${quote.code}`, html: adminHtml })
          } catch {}
        }
        return handleCORS(NextResponse.json({
          quoteCode: quote?.code,
          total: quote?.totals?.total,
          paid: session.payment_status === 'paid',
        }))
      } catch (err) {
        return handleCORS(NextResponse.json({ error: 'Session retrieval failed', detail: err?.message }, { status: 400 }))
      }
    }

    // ============================================================
    // PUBLIC QUOTE ROUTES — accessed by customers via /q/[code] page
    // No auth: quote code acts as a shared secret (case-insensitive).
    // ============================================================
    const quotePublicMatch = route.match(/^\/quote\/public\/([\w-]+)$/)
    if (quotePublicMatch && method === 'GET') {
      const code = quotePublicMatch[1].toUpperCase()
      const q = await db.collection('quotes').findOne({ code })
      if (!q) return handleCORS(NextResponse.json({ error: 'Quote not found' }, { status: 404 }))
      // Mark as viewed the first time it's opened (helps activity tracking)
      if (q.status === 'sent') {
        await db.collection('quotes').updateOne({ id: q.id }, {
          $set: { status: 'viewed', firstViewedAt: new Date().toISOString() },
          $push: { activity: { at: new Date().toISOString(), kind: 'viewed', by: 'customer', text: 'Customer opened the quote page' } }
        })
        // Notify admin (once) that quote was viewed
        try {
          const html = wrapHtmlEmail({
            subject: `[Nomadz] Quote viewed · ${q.code}`,
            bodyHtml: `<p style="font-size:16px;">👀 <b>${q.customerName}</b> just opened quote <b>${q.code}</b>.</p>
              <div style="margin-top:14px;"><a href="${process.env.NEXT_PUBLIC_BASE_URL}/admin/orders?tab=quotes" style="display:inline-block;padding:10px 20px;background:linear-gradient(135deg,#7A1028,#A52443);color:#fff;text-decoration:none;font-weight:700;border-radius:999px;font-size:13px;">Open quote →</a></div>`,
            previewText: `${q.customerName} viewed ${q.code}`,
          })
          await sendEmail({ to: 'ashley@nomadzgear.com', subject: `[Nomadz] Quote viewed · ${q.code}`, html })
        } catch {}
      }
      // Return a public-safe subset (no adminNote)
      return handleCORS(NextResponse.json({
        code: q.code,
        customerName: q.customerName,
        customerEmail: q.customerEmail,
        items: q.items || [],
        totals: q.totals || {},
        expiresAt: q.expiresAt || null,
        note: q.note || null,
        attachments: q.attachments || [],
        status: q.status,
        paymentStatus: q.paymentStatus || 'unpaid',
        paymentLink: q.paymentLink || null,
        paidAt: q.paidAt || null,
        createdAt: q.createdAt,
      }))
    }

    // Public: accept a quote
    const quoteAcceptMatch = route.match(/^\/quote\/public\/([\w-]+)\/accept$/)
    if (quoteAcceptMatch && method === 'POST') {
      const code = quoteAcceptMatch[1].toUpperCase()
      const q = await db.collection('quotes').findOne({ code })
      if (!q) return handleCORS(NextResponse.json({ error: 'Quote not found' }, { status: 404 }))
      if (['declined','cancelled','paid'].includes(q.status)) {
        return handleCORS(NextResponse.json({ error: `Quote is already ${q.status}` }, { status: 400 }))
      }
      const { message } = await request.json().catch(()=>({}))
      const now = new Date().toISOString()
      await db.collection('quotes').updateOne({ id: q.id }, {
        $set: { status: 'accepted', acceptedAt: now, customerMessage: message || q.customerMessage || null },
        $push: { activity: { at: now, kind: 'accepted', by: 'customer', text: `Customer accepted the quote${message ? ' with a note' : ''}` } }
      })
      // Admin email — quote accepted
      try {
        const html = wrapHtmlEmail({
          subject: `[Nomadz] Quote ACCEPTED · ${q.code}`,
          bodyHtml: `<p style="font-size:16px;">✅ <b>${q.customerName}</b> just accepted quote <b>${q.code}</b>.</p>
            <table style="width:100%;font-size:14px;margin-top:10px;">
              <tr><td><b>Customer:</b></td><td>${q.customerName} · ${q.customerEmail}</td></tr>
              <tr><td><b>Total:</b></td><td>$${Number(q.totals?.total || 0).toFixed(2)}</td></tr>
              ${message ? `<tr><td valign="top"><b>Message:</b></td><td>${String(message).replace(/[<>]/g,'')}</td></tr>` : ''}
            </table>
            <div style="margin-top:14px;"><a href="${process.env.NEXT_PUBLIC_BASE_URL}/admin/orders?tab=quotes" style="display:inline-block;padding:10px 20px;background:linear-gradient(135deg,#7A1028,#A52443);color:#fff;text-decoration:none;font-weight:700;border-radius:999px;font-size:13px;">Open quote →</a></div>`,
          previewText: `${q.customerName} accepted ${q.code}`,
        })
        await sendEmail({ to: 'ashley@nomadzgear.com', subject: `[Nomadz] Quote ACCEPTED · ${q.code} · $${Number(q.totals?.total || 0).toFixed(2)}`, html })
      } catch {}
      // Customer confirmation email
      try {
        const bodyHtml = `<p style="font-size:16px;margin:0 0 12px 0;">Hi ${String(q.customerName||'').split(' ')[0] || 'there'},</p>
          <p>Thanks for accepting quote <b>${q.code}</b>! We&apos;ll be in touch shortly with next steps.</p>
          <p style="margin-top:14px;">Total: <b>$${Number(q.totals?.total || 0).toFixed(2)}</b></p>
          <p style="margin-top:20px;color:#666;font-size:13px;">Reply to this email if you have any questions.</p>`
        const html = wrapHtmlEmail({ subject: `You accepted quote ${q.code}`, bodyHtml, previewText: `Quote ${q.code} accepted` })
        await sendEmail({ to: q.customerEmail, subject: `Thanks — you accepted quote ${q.code}`, html })
      } catch {}
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // Public: decline a quote
    const quoteDeclineMatch = route.match(/^\/quote\/public\/([\w-]+)\/decline$/)
    if (quoteDeclineMatch && method === 'POST') {
      const code = quoteDeclineMatch[1].toUpperCase()
      const q = await db.collection('quotes').findOne({ code })
      if (!q) return handleCORS(NextResponse.json({ error: 'Quote not found' }, { status: 404 }))
      const { message } = await request.json().catch(()=>({}))
      const now = new Date().toISOString()
      await db.collection('quotes').updateOne({ id: q.id }, {
        $set: { status: 'declined', declinedAt: now, customerMessage: message || q.customerMessage || null },
        $push: { activity: { at: now, kind: 'declined', by: 'customer', text: `Customer declined the quote${message ? ' with a note' : ''}` } }
      })
      // Admin email
      try {
        const html = wrapHtmlEmail({
          subject: `[Nomadz] Quote DECLINED · ${q.code}`,
          bodyHtml: `<p style="font-size:16px;">❌ <b>${q.customerName}</b> just declined quote <b>${q.code}</b>.</p>
            ${message ? `<div style="margin-top:12px;padding:12px 14px;border-left:3px solid #A52443;background:#fff7f0;border-radius:0 8px 8px 0;font-size:14px;color:#4a4a4a;">${String(message).replace(/[<>]/g,'')}</div>` : ''}
            <div style="margin-top:14px;"><a href="${process.env.NEXT_PUBLIC_BASE_URL}/admin/orders?tab=quotes" style="display:inline-block;padding:10px 20px;background:linear-gradient(135deg,#7A1028,#A52443);color:#fff;text-decoration:none;font-weight:700;border-radius:999px;font-size:13px;">Open quote →</a></div>`,
          previewText: `${q.customerName} declined ${q.code}`,
        })
        await sendEmail({ to: 'ashley@nomadzgear.com', subject: `[Nomadz] Quote DECLINED · ${q.code}`, html })
      } catch {}
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // Public: create Stripe pay-link on demand from the quote page
    const quotePayMatch = route.match(/^\/quote\/public\/([\w-]+)\/pay$/)
    if (quotePayMatch && method === 'POST') {
      const code = quotePayMatch[1].toUpperCase()
      if (!stripe) return handleCORS(NextResponse.json({ error: 'Stripe not configured' }, { status: 500 }))
      const q = await db.collection('quotes').findOne({ code })
      if (!q) return handleCORS(NextResponse.json({ error: 'Quote not found' }, { status: 404 }))
      const totalUsd = Number(q.totals?.total || 0)
      const balance = q.totals?.deposit > 0 ? Number(q.totals.remaining || totalUsd) : totalUsd
      if (!(balance > 0)) return handleCORS(NextResponse.json({ error: 'Nothing to pay' }, { status: 400 }))
      // Reuse existing Stripe session if it exists AND is still open, otherwise create a new one
      let paymentLink = q.paymentLink
      if (!paymentLink) {
        try {
          const base = process.env.NEXT_PUBLIC_BASE_URL
          // Item 4/5 · honor global sales-tax toggle. Item 1 · respect quote pickup flag.
          const applySalesTax = await getApplySalesTax()
          const isPickup = q.delivery?.pickup === true || q.pickup === true
          const params = {
            mode: 'payment',
            line_items: [{
              price_data: {
                currency: 'usd',
                product_data: { name: `Nomadz Gear · Quote ${q.code}`, description: (q.items || []).slice(0,3).map(i => i.name).join(' · ').slice(0, 200) || 'Custom quote', tax_code: resolveProductTaxCode({ type: q.taxType || 'quote' }) },
                unit_amount: Math.round(balance * 100),
                tax_behavior: 'exclusive',
              },
              quantity: 1,
            }],
            customer_email: q.customerEmail,
            success_url: `${base}/quote/paid?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${base}/q/${q.code}`,
            metadata: { quoteId: q.id, quoteCode: q.code, kind: 'quote', pickup: isPickup ? '1' : '0' },
            automatic_tax: { enabled: applySalesTax },
            billing_address_collection: 'required',
          }
          if (!isPickup) params.shipping_address_collection = { allowed_countries: ['US'] }
          let session
          try {
            session = await stripe.checkout.sessions.create(params)
          } catch (firstErr) {
            // Same graceful fallback as /api/checkout/stripe — if Stripe Tax
            // rejects the session (e.g. Missouri registration not yet active
            // in Ashley's Stripe dashboard) retry without automatic_tax so
            // the customer can still pay from the quote link.
            const msg = String(firstErr?.message || '')
            const shouldRetryWithoutTax = applySalesTax && /automatic_tax|Tax|tax_id|registration|origin address|shipping address/i.test(msg)
            if (!shouldRetryWithoutTax) throw firstErr
            console.warn('[quote/pay] automatic_tax failed, retrying without tax:', msg)
            params.automatic_tax = { enabled: false }
            params.line_items = params.line_items.map(li => ({
              ...li,
              price_data: { ...li.price_data, tax_behavior: undefined, product_data: { ...li.price_data.product_data, tax_code: undefined } },
            }))
            session = await stripe.checkout.sessions.create(params)
          }
          paymentLink = session.url
          await db.collection('quotes').updateOne({ id: q.id }, {
            $set: { stripeSessionId: session.id, paymentLink, paymentLinkSentAt: new Date().toISOString(), deliveryMethod: isPickup ? 'local_pickup' : 'shipping', automaticTaxEnabled: applySalesTax },
            $push: { activity: { at: new Date().toISOString(), kind: 'pay_link_generated', by: 'customer', text: 'Customer clicked Pay Now from the quote page' } }
          })
        } catch (err) {
          console.error('[/api/quote/public/:code/pay] Stripe rejected:', err?.type, err?.code, err?.message)
          const friendly = /tax/i.test(err?.message || '')
            ? 'Sales tax setup on the Stripe account is incomplete. Please contact Nomadz Gear so they can enable Stripe Tax and try again.'
            : (err?.message || 'Unable to start Stripe checkout. Please try again in a moment.')
          return handleCORS(NextResponse.json({ error: friendly, detail: err?.message, code: err?.code || 'stripe_error' }, { status: 400 }))
        }
      }
      return handleCORS(NextResponse.json({ ok: true, paymentLink }))
    }

    // ----- In-app notifications (admin broadcast / DM to specific customer) -----
    if (route === '/admin/notifications' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json()
      const target = body.customerId ? { customerId: body.customerId } : { broadcast: true }
      const title = String(body.title || '').trim()
      const message = String(body.message || '').trim()
      const sendEmailToo = body.sendEmail !== false
      // NEW: accept guest emails (item 13) + attachments (item 15)
      const guestEmails = Array.isArray(body.guestEmails) ? body.guestEmails.filter(e => /.+@.+/.test(String(e || ''))) : []
      const attachments = Array.isArray(body.attachments) ? body.attachments.filter(a => a?.url).map(a => ({ url: a.url, filename: a.filename || 'attachment', mime: a.mime || 'application/octet-stream', bytes: a.bytes || 0 })) : []
      if (!title || !message) return handleCORS(NextResponse.json({ error: 'Title and message required' }, { status: 400 }))

      let recipients = []
      if (body.customerId) {
        const c = await db.collection('customers').findOne({ id: body.customerId })
        if (!c) return handleCORS(NextResponse.json({ error: 'Customer not found' }, { status: 404 }))
        recipients = [c]
      } else if (guestEmails.length > 0) {
        // Guest-only send — build synthetic "recipient" records so we log a message even though there's no customer doc.
        recipients = guestEmails.map(email => ({ id: null, email: String(email).toLowerCase(), name: '' }))
      } else {
        recipients = await db.collection('customers').find({}).toArray()
      }

      const now = new Date().toISOString()
      const notifDocs = recipients.filter(r => r.id).map(r => ({
        id: uuidv4(), customerId: r.id, title, message,
        read: false, createdAt: now,
      }))
      if (notifDocs.length) await db.collection('notifications').insertMany(notifDocs)

      let emailStats = { sent: 0, failed: 0, errors: [] }
      const escName = (n) => String(n || 'there').replace(/[<>&"']/g, s => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[s]))
      if (sendEmailToo) {
        // Build a small "attachments" block that lists inline download links (email-safe).
        const attachHtml = attachments.length ? `<div style="margin-top:18px;padding:12px 14px;border-radius:10px;background:#f9f6f2;"><div style="font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#7A1028;font-weight:700;margin-bottom:6px;">Attached files</div>${attachments.map(a => `<div style="font-size:12px;margin-top:4px;"><a href="${a.url}" style="color:#7A1028;">${escName(a.filename)}</a></div>`).join('')}</div>` : ''
        const results = await Promise.allSettled(recipients.map(async r => {
          const html = wrapHtmlEmail({ subject: title, bodyHtml: `<p style="margin:0 0 12px 0;">Hi ${escName(r.name?.split(' ')[0] || 'there')},</p>` + textToHtml(message) + attachHtml })
          return sendEmail({ to: r.email, subject: title, html })
        }))
        for (const res of results) {
          if (res.status === 'fulfilled' && res.value?.ok) emailStats.sent++
          else emailStats.failed++
        }
      }

      await db.collection('message_log').insertOne({
        id: uuidv4(), title, message, sentAt: now,
        target: body.customerId ? { customerId: body.customerId, email: recipients[0]?.email } : guestEmails.length ? { guests: guestEmails } : { broadcast: true, count: recipients.length },
        attachments, emailStats,
      })

      // Per-recipient thread log — powers the CRM "Threads" inbox
      try {
        const allEmails = new Set()
        for (const r of recipients) if (r.email) allEmails.add(String(r.email).toLowerCase())
        for (const g of guestEmails) if (g) allEmails.add(String(g).toLowerCase())
        if (allEmails.size > 0) {
          const rows = Array.from(allEmails).map(em => ({
            id: uuidv4(),
            threadEmail: em,
            direction: 'outbound',
            subject: title,
            body: message,
            html: null,
            attachments,
            sentAt: now,
            by: 'admin',
            channel: sendEmailToo ? 'email' : 'in-app',
            linked: { quoteId: body.linkedQuoteId || null, orderId: body.linkedOrderId || null },
          }))
          await db.collection('email_messages').insertMany(rows)
        }
      } catch {}

      return handleCORS(NextResponse.json({ ok: true, deliveredNotifications: notifDocs.length, emailStats }))
    }

    // Admin: message history
    if (route === '/admin/messages/history' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const raw = await db.collection('message_log').find({}).sort({ sentAt: -1 }).limit(100).toArray()
      return handleCORS(NextResponse.json({ history: raw.map(({ _id, ...m }) => m) }))
    }

    // ============================================================
    // CRM THREADS INBOX — one thread per recipient email
    // ============================================================
    if (route === '/admin/threads' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      // Pull from BOTH email_messages (new) AND message_log (legacy blasts) so no thread is missing
      const [emails, logs] = await Promise.all([
        db.collection('email_messages').aggregate([
          { $match: { deleted: { $ne: true } } },
          { $sort: { sentAt: -1 } },
          { $group: {
            _id: '$threadEmail',
            lastAt: { $first: '$sentAt' },
            lastSubject: { $first: '$subject' },
            lastBody: { $first: '$body' },
            lastDirection: { $first: '$direction' },
            count: { $sum: 1 },
            unread: { $sum: { $cond: [{ $and: [{ $eq: ['$direction', 'inbound'] }, { $ne: ['$read', true] }] }, 1, 0] } },
          }},
        ]).toArray(),
        db.collection('message_log').find({ $or: [
          { 'target.email': { $exists: true, $ne: null } },
          { 'target.guests.0': { $exists: true } },
        ]}).sort({ sentAt: -1 }).limit(1000).toArray(),
      ])
      // Merge legacy blasts into threads keyed by recipient email
      const byEmail = new Map()
      for (const t of emails) {
        byEmail.set(t._id, {
          email: t._id,
          lastAt: t.lastAt, lastSubject: t.lastSubject, lastBody: t.lastBody, lastDirection: t.lastDirection,
          count: t.count, unread: t.unread,
        })
      }
      for (const log of logs) {
        const recipients = []
        if (log.target?.email) recipients.push(String(log.target.email).toLowerCase())
        if (Array.isArray(log.target?.guests)) for (const g of log.target.guests) recipients.push(String(g).toLowerCase())
        for (const em of recipients) {
          const existing = byEmail.get(em)
          if (!existing) {
            byEmail.set(em, {
              email: em,
              lastAt: log.sentAt, lastSubject: log.title, lastBody: log.message, lastDirection: 'outbound',
              count: 1, unread: 0,
            })
          } else {
            existing.count += 1
            if (new Date(log.sentAt) > new Date(existing.lastAt)) {
              existing.lastAt = log.sentAt
              existing.lastSubject = log.title
              existing.lastBody = log.message
              existing.lastDirection = 'outbound'
            }
          }
        }
      }
      const threads = Array.from(byEmail.values()).sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt)).slice(0, 500)

      // Enrich with customer name + linked quote/order counts
      const emailsArr = threads.map(t => t.email)
      const [custs, quotes, orders] = await Promise.all([
        db.collection('customers').find({ email: { $in: emailsArr } }).project({ email: 1, name: 1, phone: 1 }).toArray(),
        db.collection('quotes').find({ customerEmail: { $in: emailsArr } }).project({ customerEmail: 1, customerName: 1, code: 1, status: 1, totals: 1 }).sort({ createdAt: -1 }).toArray(),
        db.collection('orders').find({ 'contact.email': { $in: emailsArr } }).project({ 'contact.email': 1, 'contact.name': 1, code: 1, status: 1, totals: 1 }).sort({ createdAt: -1 }).toArray(),
      ])
      const nameByEmail = {}
      for (const c of custs) nameByEmail[c.email] = c.name
      for (const q of quotes) if (!nameByEmail[q.customerEmail]) nameByEmail[q.customerEmail] = q.customerName
      for (const o of orders) if (!nameByEmail[o.contact?.email]) nameByEmail[o.contact.email] = o.contact.name
      const quotesByEmail = {}
      for (const q of quotes) { (quotesByEmail[q.customerEmail] = quotesByEmail[q.customerEmail] || []).push({ code: q.code, status: q.status, total: q.totals?.total }) }
      const ordersByEmail = {}
      for (const o of orders) { (ordersByEmail[o.contact.email] = ordersByEmail[o.contact.email] || []).push({ code: o.code, status: o.status, total: o.totals?.total }) }
      return handleCORS(NextResponse.json({
        threads: threads.map(t => ({
          email: t.email,
          name: nameByEmail[t.email] || null,
          lastAt: t.lastAt,
          lastSubject: t.lastSubject,
          lastBody: (t.lastBody || '').slice(0, 140),
          count: t.count,
          unread: t.unread,
          // Whose turn is it? Customer replied last → your_turn. We sent last → waiting_customer.
          turn: t.lastDirection === 'inbound' ? 'your_turn' : 'waiting_customer',
          quotes: quotesByEmail[t.email] || [],
          orders: ordersByEmail[t.email] || [],
        }))
      }))
    }

    const threadDetailMatch = route.match(/^\/admin\/threads\/([^/]+)$/)
    // Guard: `sync-inbox` and other reserved actions must not be treated as an email
    const RESERVED_THREAD_ACTIONS = ['sync-inbox']
    const isReservedThreadAction = threadDetailMatch && RESERVED_THREAD_ACTIONS.includes(threadDetailMatch[1])
    if (threadDetailMatch && !isReservedThreadAction && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const email = decodeURIComponent(threadDetailMatch[1]).toLowerCase()
      const [emsgs, mlogs, cust, quotes, orders] = await Promise.all([
        db.collection('email_messages').find({ threadEmail: email }).sort({ sentAt: 1 }).limit(500).toArray(),
        // Backfill: also read historical `message_log` blasts that were addressed to this email
        db.collection('message_log').find({ $or: [
          { 'target.email': email },
          { 'target.guests': email },
        ]}).sort({ sentAt: 1 }).limit(500).toArray(),
        db.collection('customers').findOne({ email }, { projection: { email: 1, name: 1, phone: 1, createdAt: 1 } }),
        db.collection('quotes').find({ customerEmail: email }).sort({ createdAt: -1 }).limit(20).toArray(),
        db.collection('orders').find({ 'contact.email': email }).sort({ createdAt: -1 }).limit(20).toArray(),
      ])

      // Merge: message_log entries → adapt to unified message shape (outbound only, admin was the sender)
      const emsgIds = new Set(emsgs.map(m => m.messageLogId).filter(Boolean))
      const mlogAsMsgs = mlogs
        .filter(m => !emsgIds.has(m.id)) // avoid dup when both exist
        .map(m => ({
          id: m.id,
          threadEmail: email,
          direction: 'outbound',
          subject: m.title || 'Message',
          body: m.message || '',
          attachments: m.attachments || [],
          sentAt: m.sentAt,
          by: 'admin',
          channel: 'email',
          deliveryStatus: m.emailStats && m.emailStats.sent > 0 ? 'sent' : (m.emailStats?.failed > 0 ? 'failed' : 'sent'),
          fromLog: true,
        }))
      // Backfill: clean quoted reply chains on legacy inbound rows that don't have rawBody yet
      const cleanedEmsgs = emsgs.map(({ _id, ...m }) => {
        if (m.direction === 'inbound' && !m.rawBody && m.body) {
          return { ...m, rawBody: m.body, body: stripQuotedReply(m.body) }
        }
        return m
      })
      const allMsgs = [...cleanedEmsgs, ...mlogAsMsgs]
        .sort((a, b) => new Date(a.sentAt) - new Date(b.sentAt))

      // Mark inbound as read
      try {
        await db.collection('email_messages').updateMany({ threadEmail: email, direction: 'inbound', read: { $ne: true } }, { $set: { read: true, readAt: new Date().toISOString() } })
      } catch {}

      // Compute "turn"
      const last = allMsgs.length ? allMsgs[allMsgs.length - 1] : null
      const turn = !last ? 'idle' : (last.direction === 'inbound' ? 'your_turn' : 'waiting_customer')

      return handleCORS(NextResponse.json({
        email,
        customer: cust ? { ...cust, _id: undefined } : null,
        messages: allMsgs,
        turn,
        lastActivityAt: last?.sentAt || null,
        quotes: quotes.map(({ _id, ...q }) => ({ id: q.id, code: q.code, status: q.status, total: q.totals?.total, createdAt: q.createdAt })),
        orders: orders.map(({ _id, ...o }) => ({ id: o.id, code: o.code, status: o.status, total: o.totals?.total, createdAt: o.createdAt, method: o.method })),
      }))
    }

    if (threadDetailMatch && !isReservedThreadAction && method === 'POST') {
      // Reply in-thread — sends an outbound email + logs it + chains via In-Reply-To/References
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const email = decodeURIComponent(threadDetailMatch[1]).toLowerCase()
      const { subject: subjectIn, body, attachments = [] } = await request.json()
      if (!body || !body.trim()) return handleCORS(NextResponse.json({ error: 'body is required' }, { status: 400 }))

      // Auto-derive subject + threading headers from the last message in the thread
      const [lastInbound, lastOutbound] = await Promise.all([
        db.collection('email_messages').findOne({ threadEmail: email, direction: 'inbound' }, { sort: { sentAt: -1 } }),
        db.collection('email_messages').findOne({ threadEmail: email, direction: 'outbound' }, { sort: { sentAt: -1 } }),
      ])
      // Prefer inbound subject (customer's last email) — that's the one Gmail groups on.
      // Fallback to outbound. Fallback to a generic "Following up".
      const last = lastInbound && (!lastOutbound || new Date(lastInbound.sentAt) > new Date(lastOutbound.sentAt)) ? lastInbound : (lastOutbound || lastInbound)
      const rawSubject = (subjectIn && subjectIn.trim()) || last?.subject || `Following up from Nomadz Gear`
      const subject = /^re:/i.test(rawSubject) ? rawSubject : `Re: ${rawSubject}`

      // Build threading chain from the LATEST message the customer received or sent
      const chainSource = lastInbound || last
      const inReplyTo = chainSource?.imap?.messageId || chainSource?.outMessageId || null
      const referencesArr = []
      if (chainSource?.imap?.references) referencesArr.push(...String(chainSource.imap.references).split(/\s+/))
      if (chainSource?.imap?.messageId) referencesArr.push(chainSource.imap.messageId)
      if (chainSource?.outMessageId && !referencesArr.includes(chainSource.outMessageId)) referencesArr.push(chainSource.outMessageId)

      const now = new Date().toISOString()
      const attachmentHtml = attachments.length ? `<div style="margin-top:20px;padding:14px 16px;background:#f9f6f2;border-radius:10px;"><div style="font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#7A1028;font-weight:700;margin-bottom:8px;">Attached files</div>${attachments.map(a => `<div style="margin-top:4px;font-size:13px;"><a href="${a.url}" style="color:#7A1028;">📎 ${String(a.filename||'file').replace(/[<>]/g,'')}</a></div>`).join('')}</div>` : ''
      const html = wrapHtmlEmail({
        subject,
        bodyHtml: `<div style="font-size:14px;line-height:1.6;white-space:pre-wrap;">${String(body).replace(/[<>]/g,'')}</div>${attachmentHtml}`,
        previewText: (body || '').slice(0, 140),
      })

      const r = await sendEmail({
        to: email, subject, html,
        inReplyTo, references: referencesArr.length ? referencesArr : null,
      })
      const entry = {
        id: uuidv4(),
        threadEmail: email,
        direction: 'outbound',
        subject, body, html: null,
        attachments,
        sentAt: now,
        by: 'admin',
        channel: 'email',
        deliveryStatus: r.ok ? 'sent' : 'failed',
        deliveryError: r.ok ? null : r.error,
        outMessageId: r.ok ? r.messageId : null,
        inReplyTo, references: referencesArr,
      }
      await db.collection('email_messages').insertOne(entry)
      return handleCORS(NextResponse.json({ ok: true, message: { ...entry, _id: undefined }, deliveryStatus: entry.deliveryStatus }))
    }

    if (threadDetailMatch && !isReservedThreadAction && method === 'PATCH') {
      // Toggle read/archive status on the whole thread
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const email = decodeURIComponent(threadDetailMatch[1]).toLowerCase()
      const { archived, unread } = await request.json()
      const $set = {}
      if (archived != null) $set.archived = !!archived
      if (unread != null) $set.read = !unread
      await db.collection('email_messages').updateMany({ threadEmail: email }, { $set })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // ── Thread → Quote history ──────────────────────────────────────────
    // Returns every quote for this thread's customer email, sorted newest
    // first.  Powers the "Quote History" panel inside the Inbox thread
    // sidebar so admins can view / edit / resend past quotes without
    // leaving the email conversation.
    const threadQuotesMatch = route.match(/^\/admin\/threads\/([^/]+)\/quotes$/)
    if (threadQuotesMatch && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const email = decodeURIComponent(threadQuotesMatch[1]).toLowerCase()
      // Match on threadEmail (new field) OR customerEmail (legacy quotes).
      const quotes = await db.collection('quotes').find({
        $or: [{ threadEmail: email }, { customerEmail: email }],
      }).sort({ createdAt: -1 }).limit(50).toArray()
      // Strip Mongo _id so the JSON is stable.
      return handleCORS(NextResponse.json({ quotes: quotes.map(({ _id, ...q }) => q) }))
    }

    // Sync new customer replies from Hostinger IMAP inbox + sent + trash.
    // Provider-independent: uses IMAP SPECIAL-USE folder detection.
    // Result: local email_messages stays 1:1 with the Hostinger mailbox.
    if (route === '/admin/threads/sync-inbox' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const ownAddr = String(process.env.IMAP_USER || '').toLowerCase()

      // === 1. Inbox (inbound) ===
      const cursorInbox = await db.collection('kv').findOne({ key: 'imap_inbox_cursor' })
      const sinceInbox = cursorInbox?.value?.uid || 0
      const inRes = await fetchNewInboxEmails({ sinceUid: sinceInbox, limit: 100 })
      let inboxImported = 0, inboxSkipped = 0
      if (inRes.ok) {
        for (const em of inRes.emails) {
          if (em.messageId) {
            const dup = await db.collection('email_messages').findOne({ 'imap.messageId': em.messageId })
            if (dup) { inboxSkipped++; continue }
          }
          const entry = {
            id: uuidv4(),
            threadEmail: em.from,
            direction: 'inbound',
            subject: em.subject,
            body: em.text || '',
            rawBody: em.rawText || '',
            html: em.html || null,
            attachments: em.attachments || [],
            sentAt: new Date(em.date).toISOString(),
            by: 'customer',
            channel: 'email',
            source: 'imap_hostinger_inbox',
            folder: 'inbox',
            deleted: false,
            read: em.seen === true,
            imap: {
              uid: em.uid, folder: 'inbox',
              messageId: em.messageId, inReplyTo: em.inReplyTo, references: em.references,
              fromName: em.fromName, to: em.to,
            },
          }
          await db.collection('email_messages').insertOne(entry)
          inboxImported++
        }
        if (inRes.latestUid && inRes.latestUid > sinceInbox) {
          await db.collection('kv').updateOne({ key: 'imap_inbox_cursor' }, { $set: { key: 'imap_inbox_cursor', value: { uid: inRes.latestUid, at: new Date().toISOString() } } }, { upsert: true })
        }
      }

      // === 2. Sent (outbound) — mirror real Hostinger Sent folder ===
      const cursorSent = await db.collection('kv').findOne({ key: 'imap_sent_cursor' })
      const sinceSent = cursorSent?.value?.uid || 0
      const outRes = await fetchNewSentEmails({ sinceUid: sinceSent, limit: 100 })
      let sentImported = 0, sentSkipped = 0
      if (outRes.ok) {
        for (const em of outRes.emails) {
          // Dedupe by messageId
          if (em.messageId) {
            const dup = await db.collection('email_messages').findOne({ $or: [
              { 'imap.messageId': em.messageId },
              { outMessageId: em.messageId },
            ] })
            if (dup) {
              // If it exists but doesn't have imap linkage yet, attach it now.
              if (!dup.imap?.messageId) {
                await db.collection('email_messages').updateOne({ id: dup.id }, { $set: { 'imap.messageId': em.messageId, 'imap.uid': em.uid, 'imap.folder': 'sent', folder: 'sent' } })
              }
              sentSkipped++; continue
            }
          }
          const recipient = (em.to && em.to[0]) || null
          if (!recipient) { sentSkipped++; continue }
          const entry = {
            id: uuidv4(),
            threadEmail: recipient.toLowerCase(),
            direction: 'outbound',
            subject: em.subject,
            body: em.text || '',
            rawBody: em.rawText || '',
            html: em.html || null,
            attachments: em.attachments || [],
            sentAt: new Date(em.date).toISOString(),
            by: 'admin',
            channel: 'email',
            source: 'imap_hostinger_sent',
            folder: 'sent',
            deleted: false,
            read: true,
            deliveryStatus: 'sent',
            outMessageId: em.messageId,
            imap: {
              uid: em.uid, folder: 'sent',
              messageId: em.messageId, inReplyTo: em.inReplyTo, references: em.references,
              from: ownAddr, to: em.to,
            },
          }
          await db.collection('email_messages').insertOne(entry)
          sentImported++
        }
        if (outRes.latestUid && outRes.latestUid > sinceSent) {
          await db.collection('kv').updateOne({ key: 'imap_sent_cursor' }, { $set: { key: 'imap_sent_cursor', value: { uid: outRes.latestUid, at: new Date().toISOString() } } }, { upsert: true })
        }
      }

      // === 3. Trash — mark any messages that landed in Trash locally too ===
      const cursorTrash = await db.collection('kv').findOne({ key: 'imap_trash_cursor' })
      const sinceTrash = cursorTrash?.value?.uid || 0
      const trRes = await fetchTrashEmails({ sinceUid: sinceTrash, limit: 100 })
      let trashImported = 0
      if (trRes.ok) {
        for (const em of trRes.emails) {
          if (!em.messageId) continue
          const dup = await db.collection('email_messages').findOne({ 'imap.messageId': em.messageId })
          if (dup) {
            if (!dup.deleted) {
              await db.collection('email_messages').updateOne({ id: dup.id }, { $set: { deleted: true, folder: 'trash', 'imap.folder': 'trash', trashedAt: new Date().toISOString() } })
              trashImported++
            }
            continue
          }
          // Import Trash-only records too so admin can restore them
          const recipient = (em.to && em.to[0]) || ownAddr
          const isOwn = em.from === ownAddr
          await db.collection('email_messages').insertOne({
            id: uuidv4(),
            threadEmail: (isOwn ? recipient : em.from).toLowerCase(),
            direction: isOwn ? 'outbound' : 'inbound',
            subject: em.subject, body: em.text || '', html: em.html || null,
            attachments: em.attachments || [], sentAt: new Date(em.date).toISOString(),
            by: isOwn ? 'admin' : 'customer',
            channel: 'email', source: 'imap_hostinger_trash', folder: 'trash', deleted: true,
            read: em.seen === true,
            imap: { uid: em.uid, folder: 'trash', messageId: em.messageId, inReplyTo: em.inReplyTo, references: em.references, fromName: em.fromName, to: em.to },
          })
          trashImported++
        }
        if (trRes.latestUid && trRes.latestUid > sinceTrash) {
          await db.collection('kv').updateOne({ key: 'imap_trash_cursor' }, { $set: { key: 'imap_trash_cursor', value: { uid: trRes.latestUid, at: new Date().toISOString() } } }, { upsert: true })
        }
      }

      return handleCORS(NextResponse.json({
        ok: true,
        inbox: { imported: inboxImported, skipped: inboxSkipped, latestUid: inRes.latestUid || null, error: inRes.ok ? null : inRes.error },
        sent:  { imported: sentImported,  skipped: sentSkipped,  latestUid: outRes.latestUid || null, error: outRes.ok ? null : outRes.error },
        trash: { imported: trashImported, latestUid: trRes.latestUid || null, error: trRes.ok ? null : trRes.error },
        // Backwards compat for old UI
        imported: inboxImported, skipped: inboxSkipped, latestUid: inRes.latestUid || 0, totalFound: (inRes.emails?.length || 0),
      }))
    }

    // === Admin messages: folder listings (inbox, sent, trash, drafts) ===
    // Provider-independent view of what actually lives inside the Hostinger mailbox
    // (mirrored locally in email_messages).  Every list here reflects real IMAP state.
    if (route === '/admin/messages/folder' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const url = new URL(request.url)
      const folder = String(url.searchParams.get('folder') || 'inbox').toLowerCase()
      const limit = Math.min(500, parseInt(url.searchParams.get('limit') || '200'))
      const q = url.searchParams.get('q') || ''

      // Base filter — never mix folders.
      const filter = { deleted: { $ne: true } }
      if (folder === 'inbox')  Object.assign(filter, { direction: 'inbound' })
      if (folder === 'sent')   Object.assign(filter, { direction: 'outbound' })
      if (folder === 'trash')  { delete filter.deleted; Object.assign(filter, { deleted: true }) }
      if (folder === 'drafts') { /* handled separately below */ }
      if (q) {
        const rx = { $regex: q.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&'), $options: 'i' }
        filter.$or = [{ threadEmail: rx }, { subject: rx }, { body: rx }]
      }

      if (folder === 'drafts') {
        const rows = await db.collection('email_drafts').find({}).sort({ updatedAt: -1 }).limit(limit).toArray()
        return handleCORS(NextResponse.json({ folder, messages: rows.map(({ _id, ...r }) => ({ ...r, direction: 'draft' })) }))
      }

      const rows = await db.collection('email_messages').find(filter).sort({ sentAt: -1 }).limit(limit).toArray()
      // Enrich outbound rows with customer name if available.
      const emails = Array.from(new Set(rows.map(r => r.threadEmail).filter(Boolean)))
      const custs = await db.collection('customers').find({ email: { $in: emails } }).project({ email: 1, name: 1 }).toArray()
      const nameByEmail = Object.fromEntries(custs.map(c => [c.email, c.name]))
      return handleCORS(NextResponse.json({
        folder,
        messages: rows.map(({ _id, ...r }) => ({
          id: r.id,
          threadEmail: r.threadEmail,
          contactName: nameByEmail[r.threadEmail] || r.imap?.fromName || null,
          direction: r.direction,
          subject: r.subject,
          preview: (r.body || '').slice(0, 140),
          sentAt: r.sentAt,
          read: r.read !== false,
          deliveryStatus: r.deliveryStatus || (r.direction === 'outbound' ? 'sent' : null),
          folder: r.folder || (r.direction === 'outbound' ? 'sent' : 'inbox'),
          hasAttachments: (r.attachments || []).length > 0,
          imapUid: r.imap?.uid || null,
        })),
      }))
    }

    // Get a single message by id (used to open a Sent or Trash message).
    const singleMsgMatch = route.match(/^\/admin\/messages\/([\w-]+)$/)
    if (singleMsgMatch && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const doc = await db.collection('email_messages').findOne({ id: singleMsgMatch[1] })
      if (!doc) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      const { _id, ...clean } = doc
      // Include related customer + orders
      const [cust, orders] = await Promise.all([
        db.collection('customers').findOne({ email: doc.threadEmail }, { projection: { email:1, name:1, phone:1 } }),
        db.collection('orders').find({ 'contact.email': doc.threadEmail }).project({ code:1, status:1, totals:1, createdAt:1 }).sort({ createdAt: -1 }).limit(5).toArray(),
      ])
      return handleCORS(NextResponse.json({
        message: clean,
        customer: cust ? { ...cust, _id: undefined } : null,
        orders: orders.map(({ _id, ...o }) => o),
      }))
    }

    // Move a single message to Trash — updates BOTH local state AND Hostinger IMAP.
    if (singleMsgMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const doc = await db.collection('email_messages').findOne({ id: singleMsgMatch[1] })
      if (!doc) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      // Push to IMAP Trash (best-effort — local state still updated even if IMAP fails)
      let imapResult = { ok: false, skipped: true }
      if (doc.imap?.uid) {
        const folders = await resolveFolders()
        const trashPath = folders?.trash
        const fromPath = doc.folder === 'sent' ? folders?.sent : folders?.inbox
        if (trashPath && fromPath) {
          imapResult = await moveMessage({ fromFolder: fromPath, uid: doc.imap.uid, toFolder: trashPath })
        }
      }
      await db.collection('email_messages').updateOne({ id: doc.id }, { $set: { deleted: true, folder: 'trash', 'imap.folder': 'trash', trashedAt: new Date().toISOString() } })
      return handleCORS(NextResponse.json({ ok: true, imapMoved: imapResult.ok, imapError: imapResult.error || null }))
    }

    // Restore a message from Trash — updates BOTH local state AND Hostinger IMAP.
    const restoreMatch = route.match(/^\/admin\/messages\/([\w-]+)\/restore$/)
    if (restoreMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const doc = await db.collection('email_messages').findOne({ id: restoreMatch[1] })
      if (!doc) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      let imapResult = { ok: false, skipped: true }
      if (doc.imap?.uid) {
        const folders = await resolveFolders()
        const trashPath = folders?.trash
        const restoreTo = doc.direction === 'outbound' ? folders?.sent : folders?.inbox
        if (trashPath && restoreTo) {
          imapResult = await moveMessage({ fromFolder: trashPath, uid: doc.imap.uid, toFolder: restoreTo })
        }
      }
      const nextFolder = doc.direction === 'outbound' ? 'sent' : 'inbox'
      await db.collection('email_messages').updateOne({ id: doc.id }, { $set: { deleted: false, folder: nextFolder, 'imap.folder': nextFolder }, $unset: { trashedAt: '' } })
      return handleCORS(NextResponse.json({ ok: true, imapMoved: imapResult.ok, imapError: imapResult.error || null }))
    }

    // Mark a message read/unread (both local + IMAP flag).
    const readMatch = route.match(/^\/admin\/messages\/([\w-]+)\/read$/)
    if (readMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const { read } = await request.json().catch(() => ({ read: true }))
      const doc = await db.collection('email_messages').findOne({ id: readMatch[1] })
      if (!doc) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      if (doc.imap?.uid) {
        const folders = await resolveFolders()
        const path = doc.folder === 'trash' ? folders?.trash : (doc.direction === 'outbound' ? folders?.sent : folders?.inbox)
        if (path) await setFlags({ folder: path, uid: doc.imap.uid, add: read ? ['\\Seen'] : [], remove: read ? [] : ['\\Seen'] })
      }
      await db.collection('email_messages').updateOne({ id: doc.id }, { $set: { read: !!read } })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // Forward a message — sends a new outbound to a recipient and threads it inside the original conversation.
    const forwardMatch = route.match(/^\/admin\/messages\/([\w-]+)\/forward$/)
    if (forwardMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const doc = await db.collection('email_messages').findOne({ id: forwardMatch[1] })
      if (!doc) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      const { to, note = '', subject: subjectOverride } = await request.json()
      if (!to) return handleCORS(NextResponse.json({ error: 'to is required' }, { status: 400 }))
      const originalSubject = doc.subject || '(no subject)'
      const subject = subjectOverride || (originalSubject.startsWith('Fwd:') ? originalSubject : `Fwd: ${originalSubject}`)
      const noteHtml = note.trim() ? `<div style="font-size:14px;line-height:1.6;white-space:pre-wrap;margin-bottom:16px;">${escapeHtml(note)}</div>` : ''
      const originalBlock = `
        <div style="border-top:2px solid #e0e0e0;padding-top:14px;margin-top:14px;">
          <div style="font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#7A1028;font-weight:700;margin-bottom:10px;">— Forwarded message —</div>
          <div style="font-size:12px;color:#555;margin-bottom:4px;"><b>From:</b> ${escapeHtml(doc.imap?.fromName || doc.threadEmail || '')} &lt;${escapeHtml(doc.threadEmail || '')}&gt;</div>
          <div style="font-size:12px;color:#555;margin-bottom:4px;"><b>Date:</b> ${new Date(doc.sentAt).toLocaleString()}</div>
          <div style="font-size:12px;color:#555;margin-bottom:4px;"><b>Subject:</b> ${escapeHtml(originalSubject)}</div>
          <div style="font-size:12px;color:#555;margin-bottom:14px;"><b>To:</b> ${escapeHtml((doc.imap?.to || []).join(', ') || doc.threadEmail || '')}</div>
          <div style="font-size:14px;line-height:1.6;white-space:pre-wrap;background:#fafafa;padding:14px;border-radius:8px;">${escapeHtml(doc.body || '')}</div>
        </div>`
      const bodyHtml = noteHtml + originalBlock
      const html = wrapHtmlEmail({ subject, bodyHtml, previewText: `Fwd: ${(doc.body || '').slice(0, 120)}` })
      const r = await sendEmail({
        to, subject, html,
        meta: { emailType: 'forward', orderCode: null },
      })
      const now = new Date().toISOString()
      const entry = {
        id: uuidv4(),
        threadEmail: String(to).toLowerCase(),
        direction: 'outbound',
        subject,
        body: (note ? note + '\n\n' : '') + `--- Forwarded from ${doc.threadEmail} on ${new Date(doc.sentAt).toLocaleString()} ---\n` + (doc.body || ''),
        attachments: doc.attachments || [],
        sentAt: now,
        by: 'admin',
        channel: 'email',
        source: 'forward',
        folder: 'sent',
        deleted: false,
        read: true,
        deliveryStatus: r.ok ? 'sent' : (r.skipped ? 'skipped' : 'failed'),
        deliveryError: r.ok ? null : (r.error || r.reason || null),
        outMessageId: r.ok ? r.messageId : null,
        forwardedFrom: { messageId: doc.id, from: doc.threadEmail, sentAt: doc.sentAt, subject: doc.subject },
      }
      await db.collection('email_messages').insertOne(entry)
      return handleCORS(NextResponse.json({ ok: r.ok, forwarded: r.ok, message: { ...entry, _id: undefined }, providerResponse: r.providerResponse || null, error: r.ok ? null : (r.error || r.reason) }))
    }



    // Log a customer reply manually — Ashley copies text from her Hostinger inbox and pastes it here
    const threadLogInMatch = route.match(/^\/admin\/threads\/([^/]+)\/log-inbound$/)
    if (threadLogInMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const email = decodeURIComponent(threadLogInMatch[1]).toLowerCase()
      const { subject, body, receivedAt, attachments = [] } = await request.json()
      if (!body || !body.trim()) return handleCORS(NextResponse.json({ error: 'body is required' }, { status: 400 }))
      const entry = {
        id: uuidv4(),
        threadEmail: email,
        direction: 'inbound',
        subject: subject || 'Customer reply',
        body,
        html: null,
        attachments,
        sentAt: receivedAt ? new Date(receivedAt).toISOString() : new Date().toISOString(),
        by: 'customer',
        channel: 'email',
        source: 'manual_log',
        read: false,
      }
      await db.collection('email_messages').insertOne(entry)
      return handleCORS(NextResponse.json({ ok: true, message: { ...entry, _id: undefined } }))
    }

    // Customer: fetch their in-app notifications
    if (route === '/notifications' && method === 'GET') {
      const u = getCustomer()
      if (!u) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const raw = await db.collection('notifications').find({ customerId: u.cid }).sort({ createdAt: -1 }).limit(50).toArray()
      return handleCORS(NextResponse.json({ notifications: raw.map(({ _id, ...n }) => n) }))
    }
    if (route === '/notifications/mark-read' && method === 'POST') {
      const u = getCustomer()
      if (!u) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      await db.collection('notifications').updateMany({ customerId: u.cid, read: false }, { $set: { read: true, readAt: new Date().toISOString() } })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // ----- Admin endpoints -----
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

    // ==========================================================================
    // Phase 10 · SITE BUILDER API
    // All routes admin-only.  Feature-flagged via SITE_BUILDER_ENABLED.
    // Isolated from Orders / Products / Payments / Auth business logic.
    // Only READ from builder_* collections and shared media (Cloudinary).
    // ==========================================================================
    const builderGuard = () => {
      if (!getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      if (!isBuilderEnabled()) return NextResponse.json({ error: 'Site Builder is disabled in this environment. Set SITE_BUILDER_ENABLED=true to enable.' }, { status: 503 })
      return null
    }
    if (route === '/admin/builder/blocks' && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      return handleCORS(NextResponse.json({ blocks: listBlockTypes() }))
    }
    if (route === '/admin/builder/pages' && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      return handleCORS(NextResponse.json({ pages: await builderStore.listPages() }))
    }
    if (route === '/admin/builder/pages' && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const b = await request.json()
      const doc = await builderStore.createPage({ title: b.title, slug: b.slug, createdBy: getAdminUser().u })
      return handleCORS(NextResponse.json(doc))
    }
    const builderPageMatch = route.match(/^\/admin\/builder\/pages\/([\w-]+)$/)
    if (builderPageMatch && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const page = await builderStore.getPage(builderPageMatch[1])
      if (!page) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      const [draftRevision, publishedRevision] = await Promise.all([
        builderStore.getRevision(page.draftRevisionId),
        builderStore.getRevision(page.publishedRevisionId),
      ])
      return handleCORS(NextResponse.json({ page, draftRevision, publishedRevision }))
    }
    if (builderPageMatch && method === 'PATCH') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const patch = await request.json()
      const doc = await builderStore.updatePage(builderPageMatch[1], patch, getAdminUser().u)
      return handleCORS(NextResponse.json(doc))
    }
    if (builderPageMatch && method === 'DELETE') {
      const g = builderGuard(); if (g) return handleCORS(g)
      return handleCORS(NextResponse.json(await builderStore.deletePage(builderPageMatch[1])))
    }
    const builderDraftMatch = route.match(/^\/admin\/builder\/pages\/([\w-]+)\/draft$/)
    if (builderDraftMatch && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const { tree, note } = await request.json()
        const r = await builderStore.saveDraft(builderDraftMatch[1], tree, getAdminUser().u, note)
        return handleCORS(NextResponse.json({ ok: true, ...r }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    const builderPublishMatch = route.match(/^\/admin\/builder\/pages\/([\w-]+)\/publish$/)
    if (builderPublishMatch && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const doc = await builderStore.publishDraft(builderPublishMatch[1], getAdminUser().u)
        return handleCORS(NextResponse.json({ ok: true, page: doc }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    const builderUnpubMatch = route.match(/^\/admin\/builder\/pages\/([\w-]+)\/unpublish$/)
    if (builderUnpubMatch && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const doc = await builderStore.unpublishPage(builderUnpubMatch[1])
      return handleCORS(NextResponse.json({ ok: true, page: doc }))
    }
    const builderRevsMatch = route.match(/^\/admin\/builder\/pages\/([\w-]+)\/revisions$/)
    if (builderRevsMatch && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      return handleCORS(NextResponse.json({ revisions: await builderStore.listRevisions(builderRevsMatch[1]) }))
    }
    const builderRestoreMatch = route.match(/^\/admin\/builder\/pages\/([\w-]+)\/restore$/)
    if (builderRestoreMatch && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const { revisionId } = await request.json()
      try {
        const r = await builderStore.restoreRevision(builderRestoreMatch[1], revisionId, getAdminUser().u)
        return handleCORS(NextResponse.json({ ok: true, ...r }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    if (route === '/admin/builder/media' && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      return handleCORS(NextResponse.json({ media: await builderStore.listMedia() }))
    }
    if (route === '/admin/builder/media' && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      if (!process.env.CLOUDINARY_CLOUD_NAME) return handleCORS(NextResponse.json({ error: 'Cloudinary not configured' }, { status: 503 }))
      const { data, filename, folder = 'nomadz-builder' } = await request.json()
      if (!data) return handleCORS(NextResponse.json({ error: 'data is required' }, { status: 400 }))
      try {
        const uploaded = await cloudinary.uploader.upload(data, { folder, public_id: filename ? String(filename).replace(/[^a-z0-9-_]/gi,'_').slice(0, 60) : undefined, resource_type: 'auto' })
        const entry = await builderStore.addMedia({
          url: uploaded.secure_url, publicId: uploaded.public_id,
          format: uploaded.format, width: uploaded.width, height: uploaded.height, bytes: uploaded.bytes, folder,
          createdBy: getAdminUser().u,
        })
        return handleCORS(NextResponse.json(entry))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 500 }))
      }
    }
    const builderMediaMatch = route.match(/^\/admin\/builder\/media\/([\w-]+)$/)
    if (builderMediaMatch && method === 'DELETE') {
      const g = builderGuard(); if (g) return handleCORS(g)
      return handleCORS(NextResponse.json(await builderStore.deleteMedia(builderMediaMatch[1])))
    }

    // ─────────────────────────────────────────────────────────────────────
    // Phase 6 · THEME CRUD (Global Design System)
    // Only ONE theme is `isActive` at a time.  Publishing atomically swaps
    // which theme is served on every /site/<slug> page.
    // ─────────────────────────────────────────────────────────────────────
    if (route === '/admin/builder/themes' && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      // Seed the default theme lazily on first read so the admin panel always
      // has at least one row to display and the public renderer never runs
      // theme-less.
      await builderStore.ensureDefaultTheme(getAdminUser().u)
      return handleCORS(NextResponse.json({ themes: await builderStore.listThemes() }))
    }
    if (route === '/admin/builder/themes' && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const b = await request.json()
      try {
        const doc = await builderStore.createTheme({ name: b.name, tokens: b.tokens, createdBy: getAdminUser().u })
        return handleCORS(NextResponse.json(doc))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    const builderThemeMatch = route.match(/^\/admin\/builder\/themes\/([\w-]+)$/)
    if (builderThemeMatch && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const t = await builderStore.getTheme(builderThemeMatch[1])
      if (!t) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      return handleCORS(NextResponse.json({ theme: t }))
    }
    if (builderThemeMatch && method === 'PATCH') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const patch = await request.json()
      try {
        const t = await builderStore.updateTheme(builderThemeMatch[1], patch, getAdminUser().u)
        return handleCORS(NextResponse.json({ theme: t }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    if (builderThemeMatch && method === 'DELETE') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        return handleCORS(NextResponse.json(await builderStore.deleteTheme(builderThemeMatch[1])))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    const builderThemeDupMatch = route.match(/^\/admin\/builder\/themes\/([\w-]+)\/duplicate$/)
    if (builderThemeDupMatch && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const t = await builderStore.duplicateTheme(builderThemeDupMatch[1], getAdminUser().u)
        return handleCORS(NextResponse.json({ theme: t }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    const builderThemePubMatch = route.match(/^\/admin\/builder\/themes\/([\w-]+)\/publish$/)
    if (builderThemePubMatch && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const t = await builderStore.publishTheme(builderThemePubMatch[1], getAdminUser().u)
        return handleCORS(NextResponse.json({ theme: t }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    const builderThemeUnpubMatch = route.match(/^\/admin\/builder\/themes\/([\w-]+)\/unpublish$/)
    if (builderThemeUnpubMatch && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const t = await builderStore.unpublishTheme(builderThemeUnpubMatch[1])
        return handleCORS(NextResponse.json({ theme: t }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }

    // ─────────────────────────────────────────────────────────────────────
    // Phase 7 · SITE SINGLETON (Header/Footer/Home slots) + MIGRATION
    // ─────────────────────────────────────────────────────────────────────
    if (route === '/admin/builder/site' && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const site = await builderStore.getSite()
      return handleCORS(NextResponse.json({
        site,
        homepageBuilderEnabled: isHomepageBuilderEnabled(),
      }))
    }
    if (route === '/admin/builder/site' && method === 'PATCH') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const patch = await request.json()
      const site = await builderStore.updateSite(patch, getAdminUser().u)
      return handleCORS(NextResponse.json({ site }))
    }
    if (route === '/admin/builder/homepage/migrate' && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const b = await request.json().catch(() => ({}))
        const out = await migrateHomepage({ force: !!b.force, admin: getAdminUser().u, variant: b.variant === 'editable' ? 'editable' : 'legacy' })
        return handleCORS(NextResponse.json({ ok: true, ...out }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 500 }))
      }
    }
    if (route === '/admin/builder/homepage/restore' && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        return handleCORS(NextResponse.json(await restoreLegacyHomepage()))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 500 }))
      }
    }
    const builderSetHomeMatch = route.match(/^\/admin\/builder\/pages\/([\w-]+)\/set-home$/)
    if (builderSetHomeMatch && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const s = await builderStore.setActiveHomepage(builderSetHomeMatch[1], getAdminUser().u)
        return handleCORS(NextResponse.json({ ok: true, site: s }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    // ========================= End SITE BUILDER API ============================

    // ==========================================================================
    // Phase 9 · TEMPLATES + REUSABLE SECTIONS + AUDIT
    // Inline endpoints — do NOT refactor route.js (per user directive).
    // Guarded by the same admin + feature-flag check as the rest of Site Builder.
    // ==========================================================================

    // ── Templates ─────────────────────────────────────────────────────────
    if (route === '/admin/builder/templates' && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const url = new URL(request.url)
      const kind = url.searchParams.get('kind') || undefined
      const category = url.searchParams.get('category') || undefined
      const q = (url.searchParams.get('q') || '').toLowerCase().trim()
      let templates = await templatesStore.listTemplates({ kind, category })
      if (q) templates = templates.filter(t => (t.name || '').toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q) || (t.tags || []).some(x => x.includes(q)))
      return handleCORS(NextResponse.json({ templates }))
    }
    if (route === '/admin/builder/templates' && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const b = await request.json()
        const doc = await templatesStore.createTemplate({
          kind: b.kind, name: b.name, category: b.category, description: b.description, tags: b.tags,
          tree: b.tree, thumbnail: b.thumbnail, createdBy: getAdminUser().u,
        })
        return handleCORS(NextResponse.json(doc))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    const templateMatch = route.match(/^\/admin\/builder\/templates\/([\w-]+)$/)
    if (templateMatch && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const t = await templatesStore.getTemplate(templateMatch[1])
      if (!t) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      return handleCORS(NextResponse.json({ template: t }))
    }
    if (templateMatch && method === 'PATCH') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const b = await request.json()
        const t = await templatesStore.updateTemplate(templateMatch[1], b, getAdminUser().u)
        return handleCORS(NextResponse.json({ template: t }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    if (templateMatch && method === 'DELETE') {
      const g = builderGuard(); if (g) return handleCORS(g)
      return handleCORS(NextResponse.json(await templatesStore.deleteTemplate(templateMatch[1])))
    }
    const templateDupMatch = route.match(/^\/admin\/builder\/templates\/([\w-]+)\/duplicate$/)
    if (templateDupMatch && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const t = await templatesStore.duplicateTemplate(templateDupMatch[1], getAdminUser().u)
        return handleCORS(NextResponse.json({ template: t }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    // Materialize (get a tree with fresh IDs) — the editor client uses this
    // to graft a template into the currently-edited page.
    const templateMaterializeMatch = route.match(/^\/admin\/builder\/templates\/([\w-]+)\/materialize$/)
    if (templateMaterializeMatch && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const tree = await templatesStore.materializeTemplate(templateMaterializeMatch[1])
        await templatesStore.bumpTemplateUsage(templateMaterializeMatch[1])
        return handleCORS(NextResponse.json({ tree }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    // Create a new PAGE from a template — copies the tree, gives fresh IDs,
    // creates a new page + initial revision.
    if (route === '/admin/builder/pages/from-template' && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const b = await request.json()
        const tpl = await templatesStore.getTemplate(b.templateId)
        if (!tpl) return handleCORS(NextResponse.json({ error: 'Template not found' }, { status: 404 }))
        if (tpl.kind !== 'page') return handleCORS(NextResponse.json({ error: 'Only page templates can create pages' }, { status: 400 }))
        const tree = await templatesStore.materializeTemplate(b.templateId)
        await templatesStore.bumpTemplateUsage(b.templateId)
        const doc = await builderStore.createPage({
          title: b.title || tpl.name, slug: b.slug || tpl.name,
          createdBy: getAdminUser().u,
          starterTreeFn: () => tree,
        })
        return handleCORS(NextResponse.json(doc))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }

    // ── Reusable Global Sections ───────────────────────────────────────────
    if (route === '/admin/builder/sections' && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      return handleCORS(NextResponse.json({ sections: await templatesStore.listSections() }))
    }
    if (route === '/admin/builder/sections' && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const b = await request.json()
        const doc = await templatesStore.createSection({ name: b.name, category: b.category, tree: b.tree, createdBy: getAdminUser().u })
        return handleCORS(NextResponse.json(doc))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    const sectionMatch = route.match(/^\/admin\/builder\/sections\/([\w-]+)$/)
    if (sectionMatch && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const s = await templatesStore.getSection(sectionMatch[1])
      if (!s) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      return handleCORS(NextResponse.json({ section: s }))
    }
    if (sectionMatch && method === 'PATCH') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const b = await request.json()
        const s = await templatesStore.updateSection(sectionMatch[1], b, getAdminUser().u)
        return handleCORS(NextResponse.json({ section: s }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    if (sectionMatch && method === 'DELETE') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const url = new URL(request.url)
      const force = url.searchParams.get('force') === '1'
      try {
        const r = await templatesStore.deleteSection(sectionMatch[1], { force })
        return handleCORS(NextResponse.json(r))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    const sectionPublishMatch = route.match(/^\/admin\/builder\/sections\/([\w-]+)\/publish$/)
    if (sectionPublishMatch && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const s = await templatesStore.publishSection(sectionPublishMatch[1], getAdminUser().u)
        return handleCORS(NextResponse.json({ section: s }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    const sectionUnpubMatch = route.match(/^\/admin\/builder\/sections\/([\w-]+)\/unpublish$/)
    if (sectionUnpubMatch && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const s = await templatesStore.unpublishSection(sectionUnpubMatch[1])
      return handleCORS(NextResponse.json({ section: s }))
    }
    const sectionRevsMatch = route.match(/^\/admin\/builder\/sections\/([\w-]+)\/revisions$/)
    if (sectionRevsMatch && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      return handleCORS(NextResponse.json({ revisions: await templatesStore.listSectionRevisions(sectionRevsMatch[1]) }))
    }
    const sectionRestoreMatch = route.match(/^\/admin\/builder\/sections\/([\w-]+)\/restore$/)
    if (sectionRestoreMatch && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const b = await request.json()
        const s = await templatesStore.restoreSectionRevision(sectionRestoreMatch[1], b.revisionId, getAdminUser().u)
        return handleCORS(NextResponse.json({ section: s }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    const sectionUsageMatch = route.match(/^\/admin\/builder\/sections\/([\w-]+)\/usage$/)
    if (sectionUsageMatch && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const usages = await templatesStore.findSectionUsages(sectionUsageMatch[1])
      return handleCORS(NextResponse.json({ usages }))
    }
    // Materialize a section tree with fresh IDs — used by the editor's
    // "Detach from Global" action so the caller can splice the resolved
    // tree in place of the reference block.
    const sectionMaterializeMatch = route.match(/^\/admin\/builder\/sections\/([\w-]+)\/materialize$/)
    if (sectionMaterializeMatch && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const s = await templatesStore.getSection(sectionMaterializeMatch[1])
        if (!s) return handleCORS(NextResponse.json({ error: 'Section not found' }, { status: 404 }))
        const src = s.publishedTree || s.draftTree
        if (!src) return handleCORS(NextResponse.json({ error: 'Section has no tree to materialize' }, { status: 400 }))
        const clean = sanitizeTree(JSON.parse(JSON.stringify(src)))
        const tree = templatesStore.regenerateIds(clean)
        return handleCORS(NextResponse.json({ tree }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }

    // ── Editability audit ──────────────────────────────────────────────────
    const auditMatch = route.match(/^\/admin\/builder\/pages\/([\w-]+)\/audit$/)
    if (auditMatch && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const page = await builderStore.getPage(auditMatch[1])
      if (!page) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      const rev = await builderStore.getRevision(page.draftRevisionId || page.publishedRevisionId)
      if (!rev) return handleCORS(NextResponse.json({ audit: { counts:{fully:0,partial:0,legacy:0,total:0}, fully_editable:[], partially_editable:[], legacy_only:[] } }))
      return handleCORS(NextResponse.json({ audit: auditPageTree(rev.tree), pageTitle: page.title, pageSlug: page.slug }))
    }

    // Audit the current homepage + header + footer chrome together.  Used
    // by the /admin/site-builder dashboard to power the "editability score".
    if (route === '/admin/builder/audit/homepage' && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const chrome = await builderStore.getSiteChrome()
      const home  = chrome?.home?.revision?.tree || null
      const head  = chrome?.header?.revision?.tree || null
      const foot  = chrome?.footer?.revision?.tree || null
      const merge = (parts) => {
        const out = { counts:{fully:0,partial:0,legacy:0,total:0}, fully_editable:[], partially_editable:[], legacy_only:[] }
        for (const [scope, tree] of parts) {
          if (!tree) continue
          const a = auditPageTree(tree)
          const tag = (arr) => arr.map(e => ({ ...e, scope }))
          out.fully_editable      = out.fully_editable.concat(tag(a.fully_editable))
          out.partially_editable  = out.partially_editable.concat(tag(a.partially_editable))
          out.legacy_only         = out.legacy_only.concat(tag(a.legacy_only))
          out.counts.fully   += a.counts.fully
          out.counts.partial += a.counts.partial
          out.counts.legacy  += a.counts.legacy
          out.counts.total   += a.counts.total
        }
        return out
      }
      const audit = merge([ ['home', home], ['header', head], ['footer', foot] ])
      return handleCORS(NextResponse.json({
        audit,
        home:   chrome?.home?.page   ? { id: chrome.home.page.id,   title: chrome.home.page.title,   slug: chrome.home.page.slug }   : null,
        header: chrome?.header?.page ? { id: chrome.header.page.id, title: chrome.header.page.title, slug: chrome.header.page.slug } : null,
        footer: chrome?.footer?.page ? { id: chrome.footer.page.id, title: chrome.footer.page.title, slug: chrome.footer.page.slug } : null,
      }))
    }
    // ========================= End Phase 9 API ============================

    // ==========================================================================
    // Live Home · Real Homepage In-Place Editing (content-override system).
    // These endpoints power the /admin/site-builder/live-home editor.  They
    // NEVER touch route.js, shop, orders, stripe, easypost, email, inventory
    // or custom-designer flows — this is a strict additive read/write layer
    // against `homepage_overrides` (see /app/lib/homepage/overrides.js).
    // ==========================================================================

    if (route === '/admin/homepage/overrides' && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const url = new URL(request.url)
      const mode = url.searchParams.get('mode') === 'draft' ? 'draft' : 'published'
      const out = await homepageOverrides.getOverrides({ mode })
      return handleCORS(NextResponse.json(out))
    }
    if (route === '/admin/homepage/overrides' && method === 'PATCH') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const b = await request.json()
        const out = await homepageOverrides.patchDraft(b?.patch || {}, getAdminUser().u)
        return handleCORS(NextResponse.json(out))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    if (route === '/admin/homepage/overrides/publish' && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const out = await homepageOverrides.publishDraft(getAdminUser().u)
      return handleCORS(NextResponse.json(out))
    }
    if (route === '/admin/homepage/overrides/reset' && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const out = await homepageOverrides.resetDraftToPublished()
      return handleCORS(NextResponse.json(out))
    }
    if (route === '/admin/homepage/overrides/restore-original' && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      const out = await homepageOverrides.restoreOriginal(getAdminUser().u)
      return handleCORS(NextResponse.json(out))
    }
    if (route === '/admin/homepage/overrides/snapshots' && method === 'GET') {
      const g = builderGuard(); if (g) return handleCORS(g)
      return handleCORS(NextResponse.json({ snapshots: await homepageOverrides.listSnapshots() }))
    }
    const snapshotRestoreMatch = route.match(/^\/admin\/homepage\/overrides\/snapshots\/(\d+)\/restore$/)
    if (snapshotRestoreMatch && method === 'POST') {
      const g = builderGuard(); if (g) return handleCORS(g)
      try {
        const out = await homepageOverrides.restoreSnapshot(parseInt(snapshotRestoreMatch[1], 10))
        return handleCORS(NextResponse.json(out))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: String(e?.message || e) }, { status: 400 }))
      }
    }
    // ========================= End Live Home API ============================



    if (route === '/admin/stats' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      // Use aggregation instead of loading all orders into memory.
      // Paid Revenue MUST remain counted once a payment has been received,
      // regardless of subsequent fulfillment status changes (in_production,
      // shipped, delivered, completed…). We therefore treat an order as
      // "paid revenue" if ANY of these hold and the order has NOT been
      // refunded / cancelled:
      //   • paymentStatus === 'paid'
      //   • paidAt is set (Stripe/quote/mockup pay flows set this)
      //   • legacy: status === 'paid' (older orders without paymentStatus)
      const [stats] = await db.collection('orders').aggregate([
        { $group: {
          _id: null,
          ordersCount: { $sum: 1 },
          revPaid: { $sum: { $cond: [
            { $and: [
              { $or: [
                { $eq: ['$paymentStatus', 'paid'] },
                { $ne: [{ $ifNull: ['$paidAt', null] }, null] },
                { $eq: ['$status', 'paid'] },
              ] },
              { $ne: ['$paymentStatus', 'refunded'] },
              { $ne: ['$status', 'refunded'] },
              { $ne: ['$status', 'cancelled'] },
            ] },
            { $ifNull: ['$totals.total', 0] },
            0,
          ] } },
        } }
      ]).toArray()
      const designs = await db.collection('designs').countDocuments()
      return handleCORS(NextResponse.json({
        ordersCount: stats?.ordersCount || 0,
        revPaid: +(stats?.revPaid || 0).toFixed(2),
        designsCount: designs,
      }))
    }

    // Orders update status
    const ordMatch = route.match(/^\/admin\/orders\/([\w-]+)$/)
    if (ordMatch && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const o = await db.collection('orders').findOne({ id: ordMatch[1] })
      if (!o) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      const { _id, ...clean } = o
      return handleCORS(NextResponse.json(clean))
    }
    if (ordMatch && method === 'PUT') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const id = ordMatch[1]
      const body = await request.json()
      const upd = {}
      const cur = await db.collection('orders').findOne({ id })
      if (body.status) upd.status = body.status
      if (body.paymentStatus !== undefined) upd.paymentStatus = body.paymentStatus
      if (body.internalNotes !== undefined) upd.internalNotes = body.internalNotes
      if (body.trackingNumber !== undefined) upd.trackingNumber = body.trackingNumber
      // Whenever an order is marked as 'paid' (either via status='paid' or
      // paymentStatus='paid'), persist paymentStatus + paidAt so subsequent
      // fulfillment status changes (in_production, shipped, delivered…)
      // do NOT clear the paid-revenue signal on the dashboard.
      if (body.status === 'paid' || body.paymentStatus === 'paid') {
        upd.paymentStatus = 'paid'
        if (!cur?.paidAt) upd.paidAt = new Date().toISOString()
      }
      // Legacy back-fill: if this order was previously paid (status was 'paid')
      // and the admin is now moving it to a fulfillment status, ensure the
      // paymentStatus/paidAt fields are set so Paid Revenue keeps counting it.
      if (cur?.status === 'paid' && body.status && body.status !== 'paid'
          && body.status !== 'refunded' && body.status !== 'cancelled'
          && !cur?.paymentStatus) {
        upd.paymentStatus = 'paid'
        if (!cur?.paidAt) upd.paidAt = new Date().toISOString()
      }
      // Refunds explicitly override paymentStatus.
      if (body.status === 'refunded' || body.paymentStatus === 'refunded') {
        upd.paymentStatus = 'refunded'
        upd.refundedAt = upd.refundedAt || new Date().toISOString()
      }
      upd.updatedAt = new Date().toISOString()
      const r = await db.collection('orders').updateOne({ id }, { $set: upd })
      if (r.matchedCount === 0) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      // Auto-send a branded status email when the admin sets a customer-facing status (item 12).
      if (body.status) {
        const order = await db.collection('orders').findOne({ id })
        if (body.notifyCustomer !== false) {
          const labelMap = { paid:'Payment received', in_production:'Your order is in production', ready_for_pickup:'Ready for pickup', shipped:'Your order has shipped', delivered:'Delivered', picked_up:'Thanks for picking up your order', cancelled:'Order cancelled' }
          const label = labelMap[body.status] || `Order update: ${body.status}`
          if (order && labelMap[body.status]) {
            sendOrderStatusEmail({ order, statusLabel: label, note: body.customerNote || body.internalNotes || '' }).catch(() => {})
          }
        }
        // Phase 9: Review request fires only when the order actually reaches a
        // review-eligible status (delivered / picked_up / shipped / completed).
        if (order && ['delivered', 'picked_up', 'shipped', 'completed'].includes(body.status)) {
          triggerReviewRequest({ ...order, status: body.status }, 'admin_status_update').catch(() => {})
        }
        // Phase 5B — restore variant inventory on cancel/refund (idempotent)
        if (order && (body.status === 'cancelled' || body.paymentStatus === 'refunded' || body.status === 'refunded')) {
          restoreInventoryForOrder(order, body.status === 'refunded' ? 'refunded' : 'cancelled').catch(() => {})
        }
      }
      return handleCORS(NextResponse.json({ ok: true, ...upd }))
    }

    // Admin: hard-delete a single order. Confirmed on the frontend before calling.
    // Related shipping/label docs are also cleaned up. Coupons that were
    // consumed by the order remain marked as used (accounting integrity).
    if (ordMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const id = ordMatch[1]
      const order = await db.collection('orders').findOne({ id })
      if (!order) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      await db.collection('orders').deleteOne({ id })
      try { await db.collection('shipping_labels').deleteMany({ orderId: id }) } catch {}
      try { await db.collection('review_requests').deleteMany({ orderId: id }) } catch {}
      return handleCORS(NextResponse.json({ ok: true, deleted: { orderCode: order.code || id } }))
    }


    // Item 7 · Admin uploads a file (print-ready, invoice, proof, etc.) to an order.
    // Accepts { dataUrl, filename } — pushes into order.adminAttachments[].
    const ordAttachMatch = route.match(/^\/admin\/orders\/([\w-]+)\/attachments$/)
    if (ordAttachMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const orderId = ordAttachMatch[1]
      const order = await db.collection('orders').findOne({ id: orderId })
      if (!order) return handleCORS(NextResponse.json({ error: 'Order not found' }, { status: 404 }))
      const body = await request.json().catch(() => ({}))
      const dataUrl = String(body.dataUrl || '')
      const filename = String(body.filename || 'file').slice(0, 200)
      if (!dataUrl.startsWith('data:')) return handleCORS(NextResponse.json({ error: 'Invalid file data.' }, { status: 400 }))
      if (dataUrl.length > 100 * 1024 * 1024 * 1.4) return handleCORS(NextResponse.json({ error: 'File too large (max 100MB).' }, { status: 400 }))
      if (!process.env.CLOUDINARY_CLOUD_NAME) return handleCORS(NextResponse.json({ error: 'Cloudinary is not configured.' }, { status: 500 }))
      try {
        const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80)
        const res = await cloudinary.uploader.upload(dataUrl, {
          folder: `nomadz-gear/order-attachments/${order.code || orderId}`,
          resource_type: 'auto',
          use_filename: true,
          unique_filename: true,
          public_id: safeName.replace(/\.[a-zA-Z0-9]+$/, ''),
        })
        const attachment = {
          id: uuidv4(),
          url: res.secure_url,
          publicId: res.public_id,
          resourceType: res.resource_type,
          format: res.format,
          bytes: res.bytes,
          filename,
          uploadedAt: new Date().toISOString(),
          uploadedBy: 'admin',
        }
        await db.collection('orders').updateOne(
          { id: orderId },
          { $push: { adminAttachments: attachment }, $set: { updatedAt: new Date().toISOString() } }
        )
        return handleCORS(NextResponse.json({ ok: true, attachment }))
      } catch (e) {
        console.error('Order attachment upload failed', e)
        return handleCORS(NextResponse.json({ error: 'Upload failed. ' + (e?.message || '') }, { status: 500 }))
      }
    }

    // Item 7 · Delete an admin attachment from an order (also removes from Cloudinary).
    const ordAttachDelMatch = route.match(/^\/admin\/orders\/([\w-]+)\/attachments\/([\w-]+)$/)
    if (ordAttachDelMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const [ , orderId, attId ] = ordAttachDelMatch
      const order = await db.collection('orders').findOne({ id: orderId })
      if (!order) return handleCORS(NextResponse.json({ error: 'Order not found' }, { status: 404 }))
      const target = (order.adminAttachments || []).find(a => a.id === attId)
      if (target?.publicId) {
        try { await cloudinary.uploader.destroy(target.publicId, { resource_type: target.resourceType || 'image', invalidate: true }) } catch (_) {}
      }
      await db.collection('orders').updateOne(
        { id: orderId },
        { $pull: { adminAttachments: { id: attId } }, $set: { updatedAt: new Date().toISOString() } }
      )
      return handleCORS(NextResponse.json({ ok: true }))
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

    // Detect the customer's US state from their IP so the checkout page can
    // pre-fill a tax jurisdiction (used for local-pickup orders where we
    // don't collect a shipping address). Falls back to null when detection
    // fails — the UI then asks the customer to pick their state manually.
    if (route === '/geo/state' && method === 'GET') {
      try {
        // Prefer edge headers when available (Cloudflare, Vercel, etc.).
        const hdrs = request.headers
        const cfCountry = hdrs.get('cf-ipcountry')
        const cfRegion = hdrs.get('cf-region-code') || hdrs.get('cf-region')
        const cfCity = hdrs.get('cf-ipcity')
        const cfPostal = hdrs.get('cf-postal-code')
        if (cfRegion && (!cfCountry || cfCountry === 'US')) {
          return handleCORS(NextResponse.json({ ok: true, source: 'cf', country: cfCountry || 'US', state: cfRegion, city: cfCity || null, postal: cfPostal || null }))
        }
        // Vercel-style headers
        const vCountry = hdrs.get('x-vercel-ip-country')
        const vRegion = hdrs.get('x-vercel-ip-country-region')
        const vCity = hdrs.get('x-vercel-ip-city')
        if (vRegion && (!vCountry || vCountry === 'US')) {
          return handleCORS(NextResponse.json({ ok: true, source: 'vercel', country: vCountry || 'US', state: vRegion, city: vCity ? decodeURIComponent(vCity) : null, postal: null }))
        }
        // Fallback: derive the client IP and call a free IP-geo service.
        const fwd = hdrs.get('x-forwarded-for') || hdrs.get('x-real-ip') || ''
        const ip = fwd.split(',')[0].trim()
        if (!ip || ip === '::1' || ip.startsWith('127.') || ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('172.')) {
          return handleCORS(NextResponse.json({ ok: false, reason: 'local_ip' }))
        }
        try {
          const r = await fetch(`https://ipapi.co/${ip}/json/`, { headers: { 'User-Agent': 'nomadzgear.com' } })
          if (r.ok) {
            const g = await r.json()
            return handleCORS(NextResponse.json({
              ok: !!g.region_code,
              source: 'ipapi',
              country: g.country_code || null,
              state: g.region_code || null,
              city: g.city || null,
              postal: g.postal || null,
            }))
          }
        } catch (_) {}
        return handleCORS(NextResponse.json({ ok: false, reason: 'lookup_failed' }))
      } catch (e) {
        return handleCORS(NextResponse.json({ ok: false, reason: 'error' }))
      }
    }

    // Item 12 · Transfer & Gang Sheet pricing manager
    // ------------------------------------------------
    // Public read — the /transfers page hydrates size list + tiers from here.
    if (route === '/transfer-pricing' && method === 'GET') {
      const cfg = await getTransferPricingConfig()
      return handleCORS(NextResponse.json({ transfers: cfg.transfers, gangSheets: cfg.gangSheets }))
    }
    // Admin read.
    if (route === '/admin/transfer-pricing' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const cfg = await getTransferPricingConfig()
      return handleCORS(NextResponse.json({ transfers: cfg.transfers, gangSheets: cfg.gangSheets }))
    }
    // Admin update — overwrites the single doc. Validates shape defensively.
    if (route === '/admin/transfer-pricing' && method === 'PUT') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const rawTransfers = Array.isArray(body.transfers) ? body.transfers : []
      const rawSheets = Array.isArray(body.gangSheets) ? body.gangSheets : []
      const transfers = rawTransfers.map(t => {
        const id = String(t.id || '').trim().slice(0, 60)
        if (!id) return null
        const tiers = {}
        for (const [k, v] of Object.entries(t.tiers || {})) {
          const kn = Number(k), vn = Number(v)
          if (Number.isFinite(kn) && kn > 0 && Number.isFinite(vn) && vn >= 0) tiers[kn] = +vn.toFixed(2)
        }
        return {
          id,
          label: String(t.label || '').slice(0, 120),
          dims: Array.isArray(t.dims) && t.dims.length === 2 ? [Number(t.dims[0]) || 0, Number(t.dims[1]) || 0] : [0, 0],
          tiers,
        }
      }).filter(Boolean)
      const gangSheets = rawSheets.map(s => {
        const id = String(s.id || '').trim().slice(0, 60)
        if (!id) return null
        return {
          id,
          label: String(s.label || '').slice(0, 120),
          dims: Array.isArray(s.dims) && s.dims.length === 2 ? [Number(s.dims[0]) || 0, Number(s.dims[1]) || 0] : [0, 0],
          price: +Math.max(0, Number(s.price) || 0).toFixed(2),
        }
      }).filter(Boolean)
      if (transfers.length === 0 && gangSheets.length === 0) return handleCORS(NextResponse.json({ error: 'At least one transfer or gang sheet is required' }, { status: 400 }))
      await db.collection('transfer_pricing').updateOne(
        { id: 'main' },
        { $set: { id: 'main', transfers, gangSheets, updatedAt: new Date().toISOString(), updatedBy: getAdminUser()?.username || 'admin' } },
        { upsert: true }
      )
      return handleCORS(NextResponse.json({ ok: true, transfers, gangSheets }))
    }
    // Admin reset — restore hardcoded defaults from /lib/transfers.js
    if (route === '/admin/transfer-pricing/reset' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      await db.collection('transfer_pricing').deleteOne({ id: 'main' })
      return handleCORS(NextResponse.json({ ok: true, transfers: TRANSFER_SIZES, gangSheets: GANG_SHEETS }))
    }

    // ----- Public chat with Gemini AI -----
    if (route === '/chat' && method === 'POST') {
      const { sessionId, message, image, customerEmail, customerName } = await request.json()
      if (!sessionId) return handleCORS(NextResponse.json({ error: 'sessionId required' }, { status: 400 }))
      if (!message && !image) return handleCORS(NextResponse.json({ error: 'message or image required' }, { status: 400 }))

      // Prefer logged-in customer email/name, else fall back to fields provided
      const authed = getCustomer()
      const finalEmail = (authed?.email || customerEmail || '').toLowerCase().trim() || null
      const finalName = authed?.name || customerName || null

      // Load / create conversation.
      // Groups conversations by customer email — if the same person submits the contact
      // form again (fresh browser session / different device), reuse their existing
      // conversation instead of piling up disconnected threads in the admin inbox.
      let convo = await db.collection('conversations').findOne({ sessionId })
      if (!convo && finalEmail) {
        // Prefer the customer&apos;s most recent conversation (any status).
        const existing = await db.collection('conversations')
          .find({ customerEmail: finalEmail })
          .sort({ lastAt: -1, createdAt: -1 })
          .limit(1)
          .toArray()
        if (existing.length > 0) convo = existing[0]
      }
      if (!convo) {
        convo = {
          id: uuidv4(), sessionId, messages: [],
          customerId: authed?.cid || null,
          customerEmail: finalEmail,
          customerName: finalName,
          createdAt: new Date().toISOString(), status: 'ai', unreadForAdmin: 0
        }
        await db.collection('conversations').insertOne(convo)
      } else if ((finalEmail && !convo.customerEmail) || (finalName && !convo.customerName) || (authed?.cid && !convo.customerId)) {
        // Backfill contact info as it becomes available
        const patch = {}
        if (finalEmail && !convo.customerEmail) patch.customerEmail = finalEmail
        if (finalName && !convo.customerName) patch.customerName = finalName
        if (authed?.cid && !convo.customerId) patch.customerId = authed.cid
        if (Object.keys(patch).length) await db.collection('conversations').updateOne({ sessionId: convo.sessionId }, { $set: patch })
      }
      // Always operate on the resolved sessionId — this way the browser can keep its own
      // sid and we still write everything into the customer&apos;s canonical conversation.
      const resolvedSid = convo.sessionId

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
        { sessionId: resolvedSid },
        { $push: { messages: { $each: [userMsg, botMsg] } }, $inc: { unreadForAdmin: 1 }, $set: { lastAt: new Date().toISOString() } }
      )
      return handleCORS(NextResponse.json({ reply, aiError, sessionId: resolvedSid }))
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

    // Admin reply as human — ALSO sends an email if customer email known.
    // This path shares the SAME threading logic as /admin/threads/:email so a reply from
    // either surface lands in the same Gmail/Outlook/Apple Mail conversation, and both
    // surfaces show the same message history via `email_messages`.
    const convReplyMatch = route.match(/^\/admin\/conversations\/([\w-]+)\/reply$/)
    if (convReplyMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const sid = convReplyMatch[1]
      const { content, sendEmailToo = true } = await request.json()
      if (!content?.trim()) return handleCORS(NextResponse.json({ error: 'content required' }, { status: 400 }))
      const msg = { role: 'assistant', content: content.trim(), ts: new Date().toISOString(), fromHuman: true }
      const convo = await db.collection('conversations').findOne({ sessionId: sid })
      const setPatch = { status: 'human', lastAt: new Date().toISOString(), unreadForAdmin: 0 }
      let emailInfo = null
      const recipient = convo?.customerEmail ? String(convo.customerEmail).toLowerCase() : null
      if (sendEmailToo && recipient) {
        // ---- Same threading lookup used by /admin/threads/:email reply ----
        const [lastInbound, lastOutbound] = await Promise.all([
          db.collection('email_messages').findOne({ threadEmail: recipient, direction: 'inbound' }, { sort: { sentAt: -1 } }),
          db.collection('email_messages').findOne({ threadEmail: recipient, direction: 'outbound' }, { sort: { sentAt: -1 } }),
        ])
        const lastForSubject = lastInbound && (!lastOutbound || new Date(lastInbound.sentAt) > new Date(lastOutbound.sentAt)) ? lastInbound : (lastOutbound || lastInbound)
        const rawSubject = lastForSubject?.subject || `your Nomadz Gear inquiry`
        const subject = /^re:/i.test(rawSubject) ? rawSubject : `Re: ${rawSubject}`
        // Chain against the most recent inbound (or last known) message so Gmail groups correctly
        const chainSource = lastInbound || lastForSubject
        const inReplyTo = chainSource?.imap?.messageId || chainSource?.outMessageId || null
        const referencesArr = []
        if (chainSource?.imap?.references) referencesArr.push(...String(chainSource.imap.references).split(/\s+/))
        if (chainSource?.imap?.messageId) referencesArr.push(chainSource.imap.messageId)
        if (chainSource?.outMessageId && !referencesArr.includes(chainSource.outMessageId)) referencesArr.push(chainSource.outMessageId)

        const lastUserMsg = [...(convo?.messages || [])].reverse().find(m => m.role === 'user')
        const originalMessage = lastUserMsg?.content || ''
        const r = await sendCustomerReply({
          to: recipient,
          customerName: convo?.customerName || null,
          replyText: content.trim(),
          originalMessage,
          subject,
          inReplyTo,
          references: referencesArr.length ? referencesArr : null,
        })
        emailInfo = r
        msg.emailSent = !!r.ok
        if (!r.ok) msg.emailError = r.error

        // Mirror this reply into `email_messages` so it also shows up under Threads Inbox
        // for the same customer — one canonical timeline across both surfaces.
        try {
          await db.collection('email_messages').insertOne({
            id: uuidv4(),
            threadEmail: recipient,
            direction: 'outbound',
            subject,
            body: content.trim(),
            html: null,
            attachments: [],
            sentAt: new Date().toISOString(),
            by: 'admin',
            channel: 'email',
            source: 'conversations',
            conversationSessionId: sid,
            deliveryStatus: r.ok ? 'sent' : 'failed',
            deliveryError: r.ok ? null : r.error,
            outMessageId: r.ok ? r.messageId : null,
            inReplyTo,
            references: referencesArr,
          })
        } catch {}
      }
      await db.collection('conversations').updateOne(
        { sessionId: sid },
        { $push: { messages: msg }, $set: setPatch }
      )
      return handleCORS(NextResponse.json({ ok: true, email: emailInfo }))
    }

    // Admin set/update customer contact on a conversation
    const convContactMatch = route.match(/^\/admin\/conversations\/([\w-]+)\/contact$/)
    if (convContactMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const sid = convContactMatch[1]
      const { email, name } = await request.json()
      const patch = {}
      if (email !== undefined) patch.customerEmail = String(email || '').trim().toLowerCase() || null
      if (name !== undefined) patch.customerName = String(name || '').trim() || null
      if (!Object.keys(patch).length) return handleCORS(NextResponse.json({ error: 'nothing to update' }, { status: 400 }))
      await db.collection('conversations').updateOne({ sessionId: sid }, { $set: patch })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // Generic email send by admin (used by order details "Email customer")
    if (route === '/admin/email/send' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const { to, subject, body, orderCode } = await request.json()
      if (!to || !subject || !body) return handleCORS(NextResponse.json({ error: 'to, subject and body are required' }, { status: 400 }))
      const html = wrapHtmlEmail({ subject, bodyHtml: textToHtml(body) + (orderCode ? `<p style="margin-top:14px;font-size:12px;color:#888;">Reference: ${orderCode}</p>` : '') })
      const r = await sendEmail({ to, subject, html, meta: { emailType: 'admin_manual', orderCode: orderCode || null } })
      return handleCORS(NextResponse.json(r, { status: r.ok ? 200 : (r.skipped ? 200 : 500) }))
    }

    // Phase 9 · SMTP health check + full email diagnostics (admin only)
    if (route === '/admin/email/health' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const health = await smtpHealth()
      const mode = String(process.env.EMAIL_DELIVERY_MODE || 'live').toLowerCase()
      const from = process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER || null
      const smtpHost = process.env.SMTP_HOST || null
      const smtpPort = Number(process.env.SMTP_PORT || 0) || null
      const smtpSecure = String(process.env.SMTP_SECURE || 'true') === 'true'
      const imapConfigured = !!(process.env.IMAP_HOST && process.env.IMAP_USER && process.env.IMAP_PASS)
      const lastSent = await db.collection('email_delivery_log').find({ status: 'sent' }).sort({ createdAt: -1 }).limit(1).toArray()
      const lastFailed = await db.collection('email_delivery_log').find({ status: 'failed' }).sort({ createdAt: -1 }).limit(1).toArray()
      const lastSkipped = await db.collection('email_delivery_log').find({ status: 'skipped' }).sort({ createdAt: -1 }).limit(1).toArray()
      return handleCORS(NextResponse.json({
        smtpConfigured: !!(smtpHost && from),
        smtpAuthenticated: !!health?.ok,
        smtpError: health?.ok ? null : (health?.error || null),
        smtpHost, smtpPort, smtpSecure,
        fromAddress: from,
        replyTo: process.env.SMTP_FROM_EMAIL || from,
        deliveryMode: mode,
        imapConfigured,
        lastSent: lastSent[0] ? { at: lastSent[0].createdAt, recipient: lastSent[0].recipient, subject: lastSent[0].subject } : null,
        lastFailed: lastFailed[0] ? { at: lastFailed[0].createdAt, recipient: lastFailed[0].recipient, subject: lastFailed[0].subject, errorCode: lastFailed[0].errorCode, errorMessage: lastFailed[0].errorMessage } : null,
        lastSkipped: lastSkipped[0] ? { at: lastSkipped[0].createdAt, recipient: lastSkipped[0].recipient, reason: lastSkipped[0].reason } : null,
      }))
    }

    // Phase 9 · Email delivery log (admin only)
    if (route === '/admin/email/log' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const url = new URL(request.url)
      const status = url.searchParams.get('status') || null
      const emailType = url.searchParams.get('emailType') || null
      const recipient = url.searchParams.get('recipient') || null
      const orderCode = url.searchParams.get('orderCode') || null
      const limit = Math.min(500, parseInt(url.searchParams.get('limit') || '100'))
      const q = {}
      if (status) q.status = status
      if (emailType) q.emailType = emailType
      if (recipient) q.recipient = { $regex: recipient.toLowerCase(), $options: 'i' }
      if (orderCode) q.orderCode = orderCode
      const rows = await db.collection('email_delivery_log').find(q).sort({ createdAt: -1 }).limit(limit).toArray()
      const counts = await db.collection('email_delivery_log').aggregate([
        { $group: { _id: '$status', n: { $sum: 1 } } }
      ]).toArray()
      const summary = Object.fromEntries(counts.map(c => [c._id, c.n]))
      return handleCORS(NextResponse.json({
        rows: rows.map(({ _id, ...r }) => r),
        summary,
      }))
    }

    // Phase 9 · Recipient classifier (admin only) — lets admin quickly test whether an
    // address would be delivered or blocked before hitting Send.
    if (route === '/admin/email/classify' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const { to } = await request.json()
      const { classifyRecipient } = await import('@/lib/email-guard')
      return handleCORS(NextResponse.json(classifyRecipient(to)))
    }

    // ============================================================================
    // Phase 9 · Email Templates (admin CRUD)
    // ============================================================================
    // Templates are stored in email_templates and can be picked in the Compose UI.
    // System templates (order confirmation, tracking, review request) have builtin
    // fallbacks — admin editing of any template stores an override document.
    if (route === '/admin/email/templates' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const rows = await db.collection('email_templates').find({}).sort({ key: 1 }).toArray()
      // Seed defaults on first read so admin sees them immediately.
      const seeds = [
        { key: 'order_confirmation',   name: 'Order Confirmation',      subject: 'Order {{orderCode}} received — thanks!',   body: '<p>Hi {{customerFirstName}},</p><p>Thanks for your order <b>{{orderCode}}</b> ({{orderTotal}}). We\'ll email you again as soon as it ships.</p>' , system: true },
        { key: 'manual_payment',       name: 'Manual Payment Instructions', subject: 'Payment instructions for {{orderCode}}', body: '<p>Hi {{customerFirstName}},</p><p>Please send {{orderTotal}} to complete order <b>{{orderCode}}</b>.</p>' , system: true },
        { key: 'payment_received',     name: 'Payment Received',        subject: 'Payment received for {{orderCode}}',        body: '<p>Hi {{customerFirstName}},</p><p>Payment received for <b>{{orderCode}}</b>. We\'re getting started right away.</p>', system: true },
        { key: 'in_production',        name: 'In Production',           subject: 'Your order {{orderCode}} is in production',  body: '<p>Hi {{customerFirstName}},</p><p>Your order <b>{{orderCode}}</b> is being made right now.</p>', system: true },
        { key: 'ready_for_pickup',     name: 'Ready for Pickup',        subject: '{{orderCode}} is ready for pickup',          body: '<p>Hi {{customerFirstName}},</p><p>Your order <b>{{orderCode}}</b> is ready. {{pickupInstructions}}</p>', system: true },
        { key: 'shipped',              name: 'Shipped',                 subject: 'Your Nomadz Gear order has shipped',         body: '<p>Hi {{customerFirstName}},</p><p>Your order <b>{{orderCode}}</b> shipped. Tracking: {{trackingNumber}} — {{trackingUrl}}</p>', system: true },
        { key: 'delivered',            name: 'Delivered',               subject: 'Your Nomadz Gear order has arrived',         body: '<p>Hi {{customerFirstName}},</p><p>Order <b>{{orderCode}}</b> is delivered — enjoy!</p>', system: true },
        { key: 'picked_up',            name: 'Picked Up',               subject: 'Thanks for picking up {{orderCode}}',        body: '<p>Hi {{customerFirstName}},</p><p>Thanks for picking up <b>{{orderCode}}</b>!</p>', system: true },
        { key: 'review_request',       name: 'Review Request',          subject: 'How was your Nomadz Gear order?',            body: '<p>Hi {{customerFirstName}},</p><p>Would you take 20 seconds to leave a review for <b>{{orderCode}}</b>? {{reviewUrl}}</p>', system: true },
        { key: 'refund',               name: 'Refund Issued',           subject: 'Refund for {{orderCode}}',                   body: '<p>Hi {{customerFirstName}},</p><p>A refund for <b>{{orderCode}}</b> has been issued.</p>', system: true },
        { key: 'thank_you',            name: 'Thank You',               subject: 'Thanks from Nomadz Gear',                    body: '<p>Hi {{customerFirstName}},</p><p>Thank you — we appreciate you.</p>', system: true },
        { key: 'general_reply',        name: 'General Reply',           subject: 'Re: {{orderCode}}',                          body: '<p>Hi {{customerFirstName}},</p><p></p>', system: true },
        { key: 'message_blast',        name: 'Message Blast',           subject: 'A note from Nomadz Gear',                    body: '<p>Hi there,</p><p></p>', system: true },
      ]
      const existingKeys = new Set(rows.map(r => r.key))
      const seedsToAdd = seeds.filter(s => !existingKeys.has(s.key)).map(s => ({ id: uuidv4(), ...s, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }))
      if (seedsToAdd.length) await db.collection('email_templates').insertMany(seedsToAdd)
      const all = await db.collection('email_templates').find({}).sort({ system: -1, name: 1 }).toArray()
      return handleCORS(NextResponse.json({ templates: all.map(({ _id, ...t }) => t), allowedVariables: ['{{customerFirstName}}','{{orderCode}}','{{orderTotal}}','{{trackingNumber}}','{{trackingUrl}}','{{reviewUrl}}','{{pickupInstructions}}','{{customerEmail}}','{{customerName}}'] }))
    }
    if (route === '/admin/email/templates' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const b = await request.json()
      if (!b.name || !b.subject) return handleCORS(NextResponse.json({ error: 'Name and subject are required' }, { status: 400 }))
      const doc = {
        id: uuidv4(),
        key: b.key || `custom_${Date.now()}`,
        name: String(b.name).trim(),
        subject: String(b.subject).trim(),
        body: String(b.body || ''),
        system: false,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      }
      await db.collection('email_templates').insertOne(doc)
      const { _id, ...clean } = doc
      return handleCORS(NextResponse.json(clean))
    }
    const templateIdMatch = route.match(/^\/admin\/email\/templates\/([\w-]+)$/)
    if (templateIdMatch && method === 'PUT') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const b = await request.json()
      const patch = { updatedAt: new Date().toISOString() }
      for (const f of ['name','subject','body']) if (b[f] !== undefined) patch[f] = String(b[f])
      await db.collection('email_templates').updateOne({ id: templateIdMatch[1] }, { $set: patch })
      return handleCORS(NextResponse.json({ ok: true }))
    }
    if (templateIdMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const t = await db.collection('email_templates').findOne({ id: templateIdMatch[1] })
      if (t?.system) return handleCORS(NextResponse.json({ error: 'System templates cannot be deleted (only edited).' }, { status: 400 }))
      await db.collection('email_templates').deleteOne({ id: templateIdMatch[1] })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // ============================================================================
    // Phase 9 · Compose Drafts (admin CRUD)
    // ============================================================================
    if (route === '/admin/email/drafts' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const rows = await db.collection('email_drafts').find({}).sort({ updatedAt: -1 }).limit(100).toArray()
      return handleCORS(NextResponse.json({ drafts: rows.map(({ _id, ...r }) => r) }))
    }
    if (route === '/admin/email/drafts' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const b = await request.json()
      const now = new Date().toISOString()
      if (b.id) {
        await db.collection('email_drafts').updateOne({ id: b.id }, { $set: { to: b.to || '', subject: b.subject || '', body: b.body || '', orderCode: b.orderCode || null, templateKey: b.templateKey || null, updatedAt: now } })
        return handleCORS(NextResponse.json({ ok: true, id: b.id }))
      }
      const doc = { id: uuidv4(), to: b.to || '', subject: b.subject || '', body: b.body || '', orderCode: b.orderCode || null, templateKey: b.templateKey || null, createdAt: now, updatedAt: now, createdBy: getAdminUser()?.username || null }
      await db.collection('email_drafts').insertOne(doc)
      return handleCORS(NextResponse.json({ ok: true, id: doc.id }))
    }
    const draftIdMatch = route.match(/^\/admin\/email\/drafts\/([\w-]+)$/)
    if (draftIdMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      await db.collection('email_drafts').deleteOne({ id: draftIdMatch[1] })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // ============================================================================
    // Phase 9 · Message Blast — audits existing /admin/notifications broadcast and
    // adds unsubscribe filter, marketing consent filter, batching (10 at a time),
    // stop-on-rejection safety, and skipped-recipient count.
    // ============================================================================
    if (route === '/admin/messages/blast' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const b = await request.json()
      const subject = String(b.subject || '').trim()
      const bodyHtml = String(b.body || '').trim()
      if (!subject || !bodyHtml) return handleCORS(NextResponse.json({ error: 'Subject and body are required' }, { status: 400 }))
      const segment = String(b.segment || 'subscribed') // subscribed | orders | selected
      const explicitIds = Array.isArray(b.customerIds) ? b.customerIds : []

      // Build recipient list.  Never automatically opt in past customers.
      let rawRecipients = []
      if (segment === 'selected' && explicitIds.length) {
        rawRecipients = await db.collection('customers').find({ id: { $in: explicitIds } }).toArray()
      } else if (segment === 'orders') {
        // Customers who have completed at least one paid order.
        const paid = await db.collection('orders').aggregate([
          { $match: { status: 'paid' } },
          { $group: { _id: '$customerId' } },
        ]).toArray()
        const ids = paid.map(x => x._id).filter(Boolean)
        rawRecipients = await db.collection('customers').find({ id: { $in: ids } }).toArray()
      } else {
        // Default: customers marked marketingConsent=true (explicit opt-in).
        rawRecipients = await db.collection('customers').find({ marketingConsent: true }).toArray()
      }

      // Load the unsubscribe list once.
      const unsubs = await db.collection('email_unsubscribes').find({}).toArray()
      const unsubSet = new Set(unsubs.map(u => String(u.email || '').toLowerCase()))

      const { classifyRecipient } = await import('@/lib/email-guard')
      const seen = new Set()
      const queue = []
      const skipped = []
      for (const r of rawRecipients) {
        const email = String(r.email || '').toLowerCase()
        if (!email)                     { skipped.push({ id: r.id, email: r.email, reason: 'no_email' }); continue }
        if (seen.has(email))            { continue } // dedupe silently
        seen.add(email)
        if (unsubSet.has(email))        { skipped.push({ id: r.id, email, reason: 'unsubscribed' }); continue }
        const cls = classifyRecipient(email)
        if (!cls.allowed)               { skipped.push({ id: r.id, email, reason: cls.reason }); continue }
        queue.push({ id: r.id, email, name: r.name || '' })
      }

      const base = (process.env.NEXT_PUBLIC_BASE_URL || '').replace(/\/$/, '')
      let sent = 0, failed = 0, stopped = false
      const errors = []
      // Batch to 10 concurrent then wait to avoid Hostinger throttle.
      const batchSize = 10
      const delayMs = 800
      for (let i = 0; i < queue.length && !stopped; i += batchSize) {
        const batch = queue.slice(i, i + batchSize)
        const results = await Promise.allSettled(batch.map(r => {
          // Signed unsubscribe token — one-click, no login.
          const token = signReviewToken({ email: r.email, kind: 'unsubscribe' })
          const unsubUrl = `${base}/unsubscribe?token=${encodeURIComponent(token)}`
          const html = wrapHtmlEmail({
            subject,
            bodyHtml: bodyHtml.replace(/\{\{customerFirstName\}\}/g, escapeHtml(r.name.split(' ')[0] || 'there')).replace(/\{\{customerEmail\}\}/g, r.email) +
                     `<hr style="margin:24px 0;border:none;border-top:1px solid #eee;"/><p style="font-size:11px;color:#888;">You're receiving this because you opted into Nomadz Gear updates. <a href="${unsubUrl}" style="color:#7A1028;">Unsubscribe</a></p>`,
          })
          return sendEmail({ to: r.email, subject, html, headers: { 'List-Unsubscribe': `<${unsubUrl}>` }, meta: { emailType: 'marketing_blast' } })
        }))
        let consecutiveFail = 0
        for (const res of results) {
          if (res.status === 'fulfilled' && res.value?.ok) { sent++; consecutiveFail = 0 }
          else { failed++; consecutiveFail++; if (res.status === 'fulfilled' && res.value?.error) errors.push(res.value.error) }
        }
        // Safety valve: if the whole batch failed, stop before we scorch SMTP.
        if (consecutiveFail === batch.length && batch.length >= 5) { stopped = true; break }
        if (i + batchSize < queue.length) await new Promise(r => setTimeout(r, delayMs))
      }

      await db.collection('message_log').insertOne({
        id: uuidv4(), title: subject, message: bodyHtml, sentAt: new Date().toISOString(),
        target: { segment, count: queue.length },
        emailStats: { sent, failed, skipped: skipped.length, stopped },
        sampleErrors: errors.slice(0, 5),
      })

      return handleCORS(NextResponse.json({ ok: true, sent, failed, skipped: skipped.length, stopped, queued: queue.length, skippedReasons: skipped.slice(0, 20) }))
    }

    // ============================================================================
    // Phase 9 · Unsubscribe flow (public, no auth) + admin list
    // ============================================================================
    // The unsubscribe token is HMAC-signed with the existing review token secret so
    // no raw customer IDs are exposed.
    if (route === '/unsubscribe' && method === 'GET') {
      const url = new URL(request.url)
      const token = url.searchParams.get('token')
      if (!token) return handleCORS(NextResponse.json({ ok: false, error: 'Missing token' }, { status: 400 }))
      const payload = verifyReviewToken(token)
      if (!payload || payload.kind !== 'unsubscribe' || !payload.email) return handleCORS(NextResponse.json({ ok: false, error: 'Invalid or expired unsubscribe link' }, { status: 400 }))
      const email = String(payload.email).toLowerCase()
      await db.collection('email_unsubscribes').updateOne(
        { email },
        { $set: { email, unsubscribedAt: new Date().toISOString() } },
        { upsert: true }
      )
      // Also clear marketingConsent on the customer if present.
      await db.collection('customers').updateOne({ email }, { $set: { marketingConsent: false, marketingConsentClearedAt: new Date().toISOString() } })
      return handleCORS(NextResponse.json({ ok: true, email }))
    }
    if (route === '/admin/email/unsubscribes' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const rows = await db.collection('email_unsubscribes').find({}).sort({ unsubscribedAt: -1 }).limit(500).toArray()
      return handleCORS(NextResponse.json({ unsubscribes: rows.map(({ _id, ...r }) => r) }))
    }

    // Admin: coupons (list + usages)
    if (route === '/admin/coupons' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const coupons = await db.collection('coupons').find({}).toArray()
      const usages = await db.collection('coupon_usages').find({}).sort({ usedAt: -1 }).limit(500).toArray()
      const grants = await db.collection('coupon_grants').find({}).sort({ issuedAt: -1 }).limit(500).toArray()
      return handleCORS(NextResponse.json({
        coupons: coupons.map(({ _id, ...c }) => c),
        usages: usages.map(({ _id, ...u }) => u),
        grants: grants.map(({ _id, ...g }) => g),
        totals: {
          activeCoupons: coupons.filter(c => c.active !== false).length,
          usageCount: usages.length,
          totalDiscount: +usages.reduce((s, u) => s + (u.discountAmount || 0), 0).toFixed(2),
        }
      }))
    }

    // Admin: create a new coupon
    if (route === '/admin/coupons' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json()
      const code = String(body.code || '').trim().toUpperCase()
      const discountPct = Math.max(0.01, Math.min(0.9, Number(body.discountPct || 0)))
      const description = String(body.description || `${Math.round(discountPct*100)}% off`).trim()
      // Default coupons to PUBLIC (guests allowed, unlimited usage) unless caller opts into perCustomer.
      const perCustomer = body.perCustomer === true // default false
      // allowGuests: caller may override, otherwise derive from perCustomer.
      const allowGuests = body.allowGuests !== undefined ? !!body.allowGuests : !perCustomer
      if (!code || !/^[A-Z0-9_-]{3,32}$/.test(code)) return handleCORS(NextResponse.json({ error: 'Code must be 3–32 chars, letters/numbers/-/_' }, { status: 400 }))
      if (!discountPct) return handleCORS(NextResponse.json({ error: 'Discount % must be between 1 and 90' }, { status: 400 }))
      const existing = await db.collection('coupons').findOne({ code })
      if (existing) return handleCORS(NextResponse.json({ error: 'A coupon with this code already exists' }, { status: 409 }))
      const doc = { id: uuidv4(), code, discountPct, description, perCustomer, allowGuests, active: true, createdAt: new Date().toISOString() }
      await db.collection('coupons').insertOne(doc)
      return handleCORS(NextResponse.json({ ok: true, coupon: doc }))
    }

    // Admin: toggle active / delete coupon
    const couponMatch = route.match(/^\/admin\/coupons\/([A-Z0-9_-]+)$/)
    if (couponMatch && method === 'PUT') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const code = couponMatch[1].toUpperCase()
      const body = await request.json()
      const patch = {}
      if (body.active !== undefined) patch.active = !!body.active
      if (body.discountPct !== undefined) patch.discountPct = Math.max(0.01, Math.min(0.9, Number(body.discountPct)))
      if (body.description !== undefined) patch.description = String(body.description || '')
      if (body.perCustomer !== undefined) patch.perCustomer = !!body.perCustomer
      if (body.allowGuests !== undefined) patch.allowGuests = !!body.allowGuests
      if (!Object.keys(patch).length) return handleCORS(NextResponse.json({ error: 'Nothing to update' }, { status: 400 }))
      await db.collection('coupons').updateOne({ code }, { $set: patch })
      return handleCORS(NextResponse.json({ ok: true }))
    }
    if (couponMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const code = couponMatch[1].toUpperCase()
      if (code === 'WELCOME10') return handleCORS(NextResponse.json({ error: 'WELCOME10 is protected. Deactivate it instead.' }, { status: 400 }))
      await db.collection('coupons').deleteOne({ code })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // Admin: grant a coupon to a specific customer + optionally email them
    if (route === '/admin/coupons/grant' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json()
      const code = String(body.code || '').trim().toUpperCase()
      const customerId = String(body.customerId || '')
      const sendEmailToo = body.sendEmail !== false
      const adminNote = String(body.note || '')
      if (!code) return handleCORS(NextResponse.json({ error: 'Coupon code required' }, { status: 400 }))
      if (!customerId) return handleCORS(NextResponse.json({ error: 'Customer id required' }, { status: 400 }))
      const coupon = await db.collection('coupons').findOne({ code })
      if (!coupon) return handleCORS(NextResponse.json({ error: 'Coupon not found' }, { status: 404 }))
      const customer = await db.collection('customers').findOne({ id: customerId })
      if (!customer) return handleCORS(NextResponse.json({ error: 'Customer not found' }, { status: 404 }))

      // Upsert grant so a customer never accumulates duplicates
      await db.collection('coupon_grants').updateOne(
        { code, customerId },
        { $setOnInsert: { id: uuidv4(), code, customerId, customerEmail: customer.email, issuedAt: new Date().toISOString() },
          $set: { used: false, note: adminNote || null } },
        { upsert: true }
      )

      let emailResult = null
      if (sendEmailToo) {
        emailResult = await sendPrivateCouponEmail({
          to: customer.email,
          customerName: customer.name,
          couponCode: code,
          discountPct: coupon.discountPct,
          description: coupon.description,
          adminNote,
        })
      }
      return handleCORS(NextResponse.json({ ok: true, email: emailResult }))
    }

    // Admin: customer list (safe — no passwordHash exposed)
    if (route === '/admin/customers' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const raw = await db.collection('customers').find({}).sort({ createdAt: -1 }).limit(500).toArray()
      const customers = raw.map(({ _id, passwordHash, ...c }) => c)
      const emails = customers.map(c => c.email).filter(Boolean)
      const ids = customers.map(c => c.id).filter(Boolean)
      const orderStats = await db.collection('orders').aggregate([
        { $match: { $or: [{ customerId: { $in: ids } }, { customerEmail: { $in: emails } }] } },
        { $group: { _id: { $ifNull: ['$customerId', '$customerEmail'] }, orders: { $sum: 1 }, lastAt: { $max: '$createdAt' }, totalSpent: { $sum: '$totals.total' } } }
      ]).toArray()
      const stats = Object.fromEntries(orderStats.map(s => [s._id, s]))
      const enriched = customers.map(c => ({
        ...c,
        activity: stats[c.id] || stats[c.email] || { orders: 0, lastAt: null, totalSpent: 0 }
      }))
      return handleCORS(NextResponse.json({ customers: enriched }))
    }

    // Admin: delete a customer (+ their coupon grants / password reset tokens)
    const custDelMatch = route.match(/^\/admin\/customers\/([\w-]+)$/)
    if (custDelMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const id = custDelMatch[1]
      const customer = await db.collection('customers').findOne({ id })
      if (!customer) return handleCORS(NextResponse.json({ error: 'Customer not found' }, { status: 404 }))
      await db.collection('customers').deleteOne({ id })
      await db.collection('coupon_grants').deleteMany({ customerId: id })
      await db.collection('password_resets').deleteMany({ customerId: id })
      // We DO NOT delete their orders — keep them for accounting; just null the customerId.
      await db.collection('orders').updateMany({ customerId: id }, { $set: { customerId: null } })
      return handleCORS(NextResponse.json({ ok: true, deleted: { customer: customer.email } }))
    }

    // Admin: send a password-reset link to a specific customer. Uses the same
    // hashed-token mechanism as /auth/forgot-password so links are time-limited
    // and single-use. Response is safe to show to the admin (does not leak the token).
    const custResetMatch = route.match(/^\/admin\/customers\/([\w-]+)\/send-password-reset$/)
    if (custResetMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const id = custResetMatch[1]
      const customer = await db.collection('customers').findOne({ id })
      if (!customer) return handleCORS(NextResponse.json({ error: 'Customer not found' }, { status: 404 }))
      // Invalidate previous unused tokens for this user (same as public forgot-password flow).
      try { await db.collection('password_resets').updateMany({ customerId: customer.id, used: false }, { $set: { used: true, invalidated: true } }) } catch {}
      const rawToken = crypto.randomBytes(32).toString('base64url')
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex')
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString() // 1 hour
      await db.collection('password_resets').insertOne({
        id: uuidv4(), tokenHash, customerId: customer.id, email: customer.email,
        used: false, expiresAt, createdAt: new Date().toISOString(),
        sentBy: 'admin',
      })
      const base = process.env.NEXT_PUBLIC_BASE_URL || ''
      const link = `${base.replace(/\/$/, '')}/reset-password/${rawToken}`
      // Send it as an email (fire-and-forget so slow SMTP does not stall the admin UI)
      let emailStatus = { sent: false, error: null }
      try {
        const r = await sendPasswordResetEmail({ to: customer.email, customerName: customer.name, resetLink: link })
        emailStatus = r?.ok ? { sent: true, messageId: r.messageId } : { sent: false, error: r?.error || 'unknown' }
      } catch (e) {
        emailStatus = { sent: false, error: e?.message || 'send failed' }
      }
      return handleCORS(NextResponse.json({ ok: true, email: customer.email, expiresAt, emailStatus }))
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
      const u = getCustomer()
      const orderCode = 'NZO-' + Math.random().toString(36).slice(2, 8).toUpperCase()
      const doc = {
        id: uuidv4(), code: orderCode, method: 'custom',
        items, contact, notes: notes || '',
        customerId: u?.cid || null,
        customerEmail: (u?.email || contact.email || '').toLowerCase() || null,
        totals: { subtotal: Number(customTotal), shipping: 0, total: Number(customTotal) },
        status: 'pending_admin_approval',
        createdAt: new Date().toISOString(),
      }
      await db.collection('orders').insertOne(doc)
      return handleCORS(NextResponse.json({ orderCode, status: doc.status, total: doc.totals.total }))
    }

    // Customer pays for an admin-approved custom order (via Stripe or manual)
    if (route === '/checkout/custom/pay' && method === 'POST') {
      const u = getCustomer()
      if (!u) return handleCORS(NextResponse.json({ error: 'Please sign in to pay' }, { status: 401 }))
      const { orderId, method: pm, confirmationCode } = await request.json()
      const order = await db.collection('orders').findOne({ id: orderId, $or: [{ customerId: u.cid }, { customerEmail: u.email }] })
      if (!order) return handleCORS(NextResponse.json({ error: 'Order not found' }, { status: 404 }))
      if (order.status !== 'approved_awaiting_payment') return handleCORS(NextResponse.json({ error: 'Order is not ready for payment' }, { status: 400 }))

      if (pm === 'stripe') {
        if (!stripe) return handleCORS(NextResponse.json({ error: 'Stripe not configured' }, { status: 500 }))
        const base = process.env.NEXT_PUBLIC_BASE_URL
        // Item 4/5 · Respect global sales-tax toggle. Item 1 · Respect pickup flag on the custom order.
        const applySalesTax = await getApplySalesTax()
        const isPickup = order.delivery?.pickup === true || order.pickup === true || order.deliveryMethod === 'local_pickup'
        try {
          const params = {
            mode: 'payment',
            line_items: [{
              price_data: {
                currency: 'usd',
                product_data: { name: `Nomadz Gear Custom Order ${order.code}`, description: 'Admin-approved custom checkout', tax_code: resolveProductTaxCode({ type: 'custom' }) },
                unit_amount: Math.round(Number(order.totals.total) * 100),
                tax_behavior: 'exclusive',
              },
              quantity: 1,
            }],
            customer_email: u.email,
            success_url: `${base}/order/success?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${base}/account`,
            metadata: { orderId: order.id, orderCode: order.code, custom: 'true', pickup: isPickup ? '1' : '0' },
            automatic_tax: { enabled: applySalesTax },
            billing_address_collection: 'required',
          }
          if (!isPickup) params.shipping_address_collection = { allowed_countries: ['US'] }
          const session = await stripe.checkout.sessions.create(params)
          await db.collection('orders').updateOne({ id: order.id }, { $set: { stripeSessionId: session.id, status: 'pending_payment', deliveryMethod: isPickup ? 'local_pickup' : 'shipping', automaticTaxEnabled: applySalesTax, updatedAt: new Date().toISOString() } })
          return handleCORS(NextResponse.json({ url: session.url }))
        } catch (err) {
          return handleCORS(NextResponse.json({ error: 'Stripe error', detail: err?.message }, { status: 400 }))
        }
      }

      if (['venmo','zelle','cashapp'].includes(pm)) {
        if (!confirmationCode || !String(confirmationCode).trim()) return handleCORS(NextResponse.json({ error: 'Confirmation code required' }, { status: 400 }))
        await db.collection('orders').updateOne({ id: order.id }, { $set: { method: pm, confirmationCode: String(confirmationCode).trim(), status: 'pending_verification', updatedAt: new Date().toISOString() } })
        return handleCORS(NextResponse.json({ ok: true, orderCode: order.code, status: 'pending_verification' }))
      }

      return handleCORS(NextResponse.json({ error: 'Invalid payment method' }, { status: 400 }))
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

    // ============================================================================
    // ===== SHOP: Pre-Designed Products (Phase 1) ================================
    // ============================================================================
    // NOTE: These endpoints are ENTIRELY SEPARATE from /admin/product-colors
    // (which manages the color palette for the CUSTOM design pipeline) and from
    // /admin/pricing (which controls the custom-design base pricing). Do NOT
    // conflate them. The pre-designed shop is its own catalog.

    // ---------- Categories ----------
    if (route === '/admin/shop/categories' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const rows = await db.collection('shop_categories').find({}).sort({ sortOrder: 1, name: 1 }).toArray()
      return handleCORS(NextResponse.json({ categories: rows.map(({ _id, ...r }) => r) }))
    }
    if (route === '/admin/shop/categories' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const name = String(body.name || '').trim()
      if (!name) return handleCORS(NextResponse.json({ error: 'Category name is required.' }, { status: 400 }))
      const slug = shopSlugify(body.slug || name)
      const exists = await db.collection('shop_categories').findOne({ $or: [{ name }, { slug }] })
      if (exists) return handleCORS(NextResponse.json({ error: 'A category with that name or slug already exists.' }, { status: 409 }))
      const doc = {
        id: uuidv4(),
        name,
        slug,
        description: String(body.description || ''),
        imageUrl: String(body.imageUrl || ''),
        imagePublicId: String(body.imagePublicId || ''),
        sortOrder: Number(body.sortOrder) || 100,
        active: body.active !== false,
        status: body.status || (body.active === false ? 'archived' : 'active'),
        seoTitle: String(body.seoTitle || ''),
        seoDescription: String(body.seoDescription || ''),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      await db.collection('shop_categories').insertOne(doc)
      const { _id, ...clean } = doc
      return handleCORS(NextResponse.json(clean))
    }
    // Bulk reorder (categories)
    if (route === '/admin/shop/categories/reorder' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const ids = Array.isArray(body.ids) ? body.ids : []
      const now = new Date().toISOString()
      const ops = ids.map((id, i) => ({
        updateOne: { filter: { id }, update: { $set: { sortOrder: (i + 1) * 10, updatedAt: now } } },
      }))
      if (ops.length) await db.collection('shop_categories').bulkWrite(ops)
      return handleCORS(NextResponse.json({ ok: true, updated: ops.length }))
    }
    const catIdMatch = route.match(/^\/admin\/shop\/categories\/([\w-]+)$/)
    if (catIdMatch && method === 'PATCH') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const patch = { updatedAt: new Date().toISOString() }
      if (body.name != null) patch.name = String(body.name).trim()
      if (body.slug != null) patch.slug = shopSlugify(body.slug)
      if (body.description != null) patch.description = String(body.description)
      if (body.imageUrl != null) patch.imageUrl = String(body.imageUrl)
      if (body.imagePublicId != null) patch.imagePublicId = String(body.imagePublicId)
      if (body.sortOrder != null) patch.sortOrder = Number(body.sortOrder) || 0
      if (body.active != null) patch.active = !!body.active
      if (body.status != null) patch.status = String(body.status)
      if (body.seoTitle != null) patch.seoTitle = String(body.seoTitle)
      if (body.seoDescription != null) patch.seoDescription = String(body.seoDescription)
      await db.collection('shop_categories').updateOne({ id: catIdMatch[1] }, { $set: patch })
      // If name changed, re-denorm in products (best effort)
      if (patch.name != null) {
        await db.collection('shop_products').updateMany({ categoryId: catIdMatch[1] }, { $set: { categoryName: patch.name } })
      }
      return handleCORS(NextResponse.json({ ok: true }))
    }
    if (catIdMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const inUse = await db.collection('shop_products').countDocuments({ categoryId: catIdMatch[1] })
      if (inUse > 0) return handleCORS(NextResponse.json({ error: `${inUse} product(s) still use this category.` }, { status: 409 }))
      await db.collection('shop_categories').deleteOne({ id: catIdMatch[1] })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // Public categories (only active ones) — used by /shop filters
    if (route === '/shop/categories' && method === 'GET') {
      const rows = await db.collection('shop_categories').find({ active: true }).sort({ sortOrder: 1, name: 1 }).toArray()
      return handleCORS(NextResponse.json({ categories: rows.map(({ _id, ...r }) => r) }))
    }

    // ---------- Colors (Global Palette) ----------
    if (route === '/admin/shop/colors' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const rows = await db.collection('shop_colors').find({}).sort({ sortOrder: 1, name: 1 }).toArray()
      return handleCORS(NextResponse.json({ colors: rows.map(({ _id, ...r }) => r) }))
    }
    if (route === '/admin/shop/colors' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const name = String(body.name || '').trim()
      const hex = String(body.hex || '').trim()
      if (!name) return handleCORS(NextResponse.json({ error: 'Name is required.' }, { status: 400 }))
      if (!/^#[0-9a-f]{6}$/i.test(hex)) return handleCORS(NextResponse.json({ error: 'Hex must be like #A52443.' }, { status: 400 }))
      const dup = await db.collection('shop_colors').findOne({ $or: [{ name }, { hex: hex.toLowerCase() }] })
      if (dup) return handleCORS(NextResponse.json({ error: 'A color with that name or hex already exists.' }, { status: 409 }))
      const doc = {
        id: uuidv4(),
        name,
        hex: hex.toLowerCase(),
        active: body.active !== false,
        sortOrder: Number(body.sortOrder) || 100,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      await db.collection('shop_colors').insertOne(doc)
      const { _id, ...clean } = doc
      return handleCORS(NextResponse.json(clean))
    }
    if (route === '/admin/shop/colors/reorder' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const ids = Array.isArray(body.ids) ? body.ids : []
      const now = new Date().toISOString()
      const ops = ids.map((id, i) => ({ updateOne: { filter: { id }, update: { $set: { sortOrder: (i + 1) * 10, updatedAt: now } } } }))
      if (ops.length) await db.collection('shop_colors').bulkWrite(ops)
      return handleCORS(NextResponse.json({ ok: true, updated: ops.length }))
    }
    const colorIdMatch = route.match(/^\/admin\/shop\/colors\/([\w-]+)$/)
    if (colorIdMatch && method === 'PATCH') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const patch = { updatedAt: new Date().toISOString() }
      if (body.name != null) patch.name = String(body.name).trim()
      if (body.hex != null) {
        const h = String(body.hex).trim()
        if (!/^#[0-9a-f]{6}$/i.test(h)) return handleCORS(NextResponse.json({ error: 'Invalid hex.' }, { status: 400 }))
        patch.hex = h.toLowerCase()
      }
      if (body.active != null) patch.active = !!body.active
      if (body.sortOrder != null) patch.sortOrder = Number(body.sortOrder) || 0
      await db.collection('shop_colors').updateOne({ id: colorIdMatch[1] }, { $set: patch })
      return handleCORS(NextResponse.json({ ok: true }))
    }
    if (colorIdMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      await db.collection('shop_colors').deleteOne({ id: colorIdMatch[1] })
      return handleCORS(NextResponse.json({ ok: true }))
    }
    // Public colors
    if (route === '/shop/colors' && method === 'GET') {
      const rows = await db.collection('shop_colors').find({ active: true }).sort({ sortOrder: 1, name: 1 }).toArray()
      return handleCORS(NextResponse.json({ colors: rows.map(({ _id, ...r }) => r) }))
    }

    // ---------- Sizes (Global) ----------
    // Auto-seed defaults if empty (Youth XS→Adult 5XL)
    async function ensureSizesSeed() {
      const count = await db.collection('shop_sizes').countDocuments({})
      if (count > 0) return
      const defaults = [
        { code: 'YXS',  label: 'Youth XS',  group: 'Youth' },
        { code: 'YS',   label: 'Youth S',   group: 'Youth' },
        { code: 'YM',   label: 'Youth M',   group: 'Youth' },
        { code: 'YL',   label: 'Youth L',   group: 'Youth' },
        { code: 'YXL',  label: 'Youth XL',  group: 'Youth' },
        { code: 'S',    label: 'Adult S',   group: 'Adult' },
        { code: 'M',    label: 'Adult M',   group: 'Adult' },
        { code: 'L',    label: 'Adult L',   group: 'Adult' },
        { code: 'XL',   label: 'Adult XL',  group: 'Adult' },
        { code: '2XL',  label: 'Adult 2XL', group: 'Adult' },
        { code: '3XL',  label: 'Adult 3XL', group: 'Adult' },
        { code: '4XL',  label: 'Adult 4XL', group: 'Adult' },
        { code: '5XL',  label: 'Adult 5XL', group: 'Adult' },
      ]
      const now = new Date().toISOString()
      await db.collection('shop_sizes').insertMany(defaults.map((s, i) => ({
        id: uuidv4(), ...s, active: true, sortOrder: (i + 1) * 10, createdAt: now, updatedAt: now,
      })))
    }
    if (route === '/admin/shop/sizes' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      await ensureSizesSeed()
      const rows = await db.collection('shop_sizes').find({}).sort({ sortOrder: 1, code: 1 }).toArray()
      return handleCORS(NextResponse.json({ sizes: rows.map(({ _id, ...r }) => r) }))
    }
    if (route === '/admin/shop/sizes' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const code = String(body.code || '').trim().toUpperCase()
      const label = String(body.label || '').trim()
      const group = String(body.group || 'Adult').trim()
      if (!code || !label) return handleCORS(NextResponse.json({ error: 'Code and label are required.' }, { status: 400 }))
      const dup = await db.collection('shop_sizes').findOne({ code })
      if (dup) return handleCORS(NextResponse.json({ error: 'A size with that code already exists.' }, { status: 409 }))
      const doc = {
        id: uuidv4(), code, label, group,
        active: body.active !== false,
        sortOrder: Number(body.sortOrder) || 999,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      }
      await db.collection('shop_sizes').insertOne(doc)
      const { _id, ...clean } = doc
      return handleCORS(NextResponse.json(clean))
    }
    if (route === '/admin/shop/sizes/reorder' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const ids = Array.isArray(body.ids) ? body.ids : []
      const now = new Date().toISOString()
      const ops = ids.map((id, i) => ({ updateOne: { filter: { id }, update: { $set: { sortOrder: (i + 1) * 10, updatedAt: now } } } }))
      if (ops.length) await db.collection('shop_sizes').bulkWrite(ops)
      return handleCORS(NextResponse.json({ ok: true, updated: ops.length }))
    }
    const sizeIdMatch = route.match(/^\/admin\/shop\/sizes\/([\w-]+)$/)
    if (sizeIdMatch && method === 'PATCH') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const patch = { updatedAt: new Date().toISOString() }
      if (body.code != null) patch.code = String(body.code).trim().toUpperCase()
      if (body.label != null) patch.label = String(body.label).trim()
      if (body.group != null) patch.group = String(body.group).trim()
      if (body.active != null) patch.active = !!body.active
      if (body.sortOrder != null) patch.sortOrder = Number(body.sortOrder) || 0
      await db.collection('shop_sizes').updateOne({ id: sizeIdMatch[1] }, { $set: patch })
      return handleCORS(NextResponse.json({ ok: true }))
    }
    if (sizeIdMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      await db.collection('shop_sizes').deleteOne({ id: sizeIdMatch[1] })
      return handleCORS(NextResponse.json({ ok: true }))
    }
    if (route === '/shop/sizes' && method === 'GET') {
      await ensureSizesSeed()
      const rows = await db.collection('shop_sizes').find({ active: true }).sort({ sortOrder: 1, code: 1 }).toArray()
      return handleCORS(NextResponse.json({ sizes: rows.map(({ _id, ...r }) => r) }))
    }

    // ---------- Tags (Global) ----------
    if (route === '/admin/shop/tags' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const url = new URL(request.url)
      const q = String(url.searchParams.get('q') || '').trim().toLowerCase()
      const filter = {}
      if (q) filter.$or = [{ name: { $regex: q, $options: 'i' } }, { slug: { $regex: q, $options: 'i' } }]
      const rows = await db.collection('shop_tags').find(filter).sort({ name: 1 }).limit(500).toArray()
      return handleCORS(NextResponse.json({ tags: rows.map(({ _id, ...r }) => r) }))
    }
    if (route === '/admin/shop/tags' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const name = String(body.name || '').trim()
      if (!name) return handleCORS(NextResponse.json({ error: 'Tag name is required.' }, { status: 400 }))
      const slug = shopSlugify(body.slug || name)
      const dup = await db.collection('shop_tags').findOne({ $or: [{ slug }, { name }] })
      if (dup) {
        // idempotent creation for autocomplete: if it exists, just return it
        const { _id, ...clean } = dup
        return handleCORS(NextResponse.json(clean))
      }
      const doc = {
        id: uuidv4(),
        name,
        slug,
        color: /^#[0-9a-f]{6}$/i.test(String(body.color || '')) ? String(body.color).toLowerCase() : '#A52443',
        status: body.status === 'inactive' ? 'inactive' : 'active',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      await db.collection('shop_tags').insertOne(doc)
      const { _id, ...clean } = doc
      return handleCORS(NextResponse.json(clean))
    }
    const tagIdMatch = route.match(/^\/admin\/shop\/tags\/([\w-]+)$/)
    if (tagIdMatch && method === 'PATCH') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const patch = { updatedAt: new Date().toISOString() }
      if (body.name != null) patch.name = String(body.name).trim()
      if (body.slug != null) patch.slug = shopSlugify(body.slug)
      if (body.color != null && /^#[0-9a-f]{6}$/i.test(String(body.color))) patch.color = String(body.color).toLowerCase()
      if (body.status != null) patch.status = String(body.status)
      await db.collection('shop_tags').updateOne({ id: tagIdMatch[1] }, { $set: patch })
      return handleCORS(NextResponse.json({ ok: true }))
    }
    if (tagIdMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      await db.collection('shop_tags').deleteOne({ id: tagIdMatch[1] })
      return handleCORS(NextResponse.json({ ok: true }))
    }
    if (route === '/shop/tags' && method === 'GET') {
      const rows = await db.collection('shop_tags').find({ status: 'active' }).sort({ name: 1 }).toArray()
      return handleCORS(NextResponse.json({ tags: rows.map(({ _id, ...r }) => r) }))
    }

    // ---------- Public Shop Products (customer-facing) ----------
    // Only returns products the customer is allowed to see (published or sold_out).
    // Strips all internal fields (cost, print files, production notes, etc.).
    if (route === '/shop/products' && method === 'GET') {
      const url = new URL(request.url)
      const q = String(url.searchParams.get('q') || '').trim()
      const categoryId   = url.searchParams.get('categoryId') || ''
      const categorySlug = url.searchParams.get('category') || ''
      const colorHex     = url.searchParams.get('color') || ''      // hex OR name
      const size         = url.searchParams.get('size') || ''       // e.g. XL
      const priceMin     = url.searchParams.get('priceMin')
      const priceMax     = url.searchParams.get('priceMax')
      const availability = url.searchParams.get('availability') || '' // in_stock | sold_out
      const featured     = url.searchParams.get('featured') === '1'
      const bestSeller   = url.searchParams.get('bestSeller') === '1'
      const newArrival   = url.searchParams.get('newArrival') === '1'
      const onSale       = url.searchParams.get('onSale') === '1'
      const sort         = url.searchParams.get('sort') || 'featured'
      const page         = Math.max(1, parseInt(url.searchParams.get('page') || '1'))
      const limit        = Math.min(96, Math.max(1, parseInt(url.searchParams.get('limit') || '24')))
      const skip         = (page - 1) * limit

      // Only visible statuses
      const filter = { status: { $in: ['published', 'sold_out'] } }
      if (availability === 'in_stock') filter.status = 'published'
      if (availability === 'sold_out') filter.status = 'sold_out'

      if (categoryId)   filter.categoryId = categoryId
      if (categorySlug) {
        const c = await db.collection('shop_categories').findOne({ slug: categorySlug, active: true })
        filter.categoryId = c?.id || '___none___'
      }
      if (colorHex) {
        // Match by hex OR name (case-insensitive)
        const parts = colorHex.split(',').map(s => s.trim()).filter(Boolean)
        const hexOnly = parts.filter(p => /^#?[0-9a-f]{6}$/i.test(p)).map(p => (p.startsWith('#') ? p : '#' + p).toLowerCase())
        const nameOnly = parts.filter(p => !/^#?[0-9a-f]{6}$/i.test(p))
        const or = []
        if (hexOnly.length) or.push({ 'colors.hex': { $in: hexOnly } })
        if (nameOnly.length) or.push({ 'colors.name': { $in: nameOnly.map(n => new RegExp('^' + n + '$', 'i')) } })
        if (or.length) filter.$or = or
      }
      if (size) {
        const sizes = size.split(',').map(s => s.trim()).filter(Boolean)
        if (sizes.length) filter.sizes = { $in: sizes }
      }
      const priceCond = {}
      if (priceMin && !isNaN(Number(priceMin))) priceCond.$gte = Number(priceMin)
      if (priceMax && !isNaN(Number(priceMax))) priceCond.$lte = Number(priceMax)
      if (Object.keys(priceCond).length) filter.basePrice = priceCond
      if (featured)   filter.featured = true
      if (bestSeller) filter.bestSeller = true
      if (newArrival) filter.newArrival = true
      if (onSale)     filter.$or = [...(filter.$or || []), { onSale: true }, { salePrice: { $gt: 0 } }]
      if (q) {
        const rx = { $regex: q, $options: 'i' }
        // Merge with existing $or if present
        const searchOr = [{ title: rx }, { shortDescription: rx }, { fullDescription: rx }, { tags: rx }, { sku: rx }]
        if (filter.$or) {
          filter.$and = [{ $or: filter.$or }, { $or: searchOr }]
          delete filter.$or
        } else {
          filter.$or = searchOr
        }
      }

      const sortMap = {
        featured:     { featured: -1, bestSeller: -1, publishedAt: -1 },
        newest:       { publishedAt: -1, createdAt: -1 },
        best_selling: { salesCount: -1, publishedAt: -1 },
        price_asc:    { basePrice: 1 },
        price_desc:   { basePrice: -1 },
        title_az:     { title: 1 },
      }
      const sortBy = sortMap[sort] || sortMap.featured

      const [rows, total, priceRange] = await Promise.all([
        db.collection('shop_products').find(filter).sort(sortBy).skip(skip).limit(limit).toArray(),
        db.collection('shop_products').countDocuments(filter),
        db.collection('shop_products').aggregate([
          { $match: { status: { $in: ['published', 'sold_out'] } } },
          { $group: { _id: null, min: { $min: '$basePrice' }, max: { $max: '$basePrice' } } },
        ]).toArray(),
      ])

      const products = rows.map(p => {
        // Strip internal fields
        const {
          _id, cost, designFile, frontPrintFile, backPrintFile, sleevePrintFile,
          productionNotes, internalNotes, printWidth, printHeight, printLocation, ...rest
        } = p
        return rest
      })

      const range = priceRange[0] || {}
      return handleCORS(NextResponse.json({
        products, total, page, limit,
        pages: Math.max(1, Math.ceil(total / limit)),
        priceRange: { min: range.min || 0, max: range.max || 0 },
      }))
    }

    // Public single product (by slug or id)
    const publicProductMatch = route.match(/^\/shop\/products\/([\w-]+)$/)
    if (publicProductMatch && method === 'GET') {
      const key = publicProductMatch[1]
      const p = await db.collection('shop_products').findOne({
        $or: [{ slug: key }, { id: key }],
        status: { $in: ['published', 'sold_out'] },
      })
      if (!p) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      db.collection('shop_products').updateOne({ id: p.id }, { $inc: { viewCount: 1 } }).catch(() => {})
      const {
        _id, cost, designFile, frontPrintFile, backPrintFile, sleevePrintFile,
        productionNotes, internalNotes, ...rest
      } = p
      return handleCORS(NextResponse.json(rest))
    }

    // ============================================================================
    // ===== PHASE 7 · Shippo Shipping =========================================
    // ============================================================================
    // Public status endpoint — checkout uses this to know whether to show
    // "Enter shipping address" vs "Shippo is not configured" state.
    if (route === '/shipping/status' && method === 'GET') {
      const s = await getShippingSettings(db)
      const senderReady = !!(s.sender && s.sender.street1 && s.sender.city && s.sender.state && s.sender.zip)
      return handleCORS(NextResponse.json({
        ...shippoStatus(),
        senderConfigured: senderReady,
        localPickupEnabled: s.localPickupEnabled !== false,
        freeShippingThreshold: s.freeShippingThreshold || 0,
      }))
    }

    // ---- Admin Shipping Settings ----
    if (route === '/admin/shipping/settings' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const s = await getShippingSettings(db)
      const { _id, ...clean } = s
      return handleCORS(NextResponse.json({ ...clean, ...shippoStatus() }))
    }
    if (route === '/admin/shipping/settings' && method === 'PUT') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      // Never let API keys arrive via HTTP — they only live in env vars.
      delete body.shippoTestToken
      delete body.shippoLiveToken
      delete body.easypostTestApiKey
      delete body.easypostProductionApiKey
      delete body.webhookSecret
      const patch = { ...body, id: 'main', provider: 'shippo', updatedAt: new Date().toISOString() }
      await db.collection('shipping_settings').updateOne({ id: 'main' }, { $set: patch }, { upsert: true })
      const fresh = await db.collection('shipping_settings').findOne({ id: 'main' })
      const { _id, ...clean } = fresh
      return handleCORS(NextResponse.json({ ok: true, settings: { ...clean, ...shippoStatus() } }))
    }

    // ---- Shipping Profiles ----
    if (route === '/admin/shipping/profiles' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      await ensureProfilesSeed(db)
      const rows = await db.collection('shipping_profiles').find({}).sort({ sortOrder: 1, name: 1 }).toArray()
      return handleCORS(NextResponse.json({ profiles: rows.map(({ _id, ...r }) => r) }))
    }
    if (route === '/admin/shipping/profiles' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const b = await request.json().catch(() => ({}))
      const key = shopSlugify(b.key || b.name || '')
      const name = String(b.name || '').trim()
      if (!name || !key) return handleCORS(NextResponse.json({ error: 'Name and key are required.' }, { status: 400 }))
      const dup = await db.collection('shipping_profiles').findOne({ key })
      if (dup) return handleCORS(NextResponse.json({ error: 'A profile with that key already exists.' }, { status: 409 }))
      const now = new Date().toISOString()
      const doc = {
        id: uuidv4(), key, name,
        weightOz: Number(b.weightOz) || 0,
        lengthIn: Number(b.lengthIn) || 0,
        widthIn:  Number(b.widthIn)  || 0,
        heightIn: Number(b.heightIn) || 0,
        packageType: String(b.packageType || 'Parcel'),
        shipsSeparately: !!b.shipsSeparately,
        shippingEnabled: b.shippingEnabled !== false,
        active: b.active !== false,
        defaultForType: String(b.defaultForType || ''),
        sortOrder: Number(b.sortOrder) || 100,
        createdAt: now, updatedAt: now,
      }
      await db.collection('shipping_profiles').insertOne(doc)
      const { _id, ...clean } = doc
      return handleCORS(NextResponse.json(clean))
    }
    const profileIdMatch = route.match(/^\/admin\/shipping\/profiles\/([\w-]+)$/)
    if (profileIdMatch && method === 'PATCH') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const b = await request.json().catch(() => ({}))
      const patch = { updatedAt: new Date().toISOString() }
      const fields = ['name', 'weightOz', 'lengthIn', 'widthIn', 'heightIn', 'packageType', 'shipsSeparately', 'shippingEnabled', 'active', 'defaultForType', 'sortOrder']
      for (const f of fields) if (b[f] !== undefined) patch[f] = ['weightOz','lengthIn','widthIn','heightIn','sortOrder'].includes(f) ? (Number(b[f]) || 0) : (typeof b[f] === 'boolean' ? b[f] : (typeof b[f] === 'string' ? b[f] : b[f]))
      await db.collection('shipping_profiles').updateOne({ $or: [{ id: profileIdMatch[1] }, { key: profileIdMatch[1] }] }, { $set: patch })
      return handleCORS(NextResponse.json({ ok: true }))
    }
    if (profileIdMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      await db.collection('shipping_profiles').deleteOne({ $or: [{ id: profileIdMatch[1] }, { key: profileIdMatch[1] }] })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // ============================================================
    // Admin: Manual Shipping Label workflow (in-person / social sales)
    // These endpoints are ADMIN-ONLY and never applied to storefront
    // customer checkouts.  They intentionally do NOT apply the storefront
    // shipping markup — admin sees the raw Shippo postage.
    // ============================================================

    // 1) Admin manual rates — no cart, just recipient + parcel.
    if (route === '/admin/shipping/manual/rates' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const b = await request.json().catch(() => ({}))
      const dest = normalizeAddress({
        name: b.recipient?.name, company: b.recipient?.company,
        street1: b.recipient?.street1, street2: b.recipient?.street2,
        city: b.recipient?.city, state: b.recipient?.state, zip: b.recipient?.zip,
        country: b.recipient?.country || 'US',
        phone: b.recipient?.phone, email: b.recipient?.email,
      })
      if (!dest) return handleCORS(NextResponse.json({ error: 'Recipient address is incomplete. Name, street, city, state and ZIP are required.' }, { status: 400 }))

      const settings = await getShippingSettings(db)
      const senderReady = !!(settings.sender && settings.sender.street1 && settings.sender.city && settings.sender.state && settings.sender.zip)
      if (!senderReady) return handleCORS(NextResponse.json({ error: 'Sender address is not configured. Complete Shipping Settings first.' }, { status: 503 }))
      if (!shippoConfigured()) return handleCORS(NextResponse.json({ error: 'Shipping provider (Shippo) is not configured.' }, { status: 503 }))

      // Validate parcel — weight is REQUIRED, dimensions default to settings defaults if missing.
      const massUnit = (b.parcel?.massUnit || 'oz').toLowerCase() === 'lb' ? 'lb' : 'oz'
      const distanceUnit = 'in'
      const weight = Number(b.parcel?.weight) || 0
      const length = Number(b.parcel?.length) || Number(settings.defaults?.length) || 10
      const width  = Number(b.parcel?.width)  || Number(settings.defaults?.width)  || 8
      const height = Number(b.parcel?.height) || Number(settings.defaults?.height) || 2
      if (!(weight > 0)) return handleCORS(NextResponse.json({ error: 'Package weight must be greater than 0.' }, { status: 400 }))
      if (!(length > 0 && width > 0 && height > 0)) return handleCORS(NextResponse.json({ error: 'Package length, width and height must be greater than 0.' }, { status: 400 }))

      try {
        const shipment = await shippoCreateShipment({
          addressFrom: {
            name: settings.sender.name, company: settings.sender.company || '',
            street1: settings.sender.street1, street2: settings.sender.street2 || '',
            city: settings.sender.city, state: settings.sender.state, zip: settings.sender.zip,
            country: settings.sender.country || 'US', phone: settings.sender.phone || '',
            email: settings.sender.email || '',
          },
          addressTo: {
            name: dest.name, company: b.recipient?.company || '',
            street1: dest.street1, street2: dest.street2 || '',
            city: dest.city, state: dest.state, zip: dest.zip,
            country: dest.country || 'US', phone: dest.phone || '', email: dest.email || '',
          },
          parcels: [{ length, width, height, weight, distance_unit: distanceUnit, mass_unit: massUnit }],
        })
        const shipmentId = shipment.object_id
        const enabledCarriers = (settings.enabledCarriers && settings.enabledCarriers.length)
          ? settings.enabledCarriers : ['USPS', 'UPS', 'FedEx', 'DHL']
        const rates = (Array.isArray(shipment.rates) ? shipment.rates : [])
          .map(r => ({
            rateId: r.object_id,
            shipmentId,
            carrier: normalizeCarrier(r),
            service: r.servicelevel?.name || r.servicelevel?.token || 'Service',
            amount: Number(r.amount) || 0,
            currency: r.currency || 'USD',
            estimatedDays: r.estimated_days ?? null,
            durationTerms: r.duration_terms || null,
          }))
          .filter(r => enabledCarriers.includes(r.carrier))
          .sort((a, b) => a.amount - b.amount)
        if (rates.length === 0) {
          const messages = (shipment.messages || []).map(m => m.text || m.code).filter(Boolean).join('; ')
          return handleCORS(NextResponse.json({ error: 'No live rates available for this destination.', detail: messages || 'Carriers returned no rates.' }, { status: 502 }))
        }
        return handleCORS(NextResponse.json({ ok: true, shipmentId, rates }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: 'Could not fetch shipping rates.', detail: String(e?.message || '').slice(0, 300) }, { status: 502 }))
      }
    }

    // 2) Admin manual purchase — buys the selected Shippo rate and stores the label in manual_shipments.
    if (route === '/admin/shipping/manual/purchase' && method === 'POST') {
      const adminUser = getAdminUser()
      if (!adminUser) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const b = await request.json().catch(() => ({}))
      const rateId = String(b.rateId || '').trim()
      if (!rateId) return handleCORS(NextResponse.json({ error: 'Missing rate id.' }, { status: 400 }))
      // Recipient is required so we can display history + tracking.
      const dest = normalizeAddress({
        name: b.recipient?.name, company: b.recipient?.company,
        street1: b.recipient?.street1, street2: b.recipient?.street2,
        city: b.recipient?.city, state: b.recipient?.state, zip: b.recipient?.zip,
        country: b.recipient?.country || 'US',
        phone: b.recipient?.phone, email: b.recipient?.email,
      })
      if (!dest) return handleCORS(NextResponse.json({ error: 'Recipient address is incomplete.' }, { status: 400 }))

      if (!shippoConfigured()) return handleCORS(NextResponse.json({ error: 'Shipping provider (Shippo) is not configured.' }, { status: 503 }))
      const settings = await getShippingSettings(db)
      const labelFormat = (settings.labelFormat || 'PDF').toUpperCase()

      let txn = null
      try {
        txn = await shippoBuyLabel(rateId, { labelFileType: labelFormat })
      } catch (e) {
        return handleCORS(NextResponse.json({ error: 'Failed to purchase label.', detail: String(e?.message || '').slice(0, 300) }, { status: 502 }))
      }
      if (!txn || String(txn.status).toUpperCase() !== 'SUCCESS' || !txn.label_url) {
        const messages = (txn?.messages || []).map(m => m.text || m.code).filter(Boolean).join('; ')
        return handleCORS(NextResponse.json({ error: 'Shippo did not return a label.', detail: messages || 'Try again in a moment.' }, { status: 502 }))
      }

      const massUnit = (b.parcel?.massUnit || 'oz').toLowerCase() === 'lb' ? 'lb' : 'oz'
      const now = new Date().toISOString()

      // Auto-normalize to a 4"×6" (288×432pt) thermal PDF so the admin can
      // just click Print with no rotation / paper-size fiddling.  We keep
      // the original Shippo URL as `originalLabelUrl` and store the
      // normalized bytes as base64 for the internal streaming endpoint.
      let thermalBase64 = null
      let thermalMeta = null
      let thermalError = null
      try {
        const thermalBytes = await normalizeShippoLabelToThermal(txn.label_url)
        thermalMeta = await inspectThermalPdf(thermalBytes)
        thermalBase64 = Buffer.from(thermalBytes).toString('base64')
      } catch (e) {
        // If normalisation fails we still keep the raw Shippo URL so the
        // customer never loses their paid postage — the UI falls back
        // gracefully to the original label.
        thermalError = String(e?.message || 'normalisation failed').slice(0, 240)
      }

      const doc = {
        id: uuidv4(),
        type: 'manual',
        recipient: {
          name: dest.name, company: b.recipient?.company || '',
          street1: dest.street1, street2: dest.street2 || '',
          city: dest.city, state: dest.state, zip: dest.zip, country: dest.country || 'US',
          phone: dest.phone || '', email: dest.email || '',
        },
        parcel: {
          weight: Number(b.parcel?.weight) || 0,
          massUnit,
          length: Number(b.parcel?.length) || 0,
          width:  Number(b.parcel?.width)  || 0,
          height: Number(b.parcel?.height) || 0,
          distanceUnit: 'in',
        },
        shippoShipmentId:    b.shipmentId || txn.shipment || null,
        shippoRateId:        rateId,
        shippoTransactionId: txn.object_id || null,
        carrier:  b.carrier || '',
        service:  b.service || '',
        postageCost: Number(txn.rate || b.amount || 0) || 0,
        currency:    txn.currency || 'USD',
        trackingCode: txn.tracking_number || '',
        trackingUrl:  txn.tracking_url_provider || '',
        // Original untouched Shippo label + auto-generated 4x6 thermal version.
        originalLabelUrl: txn.label_url,
        labelUrl:         txn.label_url,           // legacy field — kept for backwards compat
        labelFormat,
        thermal: thermalMeta ? {
          available: !!thermalBase64,
          pageCount: thermalMeta.pageCount,
          widthPt:  thermalMeta.width,
          heightPt: thermalMeta.height,
          error: thermalError || null,
        } : { available: false, error: thermalError || 'unknown' },
        thermalPdfBase64: thermalBase64,           // internal — never returned by list endpoint
        status: 'label_created',
        createdBy: adminUser.username || adminUser.email || 'admin',
        createdAt: now,
        updatedAt: now,
      }
      await db.collection('manual_shipments').insertOne(doc)
      // Response strips the raw base64 so we don't push megabytes to the browser
      // just to render the success card.
      const { thermalPdfBase64: _stripped, ...safe } = doc
      safe.thermalLabelUrl = thermalBase64 ? `/api/admin/shipping/manual/label/${doc.id}` : null
      return handleCORS(NextResponse.json({ ok: true, shipment: safe }))
    }

    // 4) Admin stream the normalized 4x6 thermal PDF for a manual shipment.
    //    Returns the original Shippo label if normalisation was not stored.
    const manualLabelMatch = route.match(/^\/admin\/shipping\/manual\/label\/([\w-]+)$/)
    if (manualLabelMatch && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const doc = await db.collection('manual_shipments').findOne({ id: manualLabelMatch[1] })
      if (!doc) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      if (doc.thermalPdfBase64) {
        const bytes = Buffer.from(doc.thermalPdfBase64, 'base64')
        return new NextResponse(bytes, {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Length': String(bytes.length),
            'Content-Disposition': `inline; filename="nomadz-label-${doc.trackingCode || doc.id}.pdf"`,
            'Cache-Control': 'private, max-age=0, must-revalidate',
          },
        })
      }
      // No pre-stored thermal PDF (older records or normalisation failed).
      // Try to normalise on the fly; fall back to the raw Shippo URL redirect.
      const src = doc.originalLabelUrl || doc.labelUrl
      if (!src) return handleCORS(NextResponse.json({ error: 'No label available' }, { status: 404 }))
      try {
        const bytes = await normalizeShippoLabelToThermal(src)
        return new NextResponse(Buffer.from(bytes), {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="nomadz-label-${doc.trackingCode || doc.id}.pdf"`,
          },
        })
      } catch {
        return NextResponse.redirect(src, 302)
      }
    }

    // 3) Admin manual shipment history — newest first (default page: 20).
    if (route === '/admin/shipping/manual/shipments' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const limit = Math.min(100, Number(new URL(request.url).searchParams.get('limit')) || 20)
      const rows = await db.collection('manual_shipments')
        .find({})
        .sort({ createdAt: -1 })
        .limit(limit)
        .toArray()
      // Strip the base64 blob so this endpoint stays small.  Expose a
      // stable URL admins can hit to download the thermal PDF instead.
      return handleCORS(NextResponse.json({ ok: true, shipments: rows.map(r => {
        const { _id, thermalPdfBase64, ...safe } = r
        safe.thermalLabelUrl = thermalPdfBase64 ? `/api/admin/shipping/manual/label/${r.id}` : null
        return safe
      }) }))
    }



    // ---- Public: Address Verification (Shippo) ----
    if (route === '/shipping/verify-address' && method === 'POST') {
      const b = await request.json().catch(() => ({}))
      const addr = normalizeAddress({
        name: b.name, street1: b.street1 || b.line1, street2: b.street2 || b.line2,
        city: b.city, state: b.state, zip: b.zip, country: b.country || 'US',
        phone: b.phone, email: b.email,
      })
      if (!addr) return handleCORS(NextResponse.json({ error: 'Please fill in name, street, city, state and ZIP.' }, { status: 400 }))
      if (!shippoConfigured()) {
        return handleCORS(NextResponse.json({ error: 'Shipping provider (Shippo) is not configured.' }, { status: 503 }))
      }
      try {
        const res = await shippoValidateAddress(addr)
        const suggested = {
          name: res.name || addr.name,
          street1: res.street1 || addr.street1,
          street2: res.street2 || addr.street2,
          city: res.city || addr.city,
          state: res.state || addr.state,
          zip: res.zip || addr.zip,
          country: res.country || addr.country,
          phone: res.phone || addr.phone,
          email: res.email || addr.email,
        }
        const verified = !!(res?.validation_results?.is_valid) || String(res?.is_complete || '').toLowerCase() === 'true'
        return handleCORS(NextResponse.json({ ok: true, verified, address: addr, suggested, validation: res.validation_results || null, shippoAddressId: res.object_id }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: 'We could not verify this shipping address. Please review the street, city, state and ZIP code.', detail: String(e?.message || '').slice(0, 200) }, { status: 422 }))
      }
    }

    // ---- Public: Shipping Rates (creates Shippo Shipment + saves quote records) ----
    if (route === '/shipping/rates' && method === 'POST') {
      const b = await request.json().catch(() => ({}))
      const cartItems = Array.isArray(b.items) ? b.items : []
      const dest = normalizeAddress(b.address)
      if (!dest) {
        return handleCORS(NextResponse.json({ error: 'Shipping address is incomplete.' }, { status: 400 }))
      }
      const settings = await getShippingSettings(db)
      const senderReady = !!(settings.sender && settings.sender.street1 && settings.sender.city && settings.sender.state && settings.sender.zip)
      if (!senderReady) {
        return handleCORS(NextResponse.json({ error: 'Sender address is required. Please complete Shipping Settings before requesting rates or purchasing labels.' }, { status: 503 }))
      }
      if (!shippoConfigured()) {
        return handleCORS(NextResponse.json({ error: 'Shipping provider (Shippo) is not configured. Add SHIPPO_LIVE_TOKEN (production) or SHIPPO_TEST_TOKEN (dev).' }, { status: 503 }))
      }
      const { shippable, requiresShipping } = await normalizeCart(db, cartItems)
      if (!requiresShipping) return handleCORS(NextResponse.json({ ok: true, requiresShipping: false, rates: [] }))
      const parcels = buildParcels(shippable, settings.defaults || {})
      if (parcels.length === 0) return handleCORS(NextResponse.json({ error: 'No shippable items found in cart.' }, { status: 400 }))
      const primaryParcel = parcels[0]
      const fp = orderFingerprint(cartItems, dest)

      // Compute subtotal for free-shipping-threshold logic
      const subtotal = (cartItems || []).reduce((n, it) => n + (Number(it.quote?.subtotal) || Number(it.quote?.unitPrice || 0) * (it.quantity || it.qty || 1)), 0)

      const enabledCarriers = (settings.enabledCarriers && settings.enabledCarriers.length) ? settings.enabledCarriers : ['USPS', 'UPS', 'FedEx', 'DHL']

      let rates = []
      let shipmentId = null

      try {
        const shipment = await shippoCreateShipment({
          addressFrom: {
            name: settings.sender.name, company: settings.sender.company || '',
            street1: settings.sender.street1, street2: settings.sender.street2 || '',
            city: settings.sender.city, state: settings.sender.state, zip: settings.sender.zip,
            country: settings.sender.country || 'US', phone: settings.sender.phone || '',
            email: settings.sender.email || '',
          },
          addressTo: {
            name: dest.name || 'Customer', street1: dest.street1, street2: dest.street2 || '',
            city: dest.city, state: dest.state, zip: dest.zip,
            country: dest.country || 'US', phone: dest.phone || '', email: dest.email || '',
          },
          parcels: [primaryParcel].map(p => ({ length: p.length, width: p.width, height: p.height, weight: p.weight, distance_unit: 'in', mass_unit: 'oz' })),
        })
        shipmentId = shipment.object_id
        const rawRates = Array.isArray(shipment.rates) ? shipment.rates : []
        rates = rawRates
          .map(r => ({
            id: r.object_id,
            carrier: normalizeCarrier(r),
            service: r.servicelevel?.name || r.servicelevel?.token || 'Service',
            serviceToken: r.servicelevel?.token || null,
            rate: Number(r.amount) || 0,
            currency: r.currency || 'USD',
            delivery_days: r.estimated_days ?? null,
            duration_terms: r.duration_terms || null,
            attributes: r.attributes || [],
          }))
          .filter(r => enabledCarriers.includes(r.carrier))
        // If Shippo returned messages/errors and no rates at all, surface them.
        if (rates.length === 0) {
          const messages = (shipment.messages || []).map(m => m.text || m.code).filter(Boolean).join('; ')
          return handleCORS(NextResponse.json({ error: 'No live shipping rates available for this destination.', detail: messages || 'Carriers returned no rates.' }, { status: 502 }))
        }
      } catch (e) {
        return handleCORS(NextResponse.json({ error: 'Could not fetch shipping rates.', detail: String(e?.message || '').slice(0, 300) }, { status: 502 }))
      }

      // Sort by amount ascending
      rates.sort((a, b) => a.rate - b.rate)

      // Save quote records (server-side; browser only gets a public DTO).
      const expiresAt = new Date(Date.now() + 12 * 60 * 1000).toISOString()
      const now = new Date().toISOString()
      const publicRates = []
      for (const r of rates) {
        const raw = Number(r.rate) || 0
        const applied = applyShippingRules(raw, settings, subtotal)
        const quoteId = uuidv4()
        const record = {
          id: quoteId,
          provider: 'shippo',
          rateId: r.id, shipmentId, mock: false,
          carrier: r.carrier, service: r.service, serviceToken: r.serviceToken,
          rawAmount: raw, customerAmount: applied.customerAmount, subsidy: applied.subsidy,
          deliveryDays: r.delivery_days ?? null,
          durationTerms: r.duration_terms || null,
          fingerprint: fp, parcelSnapshot: primaryParcel,
          destSnapshot: { c: dest.city, st: dest.state, z: dest.zip },
          used: false, createdAt: now, expiresAt,
        }
        await db.collection('shipping_quotes').insertOne(record)
        publicRates.push({
          quoteId, carrier: r.carrier, service: r.service,
          amount: applied.customerAmount,
          deliveryDays: r.delivery_days ?? null,
          durationTerms: r.duration_terms || null,
          isMock: false,
        })
      }

      return handleCORS(NextResponse.json({
        ok: true, rates: publicRates, mock: false, mode: shippoMode(),
        fingerprint: fp, requiresShipping: true, expiresAt,
      }))
    }

    // ---- Public: Validate a quote (used by checkout to confirm before Stripe) ----
    if (route === '/shipping/validate-quote' && method === 'POST') {
      const b = await request.json().catch(() => ({}))
      const q = await db.collection('shipping_quotes').findOne({ id: String(b.quoteId || '') })
      if (!q) return handleCORS(NextResponse.json({ ok: false, reason: 'Quote not found. Please recalculate shipping.' }, { status: 404 }))
      if (new Date(q.expiresAt).getTime() < Date.now()) return handleCORS(NextResponse.json({ ok: false, reason: 'Shipping rate expired. Please recalculate shipping.' }, { status: 410 }))
      const fp = orderFingerprint(b.items || [], normalizeAddress(b.address))
      if (fp !== q.fingerprint) return handleCORS(NextResponse.json({ ok: false, reason: 'Cart or address changed. Please recalculate shipping.' }, { status: 409 }))
      return handleCORS(NextResponse.json({
        ok: true,
        rate: { carrier: q.carrier, service: q.service, amount: q.customerAmount, deliveryDays: q.deliveryDays, isMock: !!q.mock },
      }))
    }

    // ============================================================================
    // ===== PHASE 5B · Labels, Tracking, Webhook, Inventory ======================
    // ============================================================================
    // Helper: adjust variant stock (idempotent per order via inventory_transactions log).
    async function decrementInventoryForOrder(order) {
      if (!order || !order.items) return { changed: 0 }
      const already = await db.collection('inventory_transactions').findOne({ orderId: order.id, changeType: 'decrement' })
      if (already) return { changed: 0, skipped: 'idempotent' }
      let changed = 0
      const txs = []
      for (const it of order.items) {
        if (it.type !== 'shop' || !it.shopProductId) continue
        const p = await db.collection('shop_products').findOne({ id: it.shopProductId })
        if (!p || p.trackInventory !== true) continue
        const key = `${it.colorId || 'default'}::${it.size || 'default'}`
        const currentInv = p.inventory || {}
        const prev = Number(currentInv[key] || 0)
        const dec = Number(it.quantity || 1)
        const next = Math.max(0, prev - dec)
        await db.collection('shop_products').updateOne({ id: p.id }, { $set: { [`inventory.${key}`]: next, updatedAt: new Date().toISOString() }, $inc: { salesCount: dec } })
        txs.push({ id: uuidv4(), orderId: order.id, productId: p.id, variantKey: key, changeType: 'decrement', quantity: dec, previousStock: prev, newStock: next, reason: 'payment_confirmed', createdAt: new Date().toISOString() })
        changed++
      }
      if (txs.length) await db.collection('inventory_transactions').insertMany(txs)
      return { changed }
    }
    async function restoreInventoryForOrder(order, reason = 'cancelled') {
      if (!order || !order.items) return { changed: 0 }
      const already = await db.collection('inventory_transactions').findOne({ orderId: order.id, changeType: 'restore' })
      if (already) return { changed: 0, skipped: 'idempotent' }
      let changed = 0
      const txs = []
      for (const it of order.items) {
        if (it.type !== 'shop' || !it.shopProductId) continue
        const p = await db.collection('shop_products').findOne({ id: it.shopProductId })
        if (!p || p.trackInventory !== true) continue
        const key = `${it.colorId || 'default'}::${it.size || 'default'}`
        const currentInv = p.inventory || {}
        const prev = Number(currentInv[key] || 0)
        const inc = Number(it.quantity || 1)
        const next = prev + inc
        await db.collection('shop_products').updateOne({ id: p.id }, { $set: { [`inventory.${key}`]: next, updatedAt: new Date().toISOString() }, $inc: { salesCount: -inc } })
        txs.push({ id: uuidv4(), orderId: order.id, productId: p.id, variantKey: key, changeType: 'restore', quantity: inc, previousStock: prev, newStock: next, reason, createdAt: new Date().toISOString() })
        changed++
      }
      if (txs.length) await db.collection('inventory_transactions').insertMany(txs)
      return { changed }
    }

    // ---- Admin: Create shipping label (Shippo) ----
    const labelBuyMatch = route.match(/^\/admin\/orders\/([\w-]+)\/create-label$/)
    if (labelBuyMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const order = await db.collection('orders').findOne({ id: labelBuyMatch[1] })
      if (!order) return handleCORS(NextResponse.json({ error: 'Order not found' }, { status: 404 }))
      if (order.deliveryMethod === 'local_pickup') return handleCORS(NextResponse.json({ error: 'Local pickup orders do not need a shipping label.' }, { status: 400 }))
      if (order.status !== 'paid' && order.paymentStatus !== 'paid') return handleCORS(NextResponse.json({ error: 'Order must be paid before creating a label.' }, { status: 400 }))
      if (order.labelUrl && order.labelVoidStatus !== 'voided') return handleCORS(NextResponse.json({ error: 'Shipping label already exists for this order.' }, { status: 409 }))
      const rateObjectId = order.shippoRateId || order.easypostRateId
      if (!rateObjectId) return handleCORS(NextResponse.json({ error: 'Shipping quote is missing on this order. Ask the customer to re-checkout with a fresh shipping quote.' }, { status: 400 }))

      const settings = await getShippingSettings(db)
      let labelData
      if (!shippoConfigured()) return handleCORS(NextResponse.json({ error: 'Shippo is not configured.' }, { status: 503 }))

      try {
        const tx = await shippoBuyLabel(rateObjectId, { labelFileType: settings.labelFormat || 'PDF' })
        if (tx.status && String(tx.status).toUpperCase() !== 'SUCCESS') {
          const msg = (tx.messages || []).map(m => m.text || m.code).filter(Boolean).join('; ')
          return handleCORS(NextResponse.json({ error: 'Shipping label could not be purchased.', detail: msg || tx.status }, { status: 502 }))
        }
        labelData = {
          labelUrl: tx.label_url,
          labelFormat: tx.label_file_type || (settings.labelFormat || 'PDF'),
          trackingCode: tx.tracking_number,
          trackingUrl: tx.tracking_url_provider || null,
          shippoTransactionId: tx.object_id,
          shippoTrackerId: null,
          labelPostageCost: Number(order.shippingQuoteSnapshot?.actualCost) || Number(order.shippingAmount) || null,
          isMock: false,
        }
      } catch (e) {
        return handleCORS(NextResponse.json({ error: 'Shipping label could not be created.', detail: String(e?.message || '').slice(0, 300) }, { status: 502 }))
      }

      const now = new Date().toISOString()
      await db.collection('orders').updateOne({ id: order.id }, { $set: {
        ...labelData,
        labelPurchasedAt: now,
        labelVoidStatus: null,
        trackingStatus: 'pre_transit',
        shipmentStatus: 'Label Created',
        updatedAt: now,
      }})
      // Send tracking email using existing mailer (fire and forget)
      if (settings.autoEmailTracking !== false && (order.contact?.email || order.customerEmail)) {
        const to = order.contact?.email || order.customerEmail
        const subject = 'Your Nomadz Gear Order Has Shipped'
        const trackHref = labelData.trackingUrl || '#'
        const bodyHtml = `
          <p>Hi ${(order.contact?.name || 'there').split(' ')[0]},</p>
          <p>Great news — your order <b>${order.code}</b> has shipped!</p>
          <table cellpadding="6" style="border-collapse:collapse;">
            <tr><td><b>Carrier</b></td><td>${order.shippingCarrier || 'USPS'}</td></tr>
            <tr><td><b>Service</b></td><td>${order.shippingService || ''}</td></tr>
            <tr><td><b>Tracking Number</b></td><td><code>${labelData.trackingCode}</code></td></tr>
            ${order.shippingEstimateDays ? `<tr><td><b>Estimated Delivery</b></td><td>${order.shippingEstimateDays} business days</td></tr>` : ''}
          </table>
          <p style="margin:20px 0;"><a href="${trackHref}" style="display:inline-block;background:#A52443;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;">Track Package →</a></p>
          <p>Questions? Reply to this email — we're here to help.</p>
        `
        sendEmail({ to, subject, html: wrapHtmlEmail({ subject, bodyHtml, previewText: `Tracking ${labelData.trackingCode}` }) }).catch(() => {})
        await db.collection('orders').updateOne({ id: order.id }, { $set: { trackingEmailSentAt: now } })
      }
      return handleCORS(NextResponse.json({ ok: true, ...labelData }))
    }

    // ---- Admin: Void shipping label (Shippo) ----
    const labelVoidMatch = route.match(/^\/admin\/orders\/([\w-]+)\/void-label$/)
    if (labelVoidMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const order = await db.collection('orders').findOne({ id: labelVoidMatch[1] })
      if (!order) return handleCORS(NextResponse.json({ error: 'Order not found' }, { status: 404 }))
      if (!order.labelUrl) return handleCORS(NextResponse.json({ error: 'No label to void.' }, { status: 400 }))
      if (order.labelVoidStatus === 'voided') return handleCORS(NextResponse.json({ error: 'Label already voided.' }, { status: 409 }))
      if (!shippoConfigured()) return handleCORS(NextResponse.json({ error: 'Shippo is not configured.' }, { status: 503 }))
      const now = new Date().toISOString()
      try {
        await db.collection('orders').updateOne({ id: order.id }, { $set: { labelVoidStatus: 'void_requested', updatedAt: now } })
        if (order.shippoTransactionId) await shippoVoidLabel(order.shippoTransactionId)
        await db.collection('orders').updateOne({ id: order.id }, { $set: { labelVoidStatus: 'voided', labelVoidedAt: new Date().toISOString(), labelUrl: null, updatedAt: new Date().toISOString() } })
        return handleCORS(NextResponse.json({ ok: true }))
      } catch (e) {
        await db.collection('orders').updateOne({ id: order.id }, { $set: { labelVoidStatus: 'void_failed', labelVoidError: String(e?.message || '').slice(0, 200), updatedAt: new Date().toISOString() } })
        return handleCORS(NextResponse.json({ error: 'Label void failed. ' + (e?.message || '').slice(0, 200) }, { status: 502 }))
      }
    }

    // ---- Admin: Resend tracking email ----
    const resendTrkMatch = route.match(/^\/admin\/orders\/([\w-]+)\/resend-tracking$/)
    if (resendTrkMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const order = await db.collection('orders').findOne({ id: resendTrkMatch[1] })
      if (!order?.trackingCode) return handleCORS(NextResponse.json({ error: 'No tracking on this order.' }, { status: 400 }))
      const to = order.contact?.email || order.customerEmail
      if (!to) return handleCORS(NextResponse.json({ error: 'No customer email on file.' }, { status: 400 }))
      const subject = 'Your Nomadz Gear Order Tracking (Resent)'
      const bodyHtml = `<p>Hi ${(order.contact?.name || 'there').split(' ')[0]},</p>
        <p>Here is the tracking info for order <b>${order.code}</b>:</p>
        <p><b>Tracking Number:</b> <code>${order.trackingCode}</code><br/><b>Carrier:</b> ${order.shippingCarrier}<br/><b>Service:</b> ${order.shippingService || ''}</p>
        ${order.trackingUrl ? `<p><a href="${order.trackingUrl}" style="display:inline-block;background:#A52443;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;">Track Package →</a></p>` : ''}`
      await sendEmail({ to, subject, html: wrapHtmlEmail({ subject, bodyHtml }) })
      await db.collection('orders').updateOne({ id: order.id }, { $set: { trackingEmailSentAt: new Date().toISOString() } })
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // ---- Admin: Signed label URL (secure download — never exposed to customer) ----
    const labelUrlMatch = route.match(/^\/admin\/orders\/([\w-]+)\/label-url$/)
    if (labelUrlMatch && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const order = await db.collection('orders').findOne({ id: labelUrlMatch[1] })
      if (!order?.labelUrl) return handleCORS(NextResponse.json({ error: 'No label available.' }, { status: 404 }))
      return handleCORS(NextResponse.json({ url: order.labelUrl, format: order.labelFormat || 'PDF' }))
    }

    // ---- Shippo Webhook ----
    // Endpoint URL to add in Shippo dashboard: ${NEXT_PUBLIC_BASE_URL}/api/webhooks/shippo
    // Signature header: X-Shippo-Signature (HMAC-SHA256 hex digest of raw body).
    if (route === '/webhooks/shippo' && method === 'POST') {
      const raw = await request.text()
      const secret = process.env.SHIPPO_WEBHOOK_SECRET || ''
      const sig = request.headers.get('x-shippo-signature') || request.headers.get('X-Shippo-Signature') || ''
      if (secret && !verifyShippoWebhook(raw, sig, secret)) {
        return handleCORS(NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 }))
      }
      let event
      try { event = JSON.parse(raw) } catch (_e) { return handleCORS(NextResponse.json({ error: 'Bad JSON' }, { status: 400 })) }
      const eventId = event?.event_id || event?.data?.object_id || uuidv4()
      const seen = await db.collection('webhook_events').findOne({ id: eventId })
      if (seen) return handleCORS(NextResponse.json({ ok: true, duplicate: true }))
      await db.collection('webhook_events').insertOne({ id: eventId, source: 'shippo', event: event?.event || null, receivedAt: new Date().toISOString(), payload: event })

      // Shippo tracking events → sync status onto matching order
      const tracker = event?.data || {}
      const trackingNumber = tracker?.tracking_number
      if (trackingNumber) {
        const rawStatus = String(tracker.tracking_status?.status || tracker.status || 'unknown').toLowerCase()
        const order = await db.collection('orders').findOne({ trackingCode: trackingNumber })
        if (order) {
          const patch = {
            trackingStatus: rawStatus,
            shipmentStatus: rawStatus.replace(/_/g, ' ').replace(/\b\w/g, s => s.toUpperCase()),
            trackingUrl: tracker.tracking_url_provider || order.trackingUrl,
            updatedAt: new Date().toISOString(),
          }
          // Phase 9: When Shippo reports the shipment as delivered, promote the
          // order status to `delivered` so the review-request trigger below
          // can fire (and the admin sees the correct lifecycle stage).
          if (rawStatus === 'delivered' && order.status !== 'delivered') {
            patch.status = 'delivered'
            patch.deliveredAt = new Date().toISOString()
          }
          const evs = tracker.tracking_history || []
          if (evs.length) patch.shipmentEvents = evs
          await db.collection('orders').updateOne({ id: order.id }, { $set: patch, $push: { shipmentEventLog: { status: rawStatus, receivedAt: new Date().toISOString() } } })
          if ((rawStatus === 'delivered' || rawStatus === 'out_for_delivery') && order.contact?.email) {
            const emailKey = rawStatus === 'delivered' ? 'delivered' : 'out_for_delivery'
            const already = await db.collection('shipment_email_log').findOne({ orderId: order.id, status: emailKey })
            if (!already) {
              const subject = emailKey === 'delivered' ? 'Delivered! Your Nomadz Gear order has arrived' : 'Out for Delivery — Your Nomadz Gear order arrives today'
              const body = `<p>Hi ${(order.contact?.name || 'there').split(' ')[0]},</p><p>Order <b>${order.code}</b> · Tracking <code>${order.trackingCode}</code></p>${order.trackingUrl ? `<p><a href="${order.trackingUrl}">View tracking</a></p>` : ''}`
              sendEmail({ to: order.contact.email, subject, html: wrapHtmlEmail({ subject, bodyHtml: body }), meta: { emailType: emailKey === 'delivered' ? 'delivered_notification' : 'out_for_delivery', orderCode: order.code, orderId: order.id } }).catch(() => {})
              await db.collection('shipment_email_log').insertOne({ orderId: order.id, status: emailKey, sentAt: new Date().toISOString() })
            }
          }
          // Phase 9: Trigger the review request exactly once when Shippo confirms delivered.
          // Idempotency is enforced inside triggerReviewRequest via reviewRequestSentAt.
          if (rawStatus === 'delivered') {
            triggerReviewRequest({ ...order, status: 'delivered' }, 'shippo_webhook').catch(() => {})
          }
        }
      }
      return handleCORS(NextResponse.json({ ok: true }))
    }

    // ---- Inventory: Low stock report ----
    if (route === '/admin/inventory/low-stock' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const products = await db.collection('shop_products').find({ trackInventory: true, status: { $in: ['published', 'sold_out'] } }).toArray()
      const rows = []
      for (const p of products) {
        const threshold = Number(p.lowStockThreshold) || 3
        const inv = p.inventory || {}
        for (const key of Object.keys(inv)) {
          const stock = Number(inv[key]) || 0
          if (stock <= threshold) rows.push({ productId: p.id, title: p.title, sku: p.sku, variantKey: key, stock, threshold })
        }
      }
      return handleCORS(NextResponse.json({ items: rows }))
    }

    // ---- Inventory: Transaction log for an order ----
    const invLogMatch = route.match(/^\/admin\/orders\/([\w-]+)\/inventory-log$/)
    if (invLogMatch && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const rows = await db.collection('inventory_transactions').find({ orderId: invLogMatch[1] }).sort({ createdAt: 1 }).toArray()
      return handleCORS(NextResponse.json({ transactions: rows.map(({ _id, ...r }) => r) }))
    }

    // ---------- Private print file upload ----------
    // Uses Cloudinary type: 'authenticated' so the resource is NOT accessible via
    // its public secure_url. Admins retrieve a short-lived signed URL via
    // /admin/shop/print-file-url. Customers can never reach these assets.
    if (route === '/admin/upload-print-file' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      if (!process.env.CLOUDINARY_CLOUD_NAME) return handleCORS(NextResponse.json({ error: 'Cloudinary is not configured.' }, { status: 500 }))
      const body = await request.json().catch(() => ({}))
      const dataUrl = String(body.dataUrl || '')
      const originalName = String(body.originalName || 'print-file')
      if (!dataUrl.startsWith('data:')) return handleCORS(NextResponse.json({ error: 'Invalid file data.' }, { status: 400 }))
      if (dataUrl.length > 100 * 1024 * 1024 * 1.4) return handleCORS(NextResponse.json({ error: 'File too large (max 100MB).' }, { status: 400 }))
      try {
        const res = await cloudinary.uploader.upload(dataUrl, {
          folder: 'nomadz-gear/shop-print-files',
          resource_type: 'auto',
          type: 'authenticated',          // <-- critical: private access
          overwrite: false,
          use_filename: false,
          unique_filename: true,
        })
        return handleCORS(NextResponse.json({
          ok: true,
          file: {
            publicId: res.public_id,
            resourceType: res.resource_type,
            format: res.format,
            bytes: res.bytes,
            originalName,
            uploadedAt: new Date().toISOString(),
          },
        }))
      } catch (e) {
        console.error('Print file upload failed', e)
        return handleCORS(NextResponse.json({ error: 'Upload failed. ' + (e?.message || '') }, { status: 500 }))
      }
    }

    // Admin — generate a short-lived signed URL to download a private print file
    if (route === '/admin/shop/print-file-url' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const publicId = String(body.publicId || '')
      const resourceType = String(body.resourceType || 'image')
      if (!publicId) return handleCORS(NextResponse.json({ error: 'publicId required' }, { status: 400 }))
      try {
        // 15-minute signed URL, admin-only
        const expiresAt = Math.floor(Date.now() / 1000) + 15 * 60
        const url = cloudinary.utils.private_download_url
          ? cloudinary.utils.private_download_url(publicId, body.format || '', {
              resource_type: resourceType,
              type: 'authenticated',
              expires_at: expiresAt,
              attachment: true,
            })
          : cloudinary.url(publicId, {
              resource_type: resourceType,
              type: 'authenticated',
              sign_url: true,
              secure: true,
              expires_at: expiresAt,
            })
        return handleCORS(NextResponse.json({ ok: true, url, expiresAt }))
      } catch (e) {
        return handleCORS(NextResponse.json({ error: 'Signed URL failed. ' + (e?.message || '') }, { status: 500 }))
      }
    }

    // ---------- Shop Products CRUD ----------
    // List (admin) with search / filter / sort / pagination
    if (route === '/admin/shop/products' && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const url = new URL(request.url)
      const q = String(url.searchParams.get('q') || '').trim().toLowerCase()
      const categoryId = url.searchParams.get('categoryId') || ''
      const status = url.searchParams.get('status') || ''
      const sort = url.searchParams.get('sort') || 'newest'
      const page = Math.max(1, parseInt(url.searchParams.get('page') || '1'))
      const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '20')))
      const skip = (page - 1) * limit

      const filter = {}
      // exclude archived unless explicitly requested
      if (status) filter.status = status
      else filter.status = { $ne: 'archived' }
      if (categoryId) filter.categoryId = categoryId
      if (q) {
        filter.$or = [
          { title: { $regex: q, $options: 'i' } },
          { sku:   { $regex: q, $options: 'i' } },
          { slug:  { $regex: q, $options: 'i' } },
          { tags:  { $regex: q, $options: 'i' } },
        ]
      }

      const sortMap = {
        newest:      { createdAt: -1 },
        oldest:      { createdAt: 1 },
        title_az:    { title: 1 },
        title_za:    { title: -1 },
        price_asc:   { basePrice: 1 },
        price_desc:  { basePrice: -1 },
        best_selling:{ salesCount: -1 },
      }
      const sortBy = sortMap[sort] || sortMap.newest

      const [rows, total] = await Promise.all([
        db.collection('shop_products').find(filter).sort(sortBy).skip(skip).limit(limit).toArray(),
        db.collection('shop_products').countDocuments(filter),
      ])
      return handleCORS(NextResponse.json({
        products: rows.map(({ _id, internalNotes, productionNotes, designFile, frontPrintFile, backPrintFile, sleevePrintFile, cost, ...r }) => ({
          ...r,
          // return light "hasPrintFile" flags but not the publicIds in the list
          hasDesignFile: !!designFile?.publicId,
          hasFrontPrintFile: !!frontPrintFile?.publicId,
          hasBackPrintFile: !!backPrintFile?.publicId,
          hasSleevePrintFile: !!sleevePrintFile?.publicId,
        })),
        page, limit, total,
        pages: Math.max(1, Math.ceil(total / limit)),
      }))
    }

    // Create
    if (route === '/admin/shop/products' && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const { ok, errors, clean } = validateShopProduct(body, { partial: false })
      if (!ok) return handleCORS(NextResponse.json({ error: 'Validation failed', errors }, { status: 400 }))

      // Slug: use provided or derive from title; enforce uniqueness
      let slug = clean.slug || shopSlugify(clean.title)
      if (!slug) return handleCORS(NextResponse.json({ error: 'Could not derive slug from title.' }, { status: 400 }))
      const slugConflict = await db.collection('shop_products').findOne({ slug })
      if (slugConflict) {
        // auto-suffix to keep the flow smooth (Phase 1)
        let n = 2
        while (await db.collection('shop_products').findOne({ slug: `${slug}-${n}` })) n++
        slug = `${slug}-${n}`
      }

      const sku = await generateShopSku(db)

      // Optionally denorm categoryName
      let categoryName = ''
      if (body.categoryId) {
        const cat = await db.collection('shop_categories').findOne({ id: body.categoryId })
        if (cat) categoryName = cat.name
      }

      const now = new Date().toISOString()
      const doc = {
        ...defaultShopProduct(),
        ...body,          // caller-provided fields overwrite defaults
        ...clean,         // sanitized primitives
        id: uuidv4(),
        slug,
        sku,
        categoryName,
        publishedAt: clean.status === 'published' ? now : null,
        createdAt: now,
        updatedAt: now,
        createdBy: getAdminUser()?.u || 'admin',
      }

      await db.collection('shop_products').insertOne(doc)
      const { _id, ...out } = doc
      return handleCORS(NextResponse.json(out))
    }

    // Single-product routes (get / update / delete)
    const spIdMatch = route.match(/^\/admin\/shop\/products\/([\w-]+)$/)
    if (spIdMatch && method === 'GET') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const p = await db.collection('shop_products').findOne({ id: spIdMatch[1] })
      if (!p) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      const { _id, ...out } = p
      return handleCORS(NextResponse.json(out))
    }
    if (spIdMatch && method === 'PATCH') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const body = await request.json().catch(() => ({}))
      const existing = await db.collection('shop_products').findOne({ id: spIdMatch[1] })
      if (!existing) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))

      const { ok, errors, clean } = validateShopProduct({ ...existing, ...body }, { partial: true })
      if (!ok) return handleCORS(NextResponse.json({ error: 'Validation failed', errors }, { status: 400 }))

      // Slug uniqueness (if changed)
      let slug = existing.slug
      if (body.slug != null && body.slug !== existing.slug) {
        const target = shopSlugify(body.slug)
        if (!target) return handleCORS(NextResponse.json({ error: 'Invalid slug' }, { status: 400 }))
        const conflict = await db.collection('shop_products').findOne({ slug: target, id: { $ne: existing.id } })
        if (conflict) return handleCORS(NextResponse.json({ error: 'Slug already in use.' }, { status: 409 }))
        slug = target
      }

      // Category denorm
      let categoryName = existing.categoryName || ''
      if (body.categoryId !== undefined && body.categoryId !== existing.categoryId) {
        if (body.categoryId) {
          const cat = await db.collection('shop_categories').findOne({ id: body.categoryId })
          categoryName = cat?.name || ''
        } else categoryName = ''
      }

      // Status transitions — publishedAt bookkeeping
      let publishedAt = existing.publishedAt || null
      if (body.status && body.status !== existing.status) {
        if (body.status === 'published' && !publishedAt) publishedAt = new Date().toISOString()
      }

      const patch = { ...body, ...clean, slug, categoryName, publishedAt, updatedAt: new Date().toISOString() }
      // Never allow SKU/createdAt to change via PATCH
      delete patch.sku
      delete patch.createdAt
      delete patch.id
      delete patch._id

      await db.collection('shop_products').updateOne({ id: existing.id }, { $set: patch })
      const fresh = await db.collection('shop_products').findOne({ id: existing.id })
      const { _id, ...out } = fresh
      return handleCORS(NextResponse.json(out))
    }
    if (spIdMatch && method === 'DELETE') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const url = new URL(request.url)
      const hard = url.searchParams.get('hard') === '1'
      const existing = await db.collection('shop_products').findOne({ id: spIdMatch[1] })
      if (!existing) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))

      if (hard) {
        // Hard delete blocked if referenced by any active order (per PRD §9)
        const refs = await db.collection('orders').countDocuments({ 'items.shopProductId': existing.id })
        if (refs > 0) return handleCORS(NextResponse.json({ error: `This product is referenced by ${refs} order(s). Archive it instead.` }, { status: 409 }))
        await db.collection('shop_products').deleteOne({ id: existing.id })
        return handleCORS(NextResponse.json({ ok: true, deleted: true }))
      }
      // Soft delete → archive
      await db.collection('shop_products').updateOne({ id: existing.id }, { $set: { status: 'archived', updatedAt: new Date().toISOString() } })
      return handleCORS(NextResponse.json({ ok: true, archived: true }))
    }

    // Action endpoints (publish / unpublish / archive / duplicate)
    const spActionMatch = route.match(/^\/admin\/shop\/products\/([\w-]+)\/(publish|unpublish|archive|duplicate|restore)$/)
    if (spActionMatch && method === 'POST') {
      if (!getAdminUser()) return handleCORS(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }))
      const id = spActionMatch[1]
      const action = spActionMatch[2]
      const p = await db.collection('shop_products').findOne({ id })
      if (!p) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      const now = new Date().toISOString()
      if (action === 'publish') {
        // basic pre-flight: must have title, base price and main image
        if (!p.title || !p.basePrice || p.basePrice <= 0) {
          return handleCORS(NextResponse.json({ error: 'Product needs a title and base price before publishing.' }, { status: 400 }))
        }
        await db.collection('shop_products').updateOne({ id }, { $set: { status: 'published', publishedAt: p.publishedAt || now, updatedAt: now } })
        return handleCORS(NextResponse.json({ ok: true, status: 'published' }))
      }
      if (action === 'unpublish') {
        await db.collection('shop_products').updateOne({ id }, { $set: { status: 'hidden', updatedAt: now } })
        return handleCORS(NextResponse.json({ ok: true, status: 'hidden' }))
      }
      if (action === 'archive') {
        await db.collection('shop_products').updateOne({ id }, { $set: { status: 'archived', updatedAt: now } })
        return handleCORS(NextResponse.json({ ok: true, status: 'archived' }))
      }
      if (action === 'restore') {
        await db.collection('shop_products').updateOne({ id }, { $set: { status: 'draft', updatedAt: now } })
        return handleCORS(NextResponse.json({ ok: true, status: 'draft' }))
      }
      if (action === 'duplicate') {
        // deep-clone, new id + sku + slug, force draft
        const { _id, ...clone } = p
        const sku = await generateShopSku(db)
        let slug = `${p.slug}-copy`
        let n = 2
        while (await db.collection('shop_products').findOne({ slug })) { slug = `${p.slug}-copy-${n}`; n++ }
        const doc = {
          ...clone,
          id: uuidv4(),
          sku,
          slug,
          title: `${p.title} (Copy)`,
          status: 'draft',
          publishedAt: null,
          salesCount: 0,
          viewCount: 0,
          ratingAvg: 0,
          ratingCount: 0,
          createdAt: now,
          updatedAt: now,
          createdBy: getAdminUser()?.u || 'admin',
        }
        await db.collection('shop_products').insertOne(doc)
        const { _id: __, ...out } = doc
        return handleCORS(NextResponse.json(out))
      }
    }
    // ---------- End Shop Products ----------

    return handleCORS(NextResponse.json({ error: `Route ${route} not found` }, { status: 404 }))
  } catch (error) {
    console.error('API Error:', error?.stack || error)
    // Surface the underlying error message so the client can display something
    // actionable instead of the generic "Internal server error". The full stack
    // is still only logged server-side.
    const msg = (error?.message && !/mongodb|mongo/i.test(error.message)) ? error.message : 'Something went wrong on our end. Please try again in a moment.'
    return handleCORS(NextResponse.json({ error: msg, code: error?.code || 'internal_error', detail: String(error) }, { status: 500 }))
  }
}

export const GET = handleRoute
export const POST = handleRoute
export const PUT = handleRoute
export const DELETE = handleRoute
export const PATCH = handleRoute
