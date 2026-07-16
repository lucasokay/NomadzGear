'use client'
// Realistic SVG product mockups with fabric shading, folds, highlights.
import { forwardRef } from 'react'

export const MOCKUP_LAYOUT = {
  tshirt: { viewBox: '0 0 500 620', printArea: { x: 165, y: 180, w: 170, h: 240 } },
  tote:   { viewBox: '0 0 500 620', printArea: { x: 150, y: 220, w: 200, h: 240 } },
  wallet: { viewBox: '0 0 500 620', printArea: { x: 130, y: 240, w: 240, h: 150 } },
}

// Common defs: fabric noise filter, shadow, etc.
function Defs({ id, color, dark, isCanvas }) {
  return (
    <defs>
      <linearGradient id={`bodyGrad_${id}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={color} stopOpacity="1"/>
        <stop offset="100%" stopColor={color} stopOpacity="0.78"/>
      </linearGradient>
      <radialGradient id={`highlight_${id}`} cx="38%" cy="18%" r="55%">
        <stop offset="0%" stopColor="white" stopOpacity={dark ? 0.13 : 0.22}/>
        <stop offset="100%" stopColor="white" stopOpacity="0"/>
      </radialGradient>
      <radialGradient id={`shade_${id}`} cx="50%" cy="70%" r="80%">
        <stop offset="55%" stopColor="black" stopOpacity="0"/>
        <stop offset="100%" stopColor="black" stopOpacity={dark ? 0.6 : 0.32}/>
      </radialGradient>
      {/* Cotton knit / canvas weave */}
      <filter id={`fabric_${id}`} x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency={isCanvas ? '0.55' : '1.4'} numOctaves={isCanvas ? '3' : '2'} seed="7"/>
        <feColorMatrix values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${isCanvas ? 0.14 : 0.09} 0`}/>
        <feComposite in2="SourceGraphic" operator="in"/>
      </filter>
      {/* Directional weave for canvas */}
      {isCanvas && (
        <pattern id={`weave_${id}`} width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 3 L6 3" stroke="black" strokeWidth="0.5" opacity="0.35"/>
          <path d="M3 0 L3 6" stroke="black" strokeWidth="0.5" opacity="0.35"/>
        </pattern>
      )}
      <filter id={`softShadow_${id}`} x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="3"/>
      </filter>
    </defs>
  )
}

function TShirt({ id, color, dark }) {
  // More refined tee silhouette with subtle folds
  const body = 'M170 90 L108 128 L58 190 L100 244 L146 214 L146 562 Q146 582 168 582 L332 582 Q354 582 354 562 L354 214 L400 244 L442 190 L392 128 L330 90 Q312 132 250 132 Q188 132 170 90 Z'
  return (
    <g>
      <Defs id={id} color={color} dark={dark} isCanvas={false}/>
      {/* soft ground shadow */}
      <ellipse cx="250" cy="600" rx="170" ry="12" fill="black" opacity="0.45" filter={`url(#softShadow_${id})`}/>
      {/* base body */}
      <path d={body} fill={`url(#bodyGrad_${id})`} stroke="rgba(0,0,0,0.35)" strokeWidth="1"/>
      {/* highlight sheen */}
      <path d={body} fill={`url(#highlight_${id})`}/>
      {/* shading */}
      <path d={body} fill={`url(#shade_${id})`}/>
      {/* fabric noise */}
      <path d={body} fill="white" filter={`url(#fabric_${id})`} opacity="0.5"/>
      {/* neckline collar */}
      <path d="M200 100 Q250 148 300 100" fill="none" stroke="rgba(0,0,0,0.45)" strokeWidth="2.5"/>
      <path d="M204 102 Q250 142 296 102" fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth="1"/>
      {/* subtle fold shadows */}
      <path d="M195 240 Q205 380 200 550" fill="none" stroke="rgba(0,0,0,0.22)" strokeWidth="2"/>
      <path d="M305 240 Q300 380 305 550" fill="none" stroke="rgba(0,0,0,0.22)" strokeWidth="2"/>
      <path d="M250 200 Q250 400 250 555" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="2"/>
      {/* sleeve seams */}
      <path d="M146 214 Q158 210 168 216" fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth="1.5"/>
      <path d="M354 214 Q342 210 332 216" fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth="1.5"/>
    </g>
  )
}

