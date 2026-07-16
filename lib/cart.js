'use client'
// Lightweight cart utilities using localStorage. Each cart item = fully customized product.
import { useEffect, useState, useCallback } from 'react'
import { v4 as uuidv4 } from 'uuid'

const KEY = 'nz_cart_v1'

function read() {
  if (typeof window === 'undefined') return []
  try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] }
}
function write(items) {
  if (typeof window === 'undefined') return
  localStorage.setItem(KEY, JSON.stringify(items))
  window.dispatchEvent(new Event('nz_cart_change'))
}

export function useCart() {
  const [items, setItems] = useState([])
  useEffect(() => {
    setItems(read())
    const onChange = () => setItems(read())
    window.addEventListener('nz_cart_change', onChange)
    window.addEventListener('storage', onChange)
    return () => {
      window.removeEventListener('nz_cart_change', onChange)
      window.removeEventListener('storage', onChange)
    }
  }, [])
  const add = useCallback((item) => {
    const next = [...read(), { id: uuidv4(), addedAt: Date.now(), ...item }]
    write(next); setItems(next)
  }, [])
  const remove = useCallback((id) => {
    const next = read().filter(x => x.id !== id)
    write(next); setItems(next)
  }, [])
  const clear = useCallback(() => { write([]); setItems([]) }, [])
  const count = items.length
  const subtotal = items.reduce((s, it) => s + (it.quote?.subtotal || 0), 0)
  const shipping = items.every(it => it.quote?.pickup) ? 0 : items.reduce((s, it) => s + (it.quote?.shipping || 0), 0)
  const total = items.reduce((s, it) => s + (it.quote?.total || 0), 0)
  return { items, add, remove, clear, count, subtotal, shipping, total }
}
