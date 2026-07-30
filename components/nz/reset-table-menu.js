'use client'
import { useEffect, useRef, useState } from 'react'
import { Trash2, ChevronDown, X, AlertTriangle, Loader2 } from 'lucide-react'

/**
 * Reset button + dropdown + confirmation modal.
 *
 * Modes:
 *   - all         → delete every row in the collection
 *   - by-date     → delete rows created before a given date  (00:00 of that date)
 *   - by-datetime → delete rows created before a given date+time
 *
 * Requires the caller to type the collection name to confirm.
 */
export default function ResetTableMenu({ collection, label = 'Reset', onDone }) {
  const [openMenu, setOpenMenu] = useState(false)
  const [modal, setModal] = useState(null) // { mode }
  const menuRef = useRef(null)

  useEffect(() => {
    const onClick = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setOpenMenu(false) }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpenMenu(v => !v)}
        className="rounded-full border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-300 px-3 py-1.5 text-xs inline-flex items-center gap-1.5 transition"
        title="Reset table"
      >
        <Trash2 className="w-3.5 h-3.5"/>{label}<ChevronDown className="w-3 h-3 opacity-70"/>
      </button>

      {openMenu && (
        <div className="absolute right-0 mt-2 w-56 rounded-xl border border-white/10 bg-[#0a0a0a] shadow-2xl z-50 overflow-hidden">
          <button
            onClick={() => { setOpenMenu(false); setModal({ mode: 'all' }) }}
            className="w-full text-left px-3 py-2.5 text-xs hover:bg-white/5 border-b border-white/5">
            <div className="font-medium text-red-300">Reset All</div>
            <div className="text-[10px] text-white/50">Delete every row in this table.</div>
          </button>
          <button
            onClick={() => { setOpenMenu(false); setModal({ mode: 'by-date' }) }}
            className="w-full text-left px-3 py-2.5 text-xs hover:bg-white/5 border-b border-white/5">
            <div className="font-medium">Reset by Date</div>
            <div className="text-[10px] text-white/50">Delete rows older than a date.</div>
          </button>
          <button
            onClick={() => { setOpenMenu(false); setModal({ mode: 'by-datetime' }) }}
            className="w-full text-left px-3 py-2.5 text-xs hover:bg-white/5">
            <div className="font-medium">Reset by Date &amp; Time</div>
            <div className="text-[10px] text-white/50">Precise cutoff (down to the minute).</div>
          </button>
        </div>
      )}

      {modal && (
        <ConfirmModal
          collection={collection}
          mode={modal.mode}
          onClose={() => setModal(null)}
          onDone={(res) => { setModal(null); onDone?.(res) }}
        />
      )}
    </div>
  )
}

function ConfirmModal({ collection, mode, onClose, onDone }) {
  const today = new Date()
  const defaultDate = today.toISOString().slice(0, 10)
  const defaultTime = '00:00'
  const [date, setDate] = useState(defaultDate)
  const [time, setTime] = useState(defaultTime)
  const [confirmText, setConfirmText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  const CONFIRM_PHRASE = 'RESET'

  const title =
    mode === 'all'         ? 'Reset entire table'
  : mode === 'by-date'     ? 'Reset by date'
  :                          'Reset by date & time'

  const submit = async () => {
    setErr(null)
    if (confirmText.trim() !== CONFIRM_PHRASE) {
      setErr(`Type ${CONFIRM_PHRASE} to confirm.`); return
    }
    let before = null
    if (mode !== 'all') {
      if (!date) { setErr('Pick a date.'); return }
      const iso = mode === 'by-datetime' && time
        ? new Date(`${date}T${time}:00`).toISOString()
        : new Date(`${date}T00:00:00`).toISOString()
      before = iso
    }
    setBusy(true)
    try {
      const r = await fetch('/api/admin/reset-table', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collection,
          mode: mode === 'all' ? 'all' : 'before',
          before,
        }),
      })
      const j = await r.json()
      if (!r.ok) { setErr(j.error || 'Reset failed'); setBusy(false); return }
      onDone(j)
    } catch (e) {
      setErr('Network error')
    }
    setBusy(false)
  }

  return (
    <div className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-md flex items-center justify-center p-4" onClick={() => !busy && onClose()}>
      <div onClick={e=>e.stopPropagation()} className="nz-card max-w-md w-full p-5 relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-64 h-64 rounded-full pointer-events-none" style={{ background: 'radial-gradient(circle,#7A102855,transparent 70%)' }}/>
        <div className="relative">
          <div className="flex items-center justify-between mb-3">
            <div>
              <div className="text-xs uppercase tracking-widest text-red-300">Danger zone</div>
              <div className="text-base font-semibold">{title}</div>
            </div>
            <button onClick={onClose} className="text-white/60 hover:text-white"><X className="w-5 h-5"/></button>
          </div>

          <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 mb-3 text-[12px] text-red-100 flex gap-2 items-start">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0"/>
            <span>
              This will permanently delete rows in <b>{collection}</b>. This cannot be undone.
              {mode === 'all' && ' Every single row will be removed.'}
              {mode === 'by-date' && ' Rows older than the selected date will be removed.'}
              {mode === 'by-datetime' && ' Rows older than the exact timestamp will be removed.'}
            </span>
          </div>

          {mode !== 'all' && (
            <div className="grid grid-cols-2 gap-2 mb-3">
              <div className={mode === 'by-datetime' ? '' : 'col-span-2'}>
                <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Delete rows before</div>
                <input type="date" value={date} onChange={e=>setDate(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-red-500/40"/>
              </div>
              {mode === 'by-datetime' && (
                <div>
                  <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Time</div>
                  <input type="time" value={time} onChange={e=>setTime(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-red-500/40"/>
                </div>
              )}
            </div>
          )}

          <div className="text-[10px] uppercase tracking-widest text-white/50 mb-1">Type <span className="text-red-300 font-bold">{CONFIRM_PHRASE}</span> to confirm</div>
          <input
            type="text" value={confirmText} onChange={e=>setConfirmText(e.target.value)}
            placeholder={CONFIRM_PHRASE}
            className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-red-500/40 mb-3 tracking-widest"
          />

          {err && <div className="text-red-300 text-xs mb-3">{err}</div>}

          <div className="flex gap-2">
            <button onClick={onClose} disabled={busy} className="flex-1 nz-ghost-btn py-2.5 rounded-full text-sm">Cancel</button>
            <button onClick={submit} disabled={busy || confirmText.trim() !== CONFIRM_PHRASE}
              className="flex-1 py-2.5 rounded-full text-sm inline-flex items-center justify-center gap-1.5 bg-red-500/20 border border-red-500/50 text-red-200 hover:bg-red-500/30 disabled:opacity-40 disabled:cursor-not-allowed">
              {busy ? <><Loader2 className="w-3.5 h-3.5 animate-spin"/>Deleting…</> : <><Trash2 className="w-3.5 h-3.5"/>Delete</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
