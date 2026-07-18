'use client'
import { useEffect, useMemo, useState } from 'react'
import { Mail, Search, Download, Trash2, RefreshCw, ArrowUp, ArrowDown } from 'lucide-react'

export default function WaitlistClient() {
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [sort, setSort] = useState('desc') // desc = newest first

  async function load() {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/hoodie-waitlist', { credentials: 'include' })
      const data = await res.json()
      setEntries(Array.isArray(data.entries) ? data.entries : [])
    } catch (_) { setEntries([]) }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    let out = entries
    if (term) out = out.filter(e => e.email?.toLowerCase().includes(term))
    out = [...out].sort((a, b) => {
      const at = new Date(a.createdAt).getTime()
      const bt = new Date(b.createdAt).getTime()
      return sort === 'desc' ? bt - at : at - bt
    })
    return out
  }, [entries, q, sort])

  async function remove(id) {
    if (!confirm('Remove this email from the waitlist?')) return
    await fetch(`/api/admin/hoodie-waitlist/${id}`, { method: 'DELETE', credentials: 'include' })
    setEntries(prev => prev.filter(e => e.id !== id))
  }

  function exportCsv() {
    const rows = [['email', 'source', 'created_at']]
    filtered.forEach(e => rows.push([e.email, e.source || '', e.createdAt || '']))
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `hoodie-waitlist-${new Date().toISOString().slice(0,10)}.csv`
    document.body.appendChild(a); a.click(); document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Waitlist</div>
          <h1 className="mt-1 text-3xl font-semibold">Hoodie Waitlist</h1>
          <p className="text-sm text-white/60 mt-1">{entries.length} {entries.length === 1 ? 'signup' : 'signups'} total.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={load} className="nz-ghost-btn rounded-lg px-3 py-2 text-xs inline-flex items-center gap-1.5"><RefreshCw className="w-3.5 h-3.5"/> Refresh</button>
          <button onClick={exportCsv} disabled={!filtered.length} className="nz-primary-btn rounded-lg px-3 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"><Download className="w-3.5 h-3.5"/> Export CSV</button>
        </div>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40"/>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search email…" className="pl-9 pr-3 py-2.5 w-full bg-white/5 border border-white/10 rounded-lg text-sm outline-none focus:border-[#A52443]"/>
        </div>
        <button onClick={() => setSort(s => s === 'desc' ? 'asc' : 'desc')} className="nz-ghost-btn rounded-lg px-3 py-2 text-xs inline-flex items-center gap-1.5">
          {sort === 'desc' ? <><ArrowDown className="w-3.5 h-3.5"/> Newest first</> : <><ArrowUp className="w-3.5 h-3.5"/> Oldest first</>}
        </button>
      </div>

      <div className="nz-card overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-white/50 text-sm">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <Mail className="w-6 h-6 mx-auto text-white/30 mb-2"/>
            <div className="text-white/60 text-sm">{q ? 'No matches for your search.' : 'No signups yet. Share your Premium Hoodies coming-soon card to start collecting emails.'}</div>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-[10px] uppercase tracking-widest text-white/50 border-b border-white/5">
              <tr><th className="text-left px-4 py-3">Email</th><th className="text-left px-4 py-3 hidden md:table-cell">Source</th><th className="text-left px-4 py-3">Signed up</th><th className="px-4 py-3"></th></tr>
            </thead>
            <tbody>
              {filtered.map(e => (
                <tr key={e.id} className="border-b border-white/5 last:border-none hover:bg-white/5">
                  <td className="px-4 py-3 font-medium">{e.email}</td>
                  <td className="px-4 py-3 hidden md:table-cell text-white/50 text-xs">{e.source || '—'}</td>
                  <td className="px-4 py-3 text-white/60 text-xs">{e.createdAt ? new Date(e.createdAt).toLocaleString() : '—'}</td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => remove(e.id)} className="text-red-400 hover:text-red-300 inline-flex items-center gap-1 text-xs"><Trash2 className="w-3.5 h-3.5"/> Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
