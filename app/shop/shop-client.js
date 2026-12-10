'use client'
import Link from 'next/link'
import Image from 'next/image'
import { useEffect, useMemo, useRef, useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Search, X, Filter, ShoppingBag, Star, Heart, Eye, SlidersHorizontal, Sparkles, TrendingUp, Loader2, ArrowRight, ChevronDown } from 'lucide-react'
import NzNav from '@/components/nz/nav'
import NzFooter from '@/components/nz/footer'

const SORT_OPTIONS = [
  { value: 'featured',     label: 'Featured' },
  { value: 'newest',       label: 'Newest' },
  { value: 'best_selling', label: 'Best Selling' },
  { value: 'price_asc',    label: 'Price: Low → High' },
  { value: 'price_desc',   label: 'Price: High → Low' },
  { value: 'title_az',     label: 'A–Z' },
]

const WISHLIST_KEY = 'nz_wishlist_v1'

function useWishlist() {
  const [ids, setIds] = useState([])
  useEffect(() => {
    try { setIds(JSON.parse(localStorage.getItem(WISHLIST_KEY) || '[]')) } catch (_e) { /* silent */ }
  }, [])
  const toggle = (id) => {
    setIds(prev => {
      const next = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
      try { localStorage.setItem(WISHLIST_KEY, JSON.stringify(next)) } catch (_e) { /* silent */ }
      return next
    })
  }
  return { ids, toggle, has: (id) => ids.includes(id) }
}

function fmtMoney(n) { const v = Number(n); return Number.isFinite(v) ? '$' + v.toFixed(2) : '—' }

// ---- URL / State sync helpers ----
function readFromSearchParams(sp) {
  return {
    q:          sp.get('q') || '',
    category:   sp.get('category') || '',
    color:      sp.get('color') || '',      // csv of hex
    size:       sp.get('size') || '',
    priceMin:   sp.get('priceMin') || '',
    priceMax:   sp.get('priceMax') || '',
    availability: sp.get('availability') || '',
    featured:   sp.get('featured') === '1',
    bestSeller: sp.get('bestSeller') === '1',
    newArrival: sp.get('newArrival') === '1',
    onSale:     sp.get('onSale') === '1',
    sort:       sp.get('sort') || 'featured',
    page:       parseInt(sp.get('page') || '1'),
  }
}
function stateToQuery(s) {
  const p = new URLSearchParams()
  if (s.q) p.set('q', s.q)
  if (s.category) p.set('category', s.category)
  if (s.color) p.set('color', s.color)
  if (s.size) p.set('size', s.size)
  if (s.priceMin) p.set('priceMin', s.priceMin)
  if (s.priceMax) p.set('priceMax', s.priceMax)
  if (s.availability) p.set('availability', s.availability)
  if (s.featured) p.set('featured', '1')
  if (s.bestSeller) p.set('bestSeller', '1')
  if (s.newArrival) p.set('newArrival', '1')
  if (s.onSale) p.set('onSale', '1')
  if (s.sort && s.sort !== 'featured') p.set('sort', s.sort)
  if (s.page > 1) p.set('page', String(s.page))
  return p.toString()
}

function ShopContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const wishlist = useWishlist()

  const [state, setState] = useState(() => readFromSearchParams(searchParams))
  const [searchInput, setSearchInput] = useState(state.q)

  const [products, setProducts] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [priceRange, setPriceRange] = useState({ min: 0, max: 100 })
  const [loading, setLoading] = useState(true)
  const [initialLoad, setInitialLoad] = useState(true)

  const [categories, setCategories] = useState([])
  const [colors, setColors] = useState([])
  const [sizes, setSizes] = useState([])

  const [showMobileFilters, setShowMobileFilters] = useState(false)

  // Load taxonomy once
  useEffect(() => {
    (async () => {
      const [cats, cols, szs] = await Promise.all([
        fetch('/api/shop/categories', { cache: 'no-store' }).then(r => r.json()).catch(() => ({ categories: [] })),
        fetch('/api/shop/colors',     { cache: 'no-store' }).then(r => r.json()).catch(() => ({ colors: [] })),
        fetch('/api/shop/sizes',      { cache: 'no-store' }).then(r => r.json()).catch(() => ({ sizes: [] })),
      ])
      setCategories(cats.categories || [])
      setColors(cols.colors || [])
      setSizes(szs.sizes || [])
    })()
  }, [])

  // Debounced search (typing in the search box updates URL after 350ms)
  useEffect(() => {
    if (searchInput === state.q) return
    const t = setTimeout(() => {
      setState(s => ({ ...s, q: searchInput, page: 1 }))
    }, 350)
    return () => clearTimeout(t)
  }, [searchInput, state.q])

  // Fetch products when state changes; also sync URL
  useEffect(() => {
    // Push URL
    const query = stateToQuery(state)
    const url = query ? `/shop?${query}` : '/shop'
    // Only push if it differs
    if (typeof window !== 'undefined' && window.location.pathname + window.location.search !== url) {
      router.replace(url, { scroll: false })
    }
    // Fetch
    setLoading(true)
    const params = new URLSearchParams()
    Object.entries({
      q: state.q, category: state.category, color: state.color, size: state.size,
      priceMin: state.priceMin, priceMax: state.priceMax, availability: state.availability,
      featured: state.featured ? '1' : '', bestSeller: state.bestSeller ? '1' : '',
      newArrival: state.newArrival ? '1' : '', onSale: state.onSale ? '1' : '',
      sort: state.sort, page: String(state.page), limit: '24',
    }).forEach(([k, v]) => { if (v) params.set(k, v) })

    fetch(`/api/shop/products?${params.toString()}`, { cache: 'no-store' })
      .then(r => r.json())
      .then(j => {
        setProducts(j.products || [])
        setTotal(j.total || 0)
        setPages(j.pages || 1)
        setPriceRange(prev => (initialLoad && j.priceRange ? j.priceRange : prev))
      })
      .catch(() => { setProducts([]); setTotal(0); setPages(1) })
      .finally(() => { setLoading(false); setInitialLoad(false) })
  }, [state])

  const toggleFilter = (key, value) => {
    setState(s => ({ ...s, [key]: s[key] === value ? '' : value, page: 1 }))
  }
  const toggleFlag = (key) => setState(s => ({ ...s, [key]: !s[key], page: 1 }))

  const toggleColorHex = (hex) => {
    const current = state.color ? state.color.split(',').filter(Boolean) : []
    const next = current.includes(hex) ? current.filter(x => x !== hex) : [...current, hex]
    setState(s => ({ ...s, color: next.join(','), page: 1 }))
  }
  const toggleSizeCode = (code) => {
    const current = state.size ? state.size.split(',').filter(Boolean) : []
    const next = current.includes(code) ? current.filter(x => x !== code) : [...current, code]
    setState(s => ({ ...s, size: next.join(','), page: 1 }))
  }

  const clearAll = () => {
    setSearchInput('')
    setState({ q: '', category: '', color: '', size: '', priceMin: '', priceMax: '', availability: '', featured: false, bestSeller: false, newArrival: false, onSale: false, sort: 'featured', page: 1 })
  }

  const activeFilterCount = useMemo(() => {
    let n = 0
    if (state.q) n++
    if (state.category) n++
    if (state.color) n += state.color.split(',').filter(Boolean).length
    if (state.size) n += state.size.split(',').filter(Boolean).length
    if (state.priceMin || state.priceMax) n++
    if (state.availability) n++
    if (state.featured) n++
    if (state.bestSeller) n++
    if (state.newArrival) n++
    if (state.onSale) n++
    return n
  }, [state])

  const activeColors = new Set((state.color || '').split(',').filter(Boolean))
  const activeSizes  = new Set((state.size || '').split(',').filter(Boolean))

  return (
    <div className="min-h-screen bg-black text-white">
      <NzNav/>

      {/* Hero */}
      <section className="relative pt-24 md:pt-28 pb-10 md:pb-14 px-5">
        <div className="max-w-7xl mx-auto">
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#1a0710] via-[#0a0407] to-black">
            {/* Ambient glow */}
            <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full opacity-30 blur-3xl" style={{ background: 'radial-gradient(circle, #A52443 0%, transparent 70%)' }}/>
            <div className="absolute -bottom-32 -left-32 w-96 h-96 rounded-full opacity-20 blur-3xl" style={{ background: 'radial-gradient(circle, #7A1028 0%, transparent 70%)' }}/>
            <div className="relative grid md:grid-cols-[1fr_400px] lg:grid-cols-[1fr_460px] gap-6 md:gap-10 p-8 md:p-14 items-center">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full bg-[#A52443]/20 border border-[#A52443]/40 px-3 py-1 text-[10px] tracking-[0.28em] font-semibold uppercase text-[#f5c4d0] mb-4">
                  <Sparkles className="w-3 h-3"/> Ready to Ship · Made in St. Louis
                </div>
                <h1 className="text-4xl sm:text-5xl md:text-6xl font-black tracking-tight uppercase leading-[0.95]" style={{ fontFamily: 'var(--font-bebas), Bebas Neue, sans-serif' }}>
                  Pre-Designed<br/><span className="text-[#A52443]">Shirts</span>
                </h1>
                <p className="mt-4 text-sm md:text-base text-white/70 max-w-lg leading-relaxed">
                  Professionally printed apparel. Choose your favorite design, select your color and size, and we&rsquo;ll print it for you.
                </p>
                <div className="mt-6 flex items-center gap-3 flex-wrap">
                  <div className="inline-flex items-center gap-1.5 text-[11px] tracking-widest uppercase text-white/60"><TrendingUp className="w-3.5 h-3.5 text-[#A52443]"/> Fresh designs weekly</div>
                  <div className="hidden md:inline-flex items-center gap-1.5 text-[11px] tracking-widest uppercase text-white/60"><Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400"/> Rated 4.9/5 by customers</div>
                </div>
              </div>
              <div className="relative hidden md:block">
                <div className="relative aspect-square max-w-[380px] ml-auto">
                  {products.slice(0, 3).map((p, i) => (
                    <Link key={p.id} href={`/shop/products/${p.slug}`} className="absolute rounded-2xl overflow-hidden border border-white/15 shadow-2xl transition-transform hover:scale-105" style={{
                      inset: i === 0 ? '0 0 40% 40%' : i === 1 ? '30% 30% 10% 5%' : '55% 5% -5% 55%',
                      transform: `rotate(${i === 0 ? -3 : i === 1 ? 4 : -2}deg)`,
                      zIndex: 3 - i,
                    }}>
                      {p.mainImageUrl ? <img src={p.mainImageUrl} alt={p.title} className="w-full h-full object-cover bg-[#0f0910]"/> : <div className="w-full h-full bg-[#0f0910]"/>}
                    </Link>
                  ))}
                  {products.length === 0 && (
                    <div className="absolute inset-6 rounded-2xl border border-white/10 bg-white/5 flex items-center justify-center text-white/30">
                      <ShoppingBag className="w-20 h-20"/>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Toolbar */}
      <section className="px-5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 flex-wrap py-4 border-b border-white/5">
          <div className="text-xs md:text-sm text-white/60">
            {loading ? 'Loading products…' : (
              <>Showing <span className="text-white font-semibold">{products.length}</span> of <span className="text-white font-semibold">{total}</span> {total === 1 ? 'product' : 'products'}
                {activeFilterCount > 0 && <span className="ml-2 text-white/40">· {activeFilterCount} filter{activeFilterCount > 1 ? 's' : ''} active</span>}
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setShowMobileFilters(true)} className="lg:hidden inline-flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10">
              <SlidersHorizontal className="w-3.5 h-3.5"/> Filters {activeFilterCount > 0 && <span className="text-[10px] bg-[#A52443] text-white rounded-full px-1.5">{activeFilterCount}</span>}
            </button>
            <div className="relative">
              <select value={state.sort} onChange={e => setState(s => ({ ...s, sort: e.target.value, page: 1 }))} className="appearance-none bg-white/5 border border-white/15 rounded-lg pl-3 pr-8 py-2 text-xs outline-none focus:border-[#A52443] cursor-pointer">
                {SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <ChevronDown className="w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 text-white/50 pointer-events-none"/>
            </div>
          </div>
        </div>
      </section>

      {/* Layout */}
      <section className="px-5 py-8">
        <div className="max-w-7xl mx-auto grid lg:grid-cols-[280px_1fr] gap-8">
          {/* Sidebar (desktop) */}
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <FiltersPanel
                state={state} setState={setState}
                searchInput={searchInput} setSearchInput={setSearchInput}
                categories={categories} colors={colors} sizes={sizes}
                activeColors={activeColors} activeSizes={activeSizes}
                toggleColorHex={toggleColorHex} toggleSizeCode={toggleSizeCode}
                toggleFilter={toggleFilter} toggleFlag={toggleFlag}
                priceRange={priceRange} clearAll={clearAll}
                activeFilterCount={activeFilterCount}
              />
            </div>
          </aside>

          {/* Products */}
          <main className="min-w-0">
            {loading && products.length === 0 ? (
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="animate-pulse">
                    <div className="aspect-square rounded-xl bg-white/5"/>
                    <div className="h-3 mt-3 rounded bg-white/5 w-3/4"/>
                    <div className="h-3 mt-2 rounded bg-white/5 w-1/3"/>
                  </div>
                ))}
              </div>
            ) : products.length === 0 ? (
              <EmptyState onClear={clearAll}/>
            ) : (
              <>
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6">
                  {products.map(p => <ProductCard key={p.id} p={p} wishlist={wishlist}/>)}
                </div>
                {pages > 1 && <Pagination page={state.page} pages={pages} onChange={n => { setState(s => ({ ...s, page: n })); typeof window !== 'undefined' && window.scrollTo({ top: 0, behavior: 'smooth' }) }}/>}
              </>
            )}
          </main>
        </div>
      </section>

      {/* Mobile filters drawer */}
      {showMobileFilters && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button onClick={() => setShowMobileFilters(false)} className="absolute inset-0 bg-black/70 backdrop-blur-sm"/>
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] bg-[#0a0508] border-t border-white/10 rounded-t-2xl overflow-y-auto p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4 sticky top-0 bg-[#0a0508] pt-1 pb-2 -mt-1 border-b border-white/5">
              <div className="text-lg font-semibold inline-flex items-center gap-2"><Filter className="w-4 h-4 text-[#A52443]"/> Filters</div>
              <button onClick={() => setShowMobileFilters(false)} className="w-9 h-9 inline-flex items-center justify-center rounded hover:bg-white/10"><X className="w-4 h-4"/></button>
            </div>
            <FiltersPanel
              state={state} setState={setState}
              searchInput={searchInput} setSearchInput={setSearchInput}
              categories={categories} colors={colors} sizes={sizes}
              activeColors={activeColors} activeSizes={activeSizes}
              toggleColorHex={toggleColorHex} toggleSizeCode={toggleSizeCode}
              toggleFilter={toggleFilter} toggleFlag={toggleFlag}
              priceRange={priceRange} clearAll={clearAll}
              activeFilterCount={activeFilterCount}
            />
            <div className="sticky bottom-0 bg-[#0a0508] pt-3 mt-4 border-t border-white/5">
              <button onClick={() => setShowMobileFilters(false)} className="nz-primary-btn w-full rounded-lg py-3 text-xs font-semibold">
                Show {total} {total === 1 ? 'Result' : 'Results'}
              </button>
            </div>
          </div>
        </div>
      )}

      <NzFooter/>
    </div>
  )
}

