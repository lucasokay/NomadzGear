'use client'
import { useEffect, useState } from 'react'
import { Download, RefreshCw, Percent, MapPin, Info } from 'lucide-react'

export default function TaxClient() {
  const [status, setStatus] = useState(null)
  const [report, setReport] = useState(null)
  const [busy, setBusy] = useState(false)
  const now = new Date()
  const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const [from, setFrom] = useState(firstOfMonth.toISOString().slice(0,10))
  const [to, setTo] = useState(new Date().toISOString().slice(0,10))

  useEffect(() => { fetchStatus(); fetchReport() }, [])

  async function fetchStatus() {
    try {
      const r = await fetch('/api/admin/tax/status', { credentials: 'include' })
      const j = await r.json()
      setStatus(j)
    } catch { setStatus({ enabled: false }) }
  }

  async function fetchReport() {
    setBusy(true)
    try {
      const url = new URL('/api/admin/tax/report', window.location.origin)
      if (from) url.searchParams.set('from', from)
      if (to)   url.searchParams.set('to', to)
      const r = await fetch(url.toString(), { credentials: 'include' })
      const j = await r.json()
      setReport(j)
    } catch { setReport({ error: 'Failed to load' }) }
    finally { setBusy(false) }
  }

  function downloadCsv() {
    if (!report?.csv) return
    const blob = new Blob([report.csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `tax-report-${from || 'all'}_to_${to || 'now'}.csv`
    document.body.appendChild(a); a.click(); a.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]">Sales Tax · Stripe Tax</div>
          <h1 className="text-2xl font-semibold">Tax Reporting</h1>
        </div>
        <button onClick={() => { fetchStatus(); fetchReport() }} className="nz-ghost-btn px-4 py-2 rounded-lg text-xs inline-flex items-center gap-2"><RefreshCw className="w-3.5 h-3.5"/>Refresh</button>
      </div>

      {/* Stripe Tax Status */}
      <div className="nz-card p-5">
        <div className="flex items-center gap-3 mb-3">
          <Percent className="w-4 h-4 text-[#A52443]"/>
          <div className="text-sm font-semibold">Stripe Tax Status</div>
          {status?.mode && <span className={`text-[9px] px-1.5 py-0.5 rounded ${status.mode === 'live' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'}`}>{status.mode.toUpperCase()}</span>}
        </div>
        {!status?.enabled ? (
          <div className="text-sm text-red-300">Stripe is not configured.</div>
        ) : (
          <div className="grid md:grid-cols-2 gap-3">
            <div className="rounded-lg border border-white/10 p-3">
              <div className="text-[11px] uppercase tracking-widest text-white/50 mb-2">Active tax registrations</div>
              {status.registrations?.active?.length > 0 ? (
                <ul className="text-xs space-y-1">
                  {status.registrations.active.map(r => (
                    <li key={r.id} className="flex justify-between">
                      <span className="inline-flex items-center gap-1.5"><MapPin className="w-3 h-3 text-[#A52443]"/>{r.state || r.country}</span>
                      <span className="font-mono text-white/60 text-[10px]">{r.type || 'standard'}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-xs text-amber-300 flex items-start gap-2">
                  <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5"/>
                  <div>No active tax registrations. Stripe Tax will compute $0 tax for all destinations until you register your business in Stripe Dashboard &gt; Tax &gt; Registrations. This is the correct safety behavior — the app never invents a tax rate.</div>
                </div>
              )}
            </div>
            <div className="rounded-lg border border-white/10 p-3">
              <div className="text-[11px] uppercase tracking-widest text-white/50 mb-2">Configuration</div>
              <div className="text-xs space-y-1">
                <div className="flex justify-between"><span className="text-white/60">Provider</span><span>Stripe Tax</span></div>
                <div className="flex justify-between"><span className="text-white/60">Mode</span><span className="uppercase">{status.mode}</span></div>
                <div className="flex justify-between"><span className="text-white/60">Automatic Tax</span><span className="text-emerald-300">Enabled</span></div>
                <div className="flex justify-between"><span className="text-white/60">Product tax code</span><span className="font-mono text-[10px]">txcd_99999999</span></div>
                <div className="flex justify-between"><span className="text-white/60">Shipping tax code</span><span className="font-mono text-[10px]">txcd_92010001</span></div>
                <div className="flex justify-between"><span className="text-white/60">Last checked</span><span className="text-white/70">{status.checkedAt ? new Date(status.checkedAt).toLocaleString() : '—'}</span></div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Report */}
      <div className="nz-card p-5">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
          <div className="text-sm font-semibold">Sales Tax Report</div>
          <div className="flex items-end gap-2 flex-wrap">
            <div>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">From</div>
              <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs"/>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">To</div>
              <input type="date" value={to} onChange={e => setTo(e.target.value)} className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs"/>
            </div>
            <button onClick={fetchReport} disabled={busy} className="nz-orange-btn px-4 py-1.5 rounded-lg text-xs inline-flex items-center gap-2">{busy ? 'Loading…' : 'Run report'}</button>
            <button onClick={downloadCsv} disabled={!report?.csv} className="nz-ghost-btn px-4 py-1.5 rounded-lg text-xs inline-flex items-center gap-2"><Download className="w-3.5 h-3.5"/>CSV</button>
          </div>
        </div>

        {report?.totals && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <Stat label="Paid orders" value={report.totals.orders}/>
            <Stat label="Gross sales" value={`$${report.totals.grossSales.toFixed(2)}`}/>
            <Stat label="Tax collected" value={`$${report.totals.taxCollected.toFixed(2)}`} tone="good"/>
            <Stat label="Net tax" value={`$${report.totals.netTax.toFixed(2)}`} tone="good"/>
          </div>
        )}

        {report?.byState?.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-white/50 uppercase text-[10px] tracking-widest">
                  <th className="text-left py-2 px-2">State</th>
                  <th className="text-right py-2 px-2">Orders</th>
                  <th className="text-right py-2 px-2">Taxable sales</th>
                  <th className="text-right py-2 px-2">Tax collected</th>
                  <th className="text-right py-2 px-2">Gross</th>
                </tr>
              </thead>
              <tbody>
                {report.byState.map(r => (
                  <tr key={r.state} className="border-t border-white/5">
                    <td className="py-2 px-2">{r.state}</td>
                    <td className="py-2 px-2 text-right">{r.orders}</td>
                    <td className="py-2 px-2 text-right">${r.taxableSales.toFixed(2)}</td>
                    <td className="py-2 px-2 text-right font-semibold text-emerald-300">${r.taxCollected.toFixed(2)}</td>
                    <td className="py-2 px-2 text-right">${r.grossSales.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-sm text-white/50 py-8 text-center">{report?.error || 'No paid orders in this date range.'}</div>
        )}

        <div className="mt-4 text-[10px] text-white/40 leading-relaxed border-t border-white/10 pt-3">
          This report reflects tax collected via Stripe Tax on paid orders. It assists with filing but does not itself file tax returns. To activate automatic filing, enable Stripe Tax filing in your Stripe Dashboard.
        </div>
      </div>
    </div>
  )
}

function Stat({ label, value, tone }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-3">
      <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${tone === 'good' ? 'text-emerald-300' : ''}`}>{value}</div>
    </div>
  )
}
