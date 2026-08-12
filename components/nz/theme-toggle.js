'use client'
import { useEffect, useState } from 'react'
import { Palette, Check } from 'lucide-react'

const STORAGE_KEY = 'nz_theme_v1'
// The theme picker is the ONE source of truth for switching between the
// three website themes. `nike` is the new clean white/main theme and is
// shipped as the default; `default` (maroon dark) and `purple` remain
// selectable so early customers can revert.
const THEMES = [
  { id: 'nike',    label: 'White',   swatch: 'linear-gradient(135deg,#FFFFFF,#F0F0F0)', isDefault: true },
  { id: 'default', label: 'Maroon',  swatch: 'linear-gradient(135deg,#7A1028,#A52443)' },
  { id: 'purple',  label: 'Purple',  swatch: 'linear-gradient(135deg,#4A20B8,#6D3BFF)' },
]

// Applied on <html> so CSS variables + [data-theme] selectors cascade to every route.
function applyTheme(id) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (id === 'purple' || id === 'nike') root.setAttribute('data-theme', id)
  else root.removeAttribute('data-theme') // 'default' = legacy dark maroon
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState('nike')
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved === 'purple' || saved === 'default' || saved === 'nike') {
        setTheme(saved)
        applyTheme(saved)
      } else {
        // First-time visitor — apply Nike (white/main) as the default.
        setTheme('nike')
        applyTheme('nike')
      }
    } catch { /* localStorage unavailable — keep default */ }
    setMounted(true)
  }, [])

  const pick = (id) => {
    setTheme(id)
    applyTheme(id)
    try { localStorage.setItem(STORAGE_KEY, id) } catch { /* ignore */ }
    setOpen(false)
  }

  if (!mounted) return null

  const currentSwatch = THEMES.find(t => t.id === theme)?.swatch || THEMES[0].swatch

  return (
    <div className="fixed bottom-24 right-4 md:right-6 z-40" aria-label="Website theme">
      {/* Toggle button — sits ABOVE the floating chat button (which is bottom-4/6) */}
      <button
        onClick={() => setOpen(v => !v)}
        aria-label={`Switch theme (current: ${THEMES.find(t => t.id === theme)?.label})`}
        title="Change theme"
        className="w-12 h-12 rounded-full flex items-center justify-center shadow-xl backdrop-blur-md border transition-all hover:scale-105"
        style={{
          background: currentSwatch,
          borderColor: 'rgba(0,0,0,0.15)',
          boxShadow: '0 10px 25px rgba(0,0,0,0.20), 0 0 0 1px rgba(0,0,0,0.05)',
        }}
      >
        <Palette className={`w-5 h-5 drop-shadow ${theme === 'nike' ? 'text-[#111214]' : 'text-white'}`}/>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-[-1]" onClick={() => setOpen(false)}/>
          <div className="absolute bottom-14 right-0 w-56 rounded-2xl border border-white/15 bg-black/85 backdrop-blur-xl p-2 shadow-2xl">
            <div className="text-[10px] uppercase tracking-widest text-white/50 px-2 pt-1 pb-2">Website theme</div>
            {THEMES.map(t => (
              <button
                key={t.id}
                onClick={() => pick(t.id)}
                className={`w-full flex items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition ${theme === t.id ? 'bg-white/10' : 'hover:bg-white/5'}`}
              >
                <span className="w-7 h-7 rounded-full flex-shrink-0 border border-white/20" style={{ background: t.swatch }}/>
                <span className="flex-1 text-white">
                  {t.label}
                  {t.isDefault && <span className="ml-1 text-[10px] text-white/40 uppercase">Default</span>}
                </span>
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
