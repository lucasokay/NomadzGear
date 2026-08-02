'use client'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { Plus, Search, Loader2, Trash2, Edit3, Eye, Copy, Archive, CheckSquare, Square, ChevronDown, ChevronLeft, ChevronRight, ShoppingBag, MoreHorizontal, Upload as UploadIcon } from 'lucide-react'
import ShopSubNav from '@/components/nz/shop-subnav'

const STATUS_STYLES = {
  draft:     { label: 'Draft',     cls: 'bg-white/5 text-white/60 border-white/10' },
  published: { label: 'Active',    cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  hidden:    { label: 'Hidden',    cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  sold_out:  { label: 'Sold Out',  cls: 'bg-red-500/15 text-red-300 border-red-500/30' },
  archived:  { label: 'Archived',  cls: 'bg-white/5 text-white/40 border-white/10' },
}

function fmtMoney(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '—'
  return '$' + v.toFixed(2)
}
function fmtDate(iso) {
  if (!iso) return '—'
  try { return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) } catch { return '—' }
}

export default function ShopListClient() {
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [categories, setCategories] = useState([])

  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(1)
  const [limit] = useState(20)

  const [selected, setSelected] = useState(new Set())
  const [flash, setFlash] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const load = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ q, status, categoryId, sort, page: String(page), limit: String(limit) })
      const r = await fetch(`/api/admin/shop/products?${params}`, { credentials: 'include', cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed to load')
      setRows(j.products || [])
      setTotal(j.total || 0)
      setPages(j.pages || 1)
    } catch (e) {
      setFlash({ ok: false, msg: e.message })
    }
    setLoading(false)
  }

  const loadCategories = async () => {
    try {
      const r = await fetch('/api/admin/shop/categories', { credentials: 'include', cache: 'no-store' })
      const j = await r.json()
      setCategories(j.categories || [])
    } catch (_) { /* silent */ }
  }

  useEffect(() => { loadCategories() }, [])
  useEffect(() => { load() }, [q, status, categoryId, sort, page, limit])

  const allSelected = rows.length > 0 && rows.every(r => selected.has(r.id))
  const toggleAll = () => {
    if (allSelected) setSelected(new Set())
    else setSelected(new Set(rows.map(r => r.id)))
  }
  const toggleOne = (id) => {
    const next = new Set(selected)
    next.has(id) ? next.delete(id) : next.add(id)
    setSelected(next)
  }

  const action = async (id, act) => {
    setBusyId(id)
    try {
      const r = await fetch(`/api/admin/shop/products/${id}/${act}`, { method: 'POST', credentials: 'include' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Action failed')
      setFlash({ ok: true, msg: act === 'duplicate' ? 'Product duplicated.' : `Product ${act}ed.` })
      await load()
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setBusyId(null)
    setTimeout(() => setFlash(null), 3500)
  }

  const remove = async (id, hard = false) => {
    if (!confirm(hard ? 'Permanently delete this product? This cannot be undone.' : 'Archive this product? It will be hidden from the shop but preserved in history.')) return
    setBusyId(id)
    try {
      const r = await fetch(`/api/admin/shop/products/${id}${hard ? '?hard=1' : ''}`, { method: 'DELETE', credentials: 'include' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Delete failed')
      setFlash({ ok: true, msg: hard ? 'Product deleted.' : 'Product archived.' })
      await load()
    } catch (e) { setFlash({ ok: false, msg: e.message }) }
    setBusyId(null)
    setTimeout(() => setFlash(null), 3500)
  }

  const bulkAction = async (act) => {
    if (selected.size === 0) return
    if (!confirm(`Apply "${act}" to ${selected.size} product(s)?`)) return
    setLoading(true)
    for (const id of selected) {
      try {
        if (act === 'delete') {
          await fetch(`/api/admin/shop/products/${id}`, { method: 'DELETE', credentials: 'include' })
        } else {
          await fetch(`/api/admin/shop/products/${id}/${act}`, { method: 'POST', credentials: 'include' })
        }
      } catch (_) { /* continue */ }
    }
    setSelected(new Set())
    setFlash({ ok: true, msg: `Bulk ${act} complete.` })
    await load()
    setTimeout(() => setFlash(null), 3500)
  }

  return (
    <div className="space-y-5">
      <ShopSubNav/>
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Products · All Products</div>
          <h1 className="mt-1 text-3xl font-semibold">Pre-Designed Shop</h1>
          <p className="text-sm text-white/60 mt-1">Manage your pre-designed products and inventory.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/admin/shop/new" className="nz-primary-btn rounded-lg px-4 py-2 text-xs inline-flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5"/> Add New Product
          </Link>
        </div>
      </div>

      {flash && (
        <div className={`rounded-lg border px-4 py-2.5 text-sm ${flash.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/10 border-red-500/30 text-red-300'}`}>{flash.msg}</div>
      )}

      {/* Filters */}
      <div className="nz-card p-4">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
            <input value={q} onChange={e => { setPage(1); setQ(e.target.value) }} placeholder="Search products, SKU, slug, tags…" className="pl-9 pr-3 py-2.5 w-full bg-white/5 border border-white/10 rounded-lg text-sm outline-none focus:border-[#A52443]"/>
          </div>
          <select value={categoryId} onChange={e => { setPage(1); setCategoryId(e.target.value) }} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none">
            <option value="">All Categories</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={status} onChange={e => { setPage(1); setStatus(e.target.value) }} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none">
            <option value="">All Status</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="hidden">Hidden</option>
            <option value="sold_out">Sold Out</option>
            <option value="archived">Archived</option>
          </select>
          <select value={sort} onChange={e => setSort(e.target.value)} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none">
            <option value="newest">Sort: Newest</option>
            <option value="oldest">Sort: Oldest</option>
            <option value="title_az">Title A–Z</option>
            <option value="title_za">Title Z–A</option>
            <option value="price_asc">Price: Low → High</option>
            <option value="price_desc">Price: High → Low</option>
            <option value="best_selling">Best Selling</option>
          </select>
        </div>

        {selected.size > 0 && (
          <div className="mt-3 flex items-center gap-2 pt-3 border-t border-white/5">
            <span className="text-xs text-white/70 mr-2">{selected.size} selected</span>
            <button onClick={() => bulkAction('publish')}   className="text-xs px-3 py-1.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25">Publish</button>
            <button onClick={() => bulkAction('unpublish')} className="text-xs px-3 py-1.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 hover:bg-amber-500/25">Unpublish</button>
            <button onClick={() => bulkAction('archive')}   className="text-xs px-3 py-1.5 rounded-md bg-white/5 border border-white/15 text-white/70 hover:bg-white/10">Archive</button>
            <button onClick={() => bulkAction('delete')}    className="text-xs px-3 py-1.5 rounded-md bg-red-500/15 border border-red-500/30 text-red-300 hover:bg-red-500/25">Archive (Soft Delete)</button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="nz-card overflow-hidden">
        {loading ? (
          <div className="p-14 text-center text-white/50 text-sm inline-flex items-center gap-2 w-full justify-center"><Loader2 className="w-4 h-4 animate-spin"/> Loading products…</div>
        ) : rows.length === 0 ? (
          <div className="p-14 text-center">
            <ShoppingBag className="w-8 h-8 mx-auto text-white/30 mb-2"/>
            <div className="text-white/60 text-sm">No products yet. Click <span className="text-[#A52443] font-semibold">Add New Product</span> to create your first pre-designed shirt.</div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-[10px] uppercase tracking-widest text-white/50 border-b border-white/5">
                <tr>
                  <th className="px-3 py-3 w-8"><button onClick={toggleAll} className="text-white/50 hover:text-white">{allSelected ? <CheckSquare className="w-4 h-4"/> : <Square className="w-4 h-4"/>}</button></th>
                  <th className="text-left px-3 py-3">Product</th>
                  <th className="text-left px-3 py-3 hidden md:table-cell">SKU</th>
                  <th className="text-left px-3 py-3 hidden lg:table-cell">Category</th>
                  <th className="text-left px-3 py-3">Price</th>
                  <th className="text-left px-3 py-3">Status</th>
                  <th className="text-left px-3 py-3 hidden lg:table-cell">Sales</th>
                  <th className="text-left px-3 py-3 hidden xl:table-cell">Created</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(p => (
                  <tr key={p.id} className="border-b border-white/5 last:border-none hover:bg-white/5">
                    <td className="px-3 py-3"><button onClick={() => toggleOne(p.id)} className="text-white/50 hover:text-white">{selected.has(p.id) ? <CheckSquare className="w-4 h-4"/> : <Square className="w-4 h-4"/>}</button></td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        {p.mainImageUrl ? (
                          <img src={p.mainImageUrl} alt="" className="w-10 h-10 rounded object-cover bg-black/30"/>
                        ) : (
                          <div className="w-10 h-10 rounded bg-white/5 border border-white/10 flex items-center justify-center text-white/30"><ShoppingBag className="w-4 h-4"/></div>
                        )}
                        <div>
                          <Link href={`/admin/shop/${p.id}`} className="font-medium hover:text-[#A52443]">{p.title || <span className="text-white/40 italic">Untitled</span>}</Link>
                          <div className="text-[11px] text-white/40 font-mono">/{p.slug}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 hidden md:table-cell text-white/60 text-[11px] font-mono">{p.sku}</td>
                    <td className="px-3 py-3 hidden lg:table-cell text-white/70 text-xs">{p.categoryName || <span className="text-white/30">—</span>}</td>
                    <td className="px-3 py-3">
                      {p.salePrice ? (
                        <div>
                          <span className="text-[#A52443] font-semibold">{fmtMoney(p.salePrice)}</span>
                          <span className="ml-1 text-white/40 line-through text-xs">{fmtMoney(p.basePrice)}</span>
                        </div>
                      ) : <span className="text-white/85 font-medium">{fmtMoney(p.basePrice)}</span>}
                    </td>
                    <td className="px-3 py-3">
                      <span className={`text-[10px] px-2 py-1 rounded-full font-semibold border ${(STATUS_STYLES[p.status] || STATUS_STYLES.draft).cls}`}>
                        {(STATUS_STYLES[p.status] || STATUS_STYLES.draft).label}
                      </span>
                    </td>
                    <td className="px-3 py-3 hidden lg:table-cell text-white/60 text-xs">{p.salesCount || 0}</td>
                    <td className="px-3 py-3 hidden xl:table-cell text-white/50 text-[11px]">{fmtDate(p.createdAt)}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Link href={`/admin/shop/preview/${p.id}`} target="_blank" title="Preview" className="w-7 h-7 inline-flex items-center justify-center rounded hover:bg-white/10 text-white/60 hover:text-white"><Eye className="w-3.5 h-3.5"/></Link>
                        <Link href={`/admin/shop/${p.id}`} title="Edit" className="w-7 h-7 inline-flex items-center justify-center rounded hover:bg-white/10 text-white/60 hover:text-white"><Edit3 className="w-3.5 h-3.5"/></Link>
                        <button onClick={() => action(p.id, 'duplicate')} disabled={busyId === p.id} title="Duplicate" className="w-7 h-7 inline-flex items-center justify-center rounded hover:bg-white/10 text-white/60 hover:text-white disabled:opacity-40"><Copy className="w-3.5 h-3.5"/></button>
                        {p.status === 'published' ? (
                          <button onClick={() => action(p.id, 'unpublish')} disabled={busyId === p.id} title="Unpublish" className="text-[10px] px-2 py-1 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 disabled:opacity-40">Unpublish</button>
                        ) : (
                          <button onClick={() => action(p.id, 'publish')} disabled={busyId === p.id} title="Publish" className="text-[10px] px-2 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40">Publish</button>
                        )}
                        <button onClick={() => remove(p.id, false)} disabled={busyId === p.id} title="Archive" className="w-7 h-7 inline-flex items-center justify-center rounded hover:bg-red-500/15 text-red-400 hover:text-red-300 disabled:opacity-40"><Trash2 className="w-3.5 h-3.5"/></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {!loading && rows.length > 0 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-white/5 text-xs text-white/60">
            <div>Showing {(page - 1) * limit + 1}–{Math.min(page * limit, total)} of {total}</div>
            <div className="flex items-center gap-1.5">
              <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="w-8 h-8 rounded-lg border border-white/10 inline-flex items-center justify-center hover:bg-white/5 disabled:opacity-40"><ChevronLeft className="w-4 h-4"/></button>
              <span className="px-3 py-1 rounded-lg bg-white/5 border border-white/10 text-white">{page} / {pages}</span>
              <button disabled={page >= pages} onClick={() => setPage(p => p + 1)} className="w-8 h-8 rounded-lg border border-white/10 inline-flex items-center justify-center hover:bg-white/5 disabled:opacity-40"><ChevronRight className="w-4 h-4"/></button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
