'use client'
// SVG-based product mockups: t-shirt, tote, wallet with a print-area rectangle.
// The parent controls color, and the child renders artwork inside the print area.
import { forwardRef } from 'react'

export const MOCKUP_LAYOUT = {
  tshirt: { viewBox: '0 0 500 620', printArea: { x: 165, y: 200, w: 170, h: 220 } },
  tote:   { viewBox: '0 0 500 620', printArea: { x: 150, y: 220, w: 200, h: 240 } },
  wallet: { viewBox: '0 0 500 620', printArea: { x: 130, y: 240, w: 240, h: 150 } },
}

function TShirtPath({ color }) {
  return (
    <g>
      <defs>
        <linearGradient id="teeGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="1" />
          <stop offset="100%" stopColor={color} stopOpacity="0.82" />
        </linearGradient>
        <radialGradient id="teeShade" cx="50%" cy="40%" r="70%">
          <stop offset="60%" stopColor="black" stopOpacity="0"/>
          <stop offset="100%" stopColor="black" stopOpacity="0.35"/>
        </radialGradient>
      </defs>
      <path d="M170 90 L110 130 L60 190 L100 240 L145 210 L145 560 Q145 580 165 580 L335 580 Q355 580 355 560 L355 210 L400 240 L440 190 L390 130 L330 90 Q310 130 250 130 Q190 130 170 90 Z" fill="url(#teeGrad)" stroke="rgba(0,0,0,0.35)" strokeWidth="1"/>
      <path d="M170 90 L110 130 L60 190 L100 240 L145 210 L145 560 Q145 580 165 580 L335 580 Q355 580 355 560 L355 210 L400 240 L440 190 L390 130 L330 90 Q310 130 250 130 Q190 130 170 90 Z" fill="url(#teeShade)"/>
      {/* neckline */}
      <path d="M205 100 Q250 145 295 100" fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth="2"/>
    </g>
  )
}

function TotePath({ color }) {
  return (
    <g>
      <defs>
        <linearGradient id="toteGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="1" />
          <stop offset="100%" stopColor={color} stopOpacity="0.85" />
        </linearGradient>
      </defs>
      {/* handles */}
      <path d="M180 180 C 180 90, 320 90, 320 180" fill="none" stroke={color} strokeWidth="10"/>
      <path d="M180 180 C 180 90, 320 90, 320 180" fill="none" stroke="rgba(0,0,0,0.3)" strokeWidth="2"/>
      {/* body */}
      <rect x="120" y="170" width="260" height="340" rx="6" fill="url(#toteGrad)" stroke="rgba(0,0,0,0.3)" strokeWidth="1"/>
      {/* fabric weave hint */}
      <rect x="120" y="170" width="260" height="340" fill="url(#weavePattern)" opacity="0.15"/>
      <defs>
        <pattern id="weavePattern" width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 3 L6 3" stroke="black" strokeWidth="0.4"/>
          <path d="M3 0 L3 6" stroke="black" strokeWidth="0.4"/>
        </pattern>
      </defs>
    </g>
  )
}

function WalletPath({ color }) {
  return (
    <g>
      <defs>
        <linearGradient id="walletGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="1" />
          <stop offset="100%" stopColor={color} stopOpacity="0.85" />
        </linearGradient>
      </defs>
      <rect x="90" y="210" width="320" height="210" rx="14" fill="url(#walletGrad)" stroke="rgba(0,0,0,0.35)" strokeWidth="1.5"/>
      {/* stitching */}
      <rect x="100" y="220" width="300" height="190" rx="10" fill="none" stroke="rgba(0,0,0,0.25)" strokeDasharray="4 3" strokeWidth="1"/>
      {/* fold */}
      <line x1="250" y1="215" x2="250" y2="415" stroke="rgba(0,0,0,0.15)" strokeWidth="1"/>
    </g>
  )
}

const ProductMockup = forwardRef(function ProductMockup({ productId = 'tshirt', color = '#111114', children, showPrintArea = true }, ref) {
  const layout = MOCKUP_LAYOUT[productId]
  const { x, y, w, h } = layout.printArea
  return (
    <svg ref={ref} viewBox={layout.viewBox} className="w-full h-full select-none" preserveAspectRatio="xMidYMid meet">
      {/* soft ground shadow */}
      <ellipse cx="250" cy="600" rx="170" ry="14" fill="black" opacity="0.35" />
      {productId === 'tshirt' && <TShirtPath color={color} />}
      {productId === 'tote' && <TotePath color={color} />}
      {productId === 'wallet' && <WalletPath color={color} />}
      {/* Print area clip */}
      <defs>
        <clipPath id="printClip">
          <rect x={x} y={y} width={w} height={h} />
        </clipPath>
      </defs>
      <g clipPath="url(#printClip)">{children}</g>
      {showPrintArea && (
        <rect x={x} y={y} width={w} height={h} fill="none" stroke="rgba(255,107,26,0.55)" strokeDasharray="6 6" strokeWidth="1.5"/>
      )}
    </svg>
  )
})
export default ProductMockup
