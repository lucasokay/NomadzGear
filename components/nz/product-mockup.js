'use client'
// Real-photo based product mockups.
// Uses the user-uploaded flat-lay product photos in /public/products/real/
// plus an SVG overlay for the design layer positioned over the print area.
import { forwardRef } from 'react'

// Map color hex to a folder-friendly slug used in filenames.
const COLOR_SLUG_MAP = {
  '#0e0e11': 'black',
  '#111112': 'black',
  '#f6f6f4': 'white',
  '#ffffff': 'white',
  '#c9cbcc': 'sport_gray',
  '#a4212b': 'cherry_red',
  '#cf1f1f': 'cherry_red',
  '#5b1a1a': 'maroon',
  '#7a1220': 'maroon',
  '#4a5031': 'military_green',
  '#556b2f': 'military_green',
  '#a3b58e': 'green_sage',
  '#b7c4a4': 'green_sage',
  '#e5d9b8': 'natural',
  '#161f3d': 'navy_blue',
  '#1c2a5a': 'navy_blue',
  // Tote
  '#f4f2ec': 'white',
  '#e5d5b0': 'natural',
  // Wallet
  '#18181a': 'black',
  '#c9b590': 'natural',
  '#c9b58a': 'natural',
}

function slugForColor(hex) {
  if (!hex) return 'black'
  const s = COLOR_SLUG_MAP[hex.toLowerCase()]
  if (s) return s
  // Fallback: closest color match by luminance
  const c = hex.replace('#','')
  if (c.length < 6) return 'black'
  const r = parseInt(c.slice(0,2),16), g = parseInt(c.slice(2,4),16), b = parseInt(c.slice(4,6),16)
  return (r*0.299 + g*0.587 + b*0.114) < 90 ? 'black' : 'white'
}

// View can be: 'front' | 'back' | 'side_left' | 'side_right' | 'open' | 'side'
export function photoPathFor(productId, colorHex, view = 'front') {
  const slug = slugForColor(colorHex)
  const validT = ['front','back','side_left','side_right']
  const validW = ['front','back','open','side']
  // Tote now accepts 'back' too — if a back photo does not exist for that colour
  // the browser will fall back via onError (see <img/> below) to the front image.
  const validO = ['front','back']
  const v = productId === 'tshirt' ? (validT.includes(view) ? view : 'front')
         : productId === 'wallet'  ? (validW.includes(view) ? view : 'front')
         : (validO.includes(view) ? view : 'front')
  return `/products/real/${productId}_${slug}_${v}.png`
}

// Full shirt viewBox — used for the design overlay SVG so designs can move anywhere on the visible shirt
const SHIRT_VB_W = 500
const SHIRT_VB_H = 620

// Print area rectangles for the DESIGN OVERLAY on top of each real-photo mockup.
// Values are % of the image (0-1) so they scale on any container width.
// Tuned for the front-view photos supplied by the user.
export const MOCKUP_LAYOUT = {
  tshirt: {
    viewBox: '0 0 500 620',
    printArea: { x: 165, y: 200, w: 170, h: 220 },
    frontPct: { top: 0.29, left: 0.34, width: 0.32, height: 0.42 },
    backPct:  { top: 0.24, left: 0.34, width: 0.32, height: 0.46 },
  },
  tote: {
    viewBox: '0 0 500 620',
    printArea: { x: 150, y: 220, w: 200, h: 240 },
    frontPct: { top: 0.32, left: 0.30, width: 0.40, height: 0.44 },
  },
  wallet: {
    viewBox: '0 0 500 620',
    printArea: { x: 130, y: 240, w: 240, h: 150 },
    frontPct: { top: 0.36, left: 0.24, width: 0.52, height: 0.30 },
  },
}

const ProductMockup = forwardRef(function ProductMockup({
  productId = 'tshirt',
  color = '#0e0e11',
  view = 'front',
  photoUrl,
  children,
  showPrintArea = true,
  className = '',
}, ref) {
  const layout = MOCKUP_LAYOUT[productId] || MOCKUP_LAYOUT.tshirt
  const photo = photoUrl || photoPathFor(productId, color, view)
  const overlay = view === 'back' ? (layout.backPct || layout.frontPct) : layout.frontPct

  return (
    <div className={`relative w-full aspect-[500/620] select-none ${className}`} style={{ background: 'transparent' }}>
      {/* Real product photo. If the back-side variant does not exist for this colour
          we fall back to the front-side image so the customer still sees the product
          silhouette while placing designs. */}
      <img
        src={photo}
        alt=""
        className="absolute inset-0 w-full h-full object-contain"
        draggable={false}
        onError={(e)=>{
          const el = e.currentTarget
          if (el.dataset.nzFallback !== '1' && view !== 'front') {
            el.dataset.nzFallback = '1'
            el.src = photoPathFor(productId, color, 'front')
          } else {
            el.style.opacity = '0'
          }
        }}
      />

      {/* Design layer overlay — spans the FULL garment area so designs can move to chest, sleeves, hem, etc.
          The svg uses NORMAL blend mode so white / light / transparent designs stay true to their source colors.
          Per-layer "Apply to Shirt" fabric-print effect is applied via the shared SVG filter defined below
          (feTurbulence + feDisplacementMap) — no tint, no blur, no opacity change. */}
      <div className="absolute inset-0 pointer-events-none">
        <svg
          ref={ref}
          viewBox={`0 0 ${SHIRT_VB_W} ${SHIRT_VB_H}`}
          className="w-full h-full"
          preserveAspectRatio="xMidYMid meet"
          style={{ pointerEvents: 'none', touchAction: 'none' }}
        >
          <defs>
            {/* "Apply to Shirt" fabric-print filter.
                REALISTIC COTTON WEAVE illusion — pure displacement + micro alpha-mask edge feather
                using stitched turbulence. NO color transformation, NO opacity change,
                NO blur to the source; preserves original artwork.
                • Large-weave layer (baseFrequency 0.35) warps like the shirt's woven grid.
                • Micro-weave layer (baseFrequency 1.6, stitched) adds pixel-level irregularity.
                • Result: the design tracks the fabric surface instead of "floating". */}
            <filter id="nz-fabric-print" x="-4%" y="-4%" width="108%" height="108%" filterUnits="objectBoundingBox" primitiveUnits="objectBoundingBox" colorInterpolationFilters="sRGB">
              <feTurbulence type="fractalNoise" baseFrequency="0.35 0.42" numOctaves="2" seed="9" stitchTiles="stitch" result="weave"/>
              <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="3" stitchTiles="stitch" result="microWeave"/>
              <feDisplacementMap in="SourceGraphic" in2="weave" scale="0.012" xChannelSelector="R" yChannelSelector="G" result="warped"/>
              <feDisplacementMap in="warped" in2="microWeave" scale="0.004" xChannelSelector="R" yChannelSelector="G"/>
            </filter>
          </defs>
          {/* Children (design layers + handles) can receive pointer events; parent svg does not. */}
          <g style={{ pointerEvents: 'auto' }}>{children}</g>
        </svg>
      </div>

      {/* Dashed print-area guide (informational only, does not clip designs) */}
      {showPrintArea && (
        <div
          className="absolute pointer-events-none rounded"
          style={{
            top: `${overlay.top * 100}%`,
            left: `${overlay.left * 100}%`,
            width: `${overlay.width * 100}%`,
            height: `${overlay.height * 100}%`,
            border: '1.5px dashed rgba(165,36,67,0.55)',
          }}
        />
      )}
    </div>
  )
})

export default ProductMockup
