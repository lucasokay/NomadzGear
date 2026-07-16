import { MongoClient } from 'mongodb'
import { v4 as uuidv4 } from 'uuid'
import { NextResponse } from 'next/server'
import { calcQuote, PRODUCTS, PRINT_SIZES } from '@/lib/pricing'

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

function handleCORS(response) {
  response.headers.set('Access-Control-Allow-Origin', process.env.CORS_ORIGINS || '*')
  response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  response.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  response.headers.set('Access-Control-Allow-Credentials', 'true')
  return response
}

export async function OPTIONS() {
  return handleCORS(new NextResponse(null, { status: 200 }))
}

async function handleRoute(request, { params }) {
  const { path = [] } = await params
  const route = `/${path.join('/')}`
  const method = request.method

  try {
    const db = await connectToMongo()

    if ((route === '/' || route === '/root') && method === 'GET') {
      return handleCORS(NextResponse.json({ message: 'Nomadz Gear API', ok: true }))
    }

    // Products metadata
    if (route === '/products' && method === 'GET') {
      return handleCORS(NextResponse.json({ products: PRODUCTS, printSizes: PRINT_SIZES }))
    }

    // AI-style live quote (server-authoritative)
    if (route === '/quote' && method === 'POST') {
      const body = await request.json()
      const quote = calcQuote(body)
      if (quote.error) return handleCORS(NextResponse.json(quote, { status: 400 }))
      return handleCORS(NextResponse.json(quote))
    }

    // Save a design/quote request from the studio
    if (route === '/designs' && method === 'POST') {
      const body = await request.json()
      const quote = calcQuote(body.config || {})
      const doc = {
        id: uuidv4(),
        code: 'NZ-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
        config: body.config || {},
        artwork: body.artwork || null, // { name, dataUrl (small preview), width, height }
        transform: body.transform || null, // { x, y, scale, rotation }
        mockupPreview: body.mockupPreview || null,
        contact: body.contact || null,
        quote,
        createdAt: new Date().toISOString(),
        status: 'quote_requested',
      }
      await db.collection('designs').insertOne(doc)
      const { _id, ...clean } = doc
      return handleCORS(NextResponse.json(clean))
    }

    // Fetch design by id
    const designMatch = route.match(/^\/designs\/([\w-]+)$/)
    if (designMatch && method === 'GET') {
      const id = designMatch[1]
      const doc = await db.collection('designs').findOne({ $or: [{ id }, { code: id.toUpperCase() }] })
      if (!doc) return handleCORS(NextResponse.json({ error: 'Not found' }, { status: 404 }))
      const { _id, ...clean } = doc
      return handleCORS(NextResponse.json(clean))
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
