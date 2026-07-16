// Lightweight Gemini client using the REST API. No SDK needed.
const BASE = 'https://generativelanguage.googleapis.com/v1beta'
const KEY = process.env.GEMINI_API_KEY || ''

// Prefer newer models when available, degrade if quota/errors.
const TEXT_MODEL = 'gemini-flash-latest'

async function generate(model, body) {
  const r = await fetch(`${BASE}/models/${model}:generateContent?key=${KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const j = await r.json()
  if (!r.ok) {
    const err = new Error(j?.error?.message || `Gemini ${r.status}`)
    err.status = r.status
    err.detail = j
    throw err
  }
  const text = j.candidates?.[0]?.content?.parts?.map(p => p.text).filter(Boolean).join('\n') || ''
  return { text, raw: j }
}

export async function chat({ system, history = [], message, imageBase64, imageMime = 'image/png' }) {
  const contents = []
  for (const m of history) {
    contents.push({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })
  }
  const userParts = []
  if (message) userParts.push({ text: message })
  if (imageBase64) userParts.push({ inline_data: { mime_type: imageMime, data: imageBase64 } })
  contents.push({ role: 'user', parts: userParts })
  const body = {
    contents,
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    generationConfig: { temperature: 0.6, maxOutputTokens: 512 },
  }
  return generate(TEXT_MODEL, body)
}

export async function analyzeImage({ imageBase64, imageMime = 'image/png', instructions }) {
  const body = {
    contents: [{ role: 'user', parts: [{ text: instructions }, { inline_data: { mime_type: imageMime, data: imageBase64 } }] }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 2048, responseMimeType: 'application/json' },
  }
  return generate(TEXT_MODEL, body)
}

export const NOMADZ_SYSTEM_PROMPT = `You are the Nomadz Gear customer support assistant. Nomadz Gear is a premium custom apparel and DTF printing business in St. Louis, Missouri. 

Products and starting prices: Custom T-Shirts ($18), Canvas Tote Bags ($16), Canvas Wallets ($22).
Turnaround: 5–7 business days standard; 2–3 days rush (+30%).
Fulfillment: free local pickup in St. Louis, or shipping (calculated at checkout).
Accepted artwork files: PNG, JPG, SVG, PDF, AI, PSD (transparent PNG @ 300 DPI works best).
Payment methods: Stripe (card / Apple Pay / Google Pay), Venmo @ashleyvvhite, Cash App $techsnooty, Zelle 714-914-1272.

Style: warm, professional, concise (2–4 sentences unless the customer asks for detail). Never invent policies or shipping numbers you don't know — offer to escalate.
If a customer wants to design or get an instant quote, tell them to click the \"Designer Studio\" tab or visit /studio.
If a customer has a complex custom order, offer to have a human take over.

Always sign off with a friendly line. Never mention that you are an AI unless asked directly.`
