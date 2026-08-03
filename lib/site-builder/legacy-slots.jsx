// Legacy component allowlist — safe slot rendering for the parts of the
// original homepage that can't be losslessly represented as Builder blocks
// (Framer Motion animations, dynamic client state, cinematic SVG effects).
//
// SECURITY: the `name` prop is validated server-side against the allowlist in
// /app/lib/site-builder/blocks.js.  Only components imported here can ever be
// rendered; the map lookup falls back to `null` for anything unknown.
'use client'
import dynamic from 'next/dynamic'
import { Suspense } from 'react'

// Every legacy component is loaded via next/dynamic so the block tree stays
// a Server Component and hydration cost is opt-in.
const LegacyMap = {
  'particle-haze':          dynamic(() => import('@/app/home-legacy').then(m => ({ default: m.ParticleHaze })),          { ssr: true, loading: () => null }),
  'hero-tshirt':            dynamic(() => import('@/app/home-legacy').then(m => ({ default: m.HeroTshirtStatic })),      { ssr: true, loading: () => null }),
  'hero-copy':              dynamic(() => import('@/app/home-legacy').then(m => ({ default: m.HeroCopy })),              { ssr: true, loading: () => null }),
  'feature-bar':            dynamic(() => import('@/app/home-legacy').then(m => ({ default: m.FeatureBar })),            { ssr: true, loading: () => null }),
  'product-cards':          dynamic(() => import('@/app/home-legacy').then(m => ({ default: m.ProductCategoryCards })),  { ssr: false, loading: () => null }),
  'product-cards-detailed': dynamic(() => import('@/app/home-legacy').then(m => ({ default: m.ProductsDetailed })),      { ssr: false, loading: () => null }),
  'how-it-works':           dynamic(() => import('@/app/home-legacy').then(m => ({ default: m.HowItWorks })),            { ssr: true, loading: () => null }),
  'bottom-feature-strip':   dynamic(() => import('@/app/home-legacy').then(m => ({ default: m.BottomFeatureStrip })),    { ssr: true, loading: () => null }),
  'process-section':        dynamic(() => import('@/app/home-legacy').then(m => ({ default: m.ProcessSection })),        { ssr: false, loading: () => null }),
  'cta-block':              dynamic(() => import('@/app/home-legacy').then(m => ({ default: m.CtaBlock })),              { ssr: true, loading: () => null }),
  'faq-block':              dynamic(() => import('@/app/home-legacy').then(m => ({ default: m.FaqBlock })),              { ssr: true, loading: () => null }),
  'recent-work':            dynamic(() => import('@/components/nz/recent-work'),                                         { ssr: false, loading: () => null }),
  'reviews-section':        dynamic(() => import('@/components/nz/reviews-section'),                                     { ssr: false, loading: () => null }),
  'reviews-carousel':       dynamic(() => import('@/components/nz/reviews-carousel'),                                    { ssr: false, loading: () => null }),
  'about-us':               dynamic(() => import('@/components/nz/about-us'),                                            { ssr: true,  loading: () => null }),
  'hoodie-waitlist':        dynamic(() => import('@/components/nz/hoodie-waitlist-modal'),                               { ssr: false, loading: () => null }),
}

export function LegacySlot({ name }) {
  const C = LegacyMap[name]
  if (!C) return null
  return (
    <Suspense fallback={null}>
      <C/>
    </Suspense>
  )
}
