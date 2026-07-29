'use client'
import { useEffect, useState } from 'react'
import { Palette, Check } from 'lucide-react'

const STORAGE_KEY = 'nz_theme_v1'
const THEMES = [
  { id: 'default', label: 'Maroon',  swatch: 'linear-gradient(135deg,#7A1028,#A52443)' },
  { id: 'purple',  label: 'Purple',  swatch: 'linear-gradient(135deg,#4A20B8,#6D3BFF)' },
]

// Applied on <html> so CSS variables + [data-theme] selectors cascade to every route.
function applyTheme(id) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (id === 'purple') root.setAttribute('data-theme', 'purple')
  else root.removeAttribute('data-theme')
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState('default')
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved === 'purple' || saved === 'default') {
        setTheme(saved)
        applyTheme(saved)
      }
    } catch {}
    setMounted(true)
  }, [])

  const pick = (id) => {
    setTheme(id)
    applyTheme(id)
    try { localStorage.setItem(STORAGE_KEY, id) } catch {}
    setOpen(false)
  }

  if (!mounted) return null

  return (
    <div className="fixed bottom-24 right-4 md:right-6 z-40" aria-label="Website theme">
      {/* Toggle button — sits ABOVE the floating chat button (which is bottom-4/6) */}
      <button
        onClick={() => setOpen(v => !v)}
        aria-label={`Switch theme (current: ${THEMES.find(t => t.id === theme)?.label})`}
        title="Change theme"
        className="w-12 h-12 rounded-full flex items-center justify-center shadow-xl backdrop-blur-md border transition-all hover:scale-105"
        style={{
          background: THEMES.find(t => t.id === theme)?.swatch,
          borderColor: 'rgba(255,255,255,0.22)',
          boxShadow: '0 10px 25px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.06)',
        }}
      >
        <Palette className="w-5 h-5 text-white drop-shadow"/>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-[-1]" onClick={() => setOpen(false)}/>
          <div className="absolute bottom-14 right-0 w-52 rounded-2xl border border-white/15 bg-black/85 backdrop-blur-xl p-2 shadow-2xl">
            <div className="text-[10px] uppercase tracking-widest text-white/50 px-2 pt-1 pb-2">Website theme</div>
            {THEMES.map(t => (
              <button
                key={t.id}
                onClick={() => pick(t.id)}
                className={`w-full flex items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition ${theme === t.id ? 'bg-white/10' : 'hover:bg-white/5'}`}
              >
                <span className="w-7 h-7 rounded-full flex-shrink-0" style={{ background: t.swatch }}/>
                <span className="flex-1 text-white">{t.label}{t.id === 'default' && <span className="ml-1 text-[10px] text-white/40 uppercase">Default</span>}</span>
                {theme === t.id && <Check className="w-4 h-4 text-[#A52443]"/>}
              </button>
            ))}
            <div className="text-[10px] text-white/40 px-2 pt-2 pb-1">Preference is saved on this device.</div>
          </div>
        </>
      )}
    </div>
  )
}
