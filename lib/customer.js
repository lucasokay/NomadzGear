'use client'
import { useEffect, useState, useCallback } from 'react'

export function useCustomer() {
  const [customer, setCustomer] = useState(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/api/auth/me', { cache: 'no-store' })
      if (r.ok) {
        const j = await r.json()
        setCustomer(j.customer || null)
      } else {
        setCustomer(null)
      }
    } catch {
      setCustomer(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  const logout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    setCustomer(null)
  }, [])

  return { customer, loading, refresh, logout }
}