function Tote({ id, color, dark }) {
  const body = 'M120 170 L120 510 Q120 520 130 520 L370 520 Q380 520 380 510 L380 170 Z'
  return (
    <g>
      <Defs id={id} color={color} dark={dark} isCanvas={true}/>
      <ellipse cx="250" cy="600" rx="170" ry="12" fill="black" opacity="0.4"/>
      {/* handles */}
      <path d="M180 175 C 180 85, 320 85, 320 175" fill="none" stroke={color} strokeWidth="11"/>
      <path d="M180 175 C 180 85, 320 85, 320 175" fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth="2"/>
      <path d="M180 175 C 180 85, 320 85, 320 175" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1" strokeDasharray="1 3"/>
      {/* body */}
      <path d={body} fill={`url(#bodyGrad_${id})`} stroke="rgba(0,0,0,0.3)" strokeWidth="1"/>
      <path d={body} fill={`url(#highlight_${id})`}/>
      <path d={body} fill={`url(#shade_${id})`}/>
      {/* CANVAS WEAVE */}
      <path d={body} fill={`url(#weave_${id})`} opacity="0.55"/>
      <path d={body} fill="white" filter={`url(#fabric_${id})`} opacity="0.7"/>
      {/* stitching */}
      <rect x="128" y="178" width="244" height="334" rx="2" fill="none" stroke="rgba(0,0,0,0.25)" strokeDasharray="3 2" strokeWidth="0.8"/>
      {/* fold shadow */}
      <path d="M145 178 Q150 350 148 510" stroke="rgba(0,0,0,0.18)" strokeWidth="2" fill="none"/>
      <path d="M355 178 Q350 350 352 510" stroke="rgba(0,0,0,0.18)" strokeWidth="2" fill="none"/>
    </g>
  )
}

function Wallet({ id, color, dark }) {
  return (
    <g>
      <Defs id={id} color={color} dark={dark} isCanvas={true}/>
      <ellipse cx="250" cy="440" rx="170" ry="10" fill="black" opacity="0.45"/>
      {/* main body */}
      <rect x="90" y="210" width="320" height="210" rx="18" fill={`url(#bodyGrad_${id})`} stroke="rgba(0,0,0,0.4)" strokeWidth="1.5"/>
      <rect x="90" y="210" width="320" height="210" rx="18" fill={`url(#highlight_${id})`}/>
      <rect x="90" y="210" width="320" height="210" rx="18" fill={`url(#shade_${id})`}/>
      {/* CANVAS WEAVE */}
      <rect x="90" y="210" width="320" height="210" rx="18" fill={`url(#weave_${id})`} opacity="0.5"/>
      <rect x="90" y="210" width="320" height="210" rx="18" fill="white" filter={`url(#fabric_${id})`} opacity="0.6"/>
      {/* stitching */}
      <rect x="100" y="220" width="300" height="190" rx="12" fill="none" stroke="rgba(0,0,0,0.30)" strokeDasharray="4 3" strokeWidth="1"/>
      {/* center fold */}
      <line x1="250" y1="215" x2="250" y2="415" stroke="rgba(0,0,0,0.28)" strokeWidth="1.5"/>
      <line x1="252" y1="215" x2="252" y2="415" stroke="rgba(255,255,255,0.08)" strokeWidth="1"/>
    </g>
  )
}

const ProductMockup = forwardRef(function ProductMockup({ productId = 'tshirt', color = '#111114', children, showPrintArea = true, className = '' }, ref) {
  const layout = MOCKUP_LAYOUT[productId]
  const { x, y, w, h } = layout.printArea
  // heuristic: is this a dark garment?
  const isDark = (() => {
    const c = color.replace('#','')
    if (c.length < 6) return true
    const r = parseInt(c.slice(0,2),16), g = parseInt(c.slice(2,4),16), b = parseInt(c.slice(4,6),16)
    return (r*0.299 + g*0.587 + b*0.114) < 128
  })()
  const uid = `${productId}_${color.replace('#','')}`
  return (
    <svg ref={ref} viewBox={layout.viewBox} className={`w-full h-full select-none ${className}`} preserveAspectRatio="xMidYMid meet">
      {productId === 'tshirt' && <TShirt id={uid} color={color} dark={isDark}/>}
      {productId === 'tote'   && <Tote   id={uid} color={color} dark={isDark}/>}
      {productId === 'wallet' && <Wallet id={uid} color={color} dark={isDark}/>}
      <defs>
        <clipPath id={`printClip_${uid}`}><rect x={x} y={y} width={w} height={h} /></clipPath>
      </defs>
      <g clipPath={`url(#printClip_${uid})`}>{children}</g>
      {showPrintArea && (
        <rect x={x} y={y} width={w} height={h} fill="none" stroke="rgba(255,107,26,0.6)" strokeDasharray="6 6" strokeWidth="1.5"/>
      )}
    </svg>
  )
})
export default ProductMockup
