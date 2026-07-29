'use client'
import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'

/**
 * AI Designer — TEMPORARILY DISABLED ("Coming Soon").
 * The free-tier Gemini text chat could not reliably deliver the value promised
 * (i.e. actual image generation), so per admin request we ship a non-clickable
 * "Coming Soon" tile in place of the chat button until we roll out image gen.
 */
export default function AiDesigner() {
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])
  if (!mounted) return null

  return (
    <div className="fixed bottom-40 right-4 md:right-6 z-40 group">
      <div
        aria-disabled="true"
        title="AI Designer — Coming Soon"
        className="relative w-14 h-14 rounded-full flex items-center justify-center shadow-2xl cursor-not-allowed select-none opacity-90"
        style={{
          background: 'linear-gradient(135deg,#5a5a5a 0%,#3a3a3a 55%,#2a2a2a 130%)',
          boxShadow: '0 0 0 3px rgba(255,255,255,0.05), 0 12px 32px rgba(0,0,0,0.5)',
        }}
      >
        <Sparkles className="w-6 h-6 text-white/60 drop-shadow" />
        <span className="absolute -top-1 -right-1 px-1.5 h-4 rounded-full bg-white/90 text-black text-[9px] font-black flex items-center justify-center whitespace-nowrap">
          SOON
        </span>
      </div>
      {/* Hover label */}
      <div className="pointer-events-none absolute bottom-1 right-16 md:right-20 opacity-0 group-hover:opacity-100 transition-opacity">
        <div className="bg-black/85 border border-white/15 text-white text-[11px] font-semibold rounded-xl px-3 py-1.5 shadow-xl whitespace-nowrap">
          AI Designer — Coming Soon ✨
        </div>
      </div>
    </div>
  )
}
