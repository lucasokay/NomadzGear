'use client'
import { useEffect, useState, useCallback } from 'react'

// Shared module-level state so that every useCustomer() hook instance stays in sync.
// Previously each component held its own local state, which caused a logout in one
// component (e.g. /account) to leave the Nav bar showing the old signed-in state.
const listeners = new Set()
let sharedCustomer = null
let hasFetched = false
let inflight = null

async function fetchMe() {
  if (inflight) return inflight
  inflight = (async () => {
    try {
      const r = await fetch('/api/auth/me', { cache: 'no-store' })
      if (r.ok) { const j = await r.json(); sharedCustomer = j.customer || null }
      else { sharedCustomer = null }
    } catch { sharedCustomer = null }
    hasFetched = true
    listeners.forEach(fn => { try { fn(sharedCustomer) } catch {} })
    return sharedCustomer
  })()
  try { return await inflight } finally { inflight = null }
}

function setSharedCustomer(next) {
  sharedCustomer = next
  hasFetched = true
  listeners.forEach(fn => { try { fn(sharedCustomer) } catch {} })
}

export function useCustomer() {
  const [customer, setCustomer] = useState(sharedCustomer)
  const [loading, setLoading] = useState(!hasFetched)

  useEffect(() => {
    // Subscribe to global auth updates so every consumer stays in sync.
    const fn = (c) => setCustomer(c)
    listeners.add(fn)
    if (!hasFetched) { fetchMe().finally(() => setLoading(false)) }
    else { setLoading(false); setCustomer(sharedCustomer) }
    return () => listeners.delete(fn)
  }, [])

  const refresh = useCallback(async () => {
    setLoading(true)
    hasFetched = false
    await fetchMe()
    setLoading(false)
  }, [])

  const logout = useCallback(async () => {
    // Fully invalidate the session server-side, then broadcast the null state to every
    // subscribed component so navigation, account pages, and studio update immediately.
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }) } catch {}
    setSharedCustomer(null)
    // Clear any client-side caches that referenced the signed-in customer.
    try {
      if (typeof window !== 'undefined') {
        // Common client-cache keys used across the app — clear defensively.
        ;['nz_customer','nz_customer_cache','nz_auth','nz_studio_draft_v1'].forEach(k => {
          try { localStorage.removeItem(k) } catch {}
          try { sessionStorage.removeItem(k) } catch {}
        })
      }
    } catch {}
  }, [])

  return { customer, loading, refresh, logout }
}

// Exposed for advanced callers (e.g. auth pages) that want to push an auth update after login.
export function setCustomerCache(next) {
  setSharedCustomer(next || null)
}