// Suspense wrapper — required by Next.js for useSearchParams in App Router
export default function ShopClient() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-black text-white flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#A52443]"/></div>}>
      <ShopContent/>
    </Suspense>
  )
}

/* -------- Sub-components -------- */

function FiltersPanel({ state, setState, searchInput, setSearchInput, categories, colors, sizes, activeColors, activeSizes, toggleColorHex, toggleSizeCode, toggleFilter, toggleFlag, priceRange, clearAll, activeFilterCount }) {
  const groupedSizes = useMemo(() => {
    const groups = {}
    for (const s of sizes) {
      groups[s.group || 'Adult'] = groups[s.group || 'Adult'] || []
      groups[s.group || 'Adult'].push(s)
    }
    return groups
  }, [sizes])

  return (
    <div className="space-y-6">
      {/* Search */}
      <div>
        <FilterHeader>Search</FilterHeader>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
          <input id="shop-search" aria-label="Search shop" value={searchInput} onChange={e => setSearchInput(e.target.value)} placeholder="Search designs…" className="pl-9 pr-8 py-2.5 w-full bg-white/5 border border-white/10 rounded-lg text-sm outline-none focus:border-[#A52443]"/>
          {searchInput && <button onClick={() => setSearchInput('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"><X className="w-3.5 h-3.5"/></button>}
        </div>
      </div>

      {/* Quick flags */}
      <div>
        <FilterHeader>Quick</FilterHeader>
        <div className="space-y-1.5">
          <Toggle checked={state.featured}   onChange={() => toggleFlag('featured')}   label="Featured"/>
          <Toggle checked={state.bestSeller} onChange={() => toggleFlag('bestSeller')} label="Best Sellers"/>
          <Toggle checked={state.newArrival} onChange={() => toggleFlag('newArrival')} label="New Arrivals"/>
          <Toggle checked={state.onSale}     onChange={() => toggleFlag('onSale')}     label="On Sale"/>
        </div>
      </div>

      {/* Categories */}
      {categories.length > 0 && (
        <div>
          <FilterHeader>Categories</FilterHeader>
          <div className="space-y-1.5">
            {categories.map(c => (
              <button key={c.id} onClick={() => toggleFilter('category', c.slug)} className={`w-full text-left px-2 py-1.5 rounded-md text-xs transition ${state.category === c.slug ? 'bg-[#A52443]/20 text-white' : 'text-white/70 hover:bg-white/5 hover:text-white'}`}>
                {c.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Colors */}
      {colors.length > 0 && (
        <div>
          <FilterHeader>Shirt Color</FilterHeader>
          <div className="flex items-center flex-wrap gap-2">
            {colors.map(c => {
              const on = activeColors.has(c.hex.toLowerCase())
              return (
                <button key={c.id} onClick={() => toggleColorHex(c.hex.toLowerCase())} title={c.name} aria-label={`Filter by ${c.name}`} className={`w-8 h-8 rounded-full border-2 transition ${on ? 'border-[#A52443] ring-2 ring-[#A52443]/40' : 'border-white/20 hover:border-white/50'}`} style={{ background: c.hex }}/>
              )
            })}
          </div>
        </div>
      )}

      {/* Sizes */}
      {sizes.length > 0 && (
        <div>
          <FilterHeader>Size</FilterHeader>
          {Object.entries(groupedSizes).map(([group, list]) => (
            <div key={group} className="mb-3">
              <div className="text-[9px] uppercase tracking-widest text-white/40 mb-1.5">{group}</div>
              <div className="flex items-center flex-wrap gap-1.5">
                {list.map(s => {
                  const on = activeSizes.has(s.code)
                  return (
                    <button key={s.id} onClick={() => toggleSizeCode(s.code)} aria-label={`Filter by ${s.label}`} className={`min-w-[36px] px-2 py-1 text-[11px] rounded border transition ${on ? 'bg-[#A52443]/20 border-[#A52443]/50 text-white' : 'bg-white/5 border-white/10 text-white/60 hover:bg-white/10'}`}>
                      {s.code}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Price */}
      <div>
        <FilterHeader>Price</FilterHeader>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-white/40">$</span>
            <input type="number" min={priceRange.min} value={state.priceMin} onChange={e => setState(s => ({ ...s, priceMin: e.target.value, page: 1 }))} placeholder="Min" className="pl-5 pr-2 py-1.5 w-full bg-white/5 border border-white/10 rounded text-xs outline-none focus:border-[#A52443]"/>
          </div>
          <span className="text-white/30 text-xs">to</span>
          <div className="relative flex-1">
            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-white/40">$</span>
            <input type="number" max={priceRange.max} value={state.priceMax} onChange={e => setState(s => ({ ...s, priceMax: e.target.value, page: 1 }))} placeholder="Max" className="pl-5 pr-2 py-1.5 w-full bg-white/5 border border-white/10 rounded text-xs outline-none focus:border-[#A52443]"/>
          </div>
        </div>
        {priceRange.max > 0 && <div className="text-[10px] text-white/40 mt-1.5">Range: ${priceRange.min.toFixed(0)} — ${priceRange.max.toFixed(0)}</div>}
      </div>

      {/* Availability */}
      <div>
        <FilterHeader>Availability</FilterHeader>
        <div className="space-y-1.5">
          <RadioLine label="All" checked={!state.availability} onChange={() => setState(s => ({ ...s, availability: '', page: 1 }))}/>
          <RadioLine label="In Stock" checked={state.availability === 'in_stock'} onChange={() => setState(s => ({ ...s, availability: 'in_stock', page: 1 }))}/>
          <RadioLine label="Sold Out" checked={state.availability === 'sold_out'} onChange={() => setState(s => ({ ...s, availability: 'sold_out', page: 1 }))}/>
        </div>
      </div>

      {activeFilterCount > 0 && (
        <button onClick={clearAll} className="w-full text-xs py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition inline-flex items-center justify-center gap-1.5">
          <X className="w-3.5 h-3.5"/> Clear all filters ({activeFilterCount})
        </button>
      )}
    </div>
  )
}

function FilterHeader({ children }) {
  return <div className="text-[10px] tracking-[0.24em] font-semibold uppercase text-white/70 mb-2">{children}</div>
}
function Toggle({ checked, onChange, label }) {
  return (
    <label className="flex items-center gap-2 px-2 py-1.5 rounded-md text-xs text-white/70 hover:bg-white/5 hover:text-white cursor-pointer">
      <input type="checkbox" checked={checked} onChange={onChange} className="accent-[#A52443]"/>
      {label}
    </label>
  )
}
function RadioLine({ label, checked, onChange }) {
  return (
    <label className="flex items-center gap-2 px-2 py-1.5 rounded-md text-xs text-white/70 hover:bg-white/5 hover:text-white cursor-pointer">
      <input type="radio" checked={checked} onChange={onChange} className="accent-[#A52443]"/>
      {label}
    </label>
  )
}

function ProductCard({ p, wishlist }) {
  const hoverImg = p.mockupImages?.[0]?.url || p.colors?.[0]?.mockupUrl || null
  const badges = []
  if (p.status === 'sold_out') badges.push({ label: 'Sold Out', cls: 'bg-white/70 text-black' })
  if (p.newArrival)             badges.push({ label: 'New',     cls: 'bg-[#A52443] text-white' })
  if (p.bestSeller)             badges.push({ label: 'Best Seller', cls: 'bg-amber-500 text-black' })
  if (p.salePrice || p.onSale)  badges.push({ label: 'Sale',    cls: 'bg-red-500 text-white' })
  const rating = Number(p.ratingAvg) || 0
  const rc = Number(p.ratingCount) || 0
  const soldOut = p.status === 'sold_out'
  const wished = wishlist.has(p.id)

  return (
    <div className="group">
      <Link href={`/shop/products/${p.slug}`} className="block relative aspect-square rounded-xl overflow-hidden bg-[#0e0910] border border-white/10 hover:border-[#A52443]/50 transition">
        {p.mainImageUrl ? (
          <>
            <img src={p.mainImageUrl} alt={p.title} loading="lazy" className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${hoverImg ? 'group-hover:opacity-0' : ''}`}/>
            {hoverImg && (
              <img src={hoverImg} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover opacity-0 group-hover:opacity-100 transition-opacity duration-500"/>
            )}
          </>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-white/20"><ShoppingBag className="w-12 h-12"/></div>
        )}
        {soldOut && <div className="absolute inset-0 bg-black/50 flex items-center justify-center"><div className="text-xs tracking-[0.24em] uppercase font-bold text-white/85">Sold Out</div></div>}

        {/* Badges */}
        {badges.length > 0 && (
          <div className="absolute top-2 left-2 flex flex-col gap-1">
            {badges.map((b, i) => <span key={i} className={`text-[9px] uppercase tracking-widest font-bold px-1.5 py-0.5 rounded ${b.cls}`}>{b.label}</span>)}
          </div>
        )}

        {/* Wishlist */}
        <button onClick={e => { e.preventDefault(); e.stopPropagation(); wishlist.toggle(p.id) }} aria-label={wished ? 'Remove from wishlist' : 'Add to wishlist'} className={`absolute top-2 right-2 w-8 h-8 inline-flex items-center justify-center rounded-full backdrop-blur bg-black/40 border border-white/20 transition ${wished ? 'text-[#A52443]' : 'text-white/70 hover:text-white'}`}>
          <Heart className={`w-4 h-4 ${wished ? 'fill-current' : ''}`}/>
        </button>

        {/* Quick View */}
        <div className="absolute bottom-2 inset-x-2 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-widest uppercase bg-white/95 text-black rounded-full px-3 py-1.5">
            <Eye className="w-3 h-3"/> View Product
          </span>
        </div>
      </Link>

      {/* Info */}
      <div className="mt-3 px-1">
        <Link href={`/shop/products/${p.slug}`} className="block">
          <h3 className="text-sm font-medium leading-snug line-clamp-2 group-hover:text-[#A52443] transition-colors">{p.title}</h3>
        </Link>
        <div className="mt-1 flex items-baseline gap-1.5">
          {p.salePrice ? (
            <>
              <span className="text-[#A52443] font-semibold text-sm">{fmtMoney(p.salePrice)}</span>
              <span className="text-white/40 line-through text-xs">{fmtMoney(p.basePrice)}</span>
            </>
          ) : p.compareAtPrice && p.compareAtPrice > p.basePrice ? (
            <>
              <span className="font-semibold text-sm">{fmtMoney(p.basePrice)}</span>
              <span className="text-white/40 line-through text-xs">{fmtMoney(p.compareAtPrice)}</span>
            </>
          ) : (
            <span className="font-semibold text-sm">{fmtMoney(p.basePrice)}</span>
          )}
        </div>
        {/* Rating */}
        {rc > 0 && (
          <div className="mt-1 flex items-center gap-1 text-[11px] text-white/60">
            <div className="flex items-center">
              {[1,2,3,4,5].map(n => <Star key={n} className={`w-3 h-3 ${n <= Math.round(rating) ? 'fill-amber-400 text-amber-400' : 'text-white/20'}`}/>)}
            </div>
            <span>({rc})</span>
          </div>
        )}
        {/* Color swatches */}
        {p.colors?.length > 0 && (
          <div className="mt-2 flex items-center gap-1">
            {p.colors.slice(0, 5).map((c, i) => <span key={i} className="w-3 h-3 rounded-full border border-white/25" style={{ background: c.hex }}/>)}
            {p.colors.length > 5 && <span className="text-[10px] text-white/50 ml-0.5">+{p.colors.length - 5}</span>}
          </div>
        )}
      </div>
    </div>
  )
}

function EmptyState({ onClear }) {
  return (
    <div className="text-center py-24">
      <div className="mx-auto w-20 h-20 rounded-full bg-white/5 border border-white/10 flex items-center justify-center mb-4">
        <Search className="w-8 h-8 text-white/40"/>
      </div>
      <h3 className="text-lg font-semibold">No products match your filters</h3>
      <p className="text-sm text-white/60 mt-2 max-w-md mx-auto">Try broadening your search — remove a filter or two, or check back soon as we&rsquo;re constantly adding new designs.</p>
      <button onClick={onClear} className="nz-primary-btn rounded-lg px-5 py-2.5 text-xs font-semibold mt-5 inline-flex items-center gap-1.5">
        <X className="w-3.5 h-3.5"/> Clear all filters
      </button>
    </div>
  )
}

function Pagination({ page, pages, onChange }) {
  const nums = []
  const start = Math.max(1, page - 2)
  const end = Math.min(pages, page + 2)
  for (let i = start; i <= end; i++) nums.push(i)
  return (
    <div className="mt-10 flex items-center justify-center gap-2 flex-wrap">
      <button disabled={page <= 1} onClick={() => onChange(page - 1)} className="px-3 py-2 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-xs disabled:opacity-40 disabled:cursor-not-allowed">Previous</button>
      {start > 1 && (<><button onClick={() => onChange(1)} className="w-9 h-9 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-xs">1</button>{start > 2 && <span className="text-white/30">…</span>}</>)}
      {nums.map(n => (
        <button key={n} onClick={() => onChange(n)} className={`w-9 h-9 rounded-lg text-xs border ${n === page ? 'bg-[#A52443] border-[#A52443] text-white' : 'border-white/10 bg-white/5 hover:bg-white/10 text-white/80'}`}>{n}</button>
      ))}
      {end < pages && (<>{end < pages - 1 && <span className="text-white/30">…</span>}<button onClick={() => onChange(pages)} className="w-9 h-9 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-xs">{pages}</button></>)}
      <button disabled={page >= pages} onClick={() => onChange(page + 1)} className="px-3 py-2 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-xs disabled:opacity-40 disabled:cursor-not-allowed">Next</button>
    </div>
  )
}
