'use client'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { motion, useScroll, useTransform } from 'framer-motion'
import { ArrowRight, ArrowUpRight, ShieldCheck, Zap, Gem, Pencil, Truck, Lock, MapPin } from 'lucide-react'
import NzNav from '@/components/nz/nav'
import NzFooter from '@/components/nz/footer'
import ProductMockup from '@/components/nz/product-mockup'
import RecentWork from '@/components/nz/recent-work'
import ReviewsSection from '@/components/nz/reviews-section'
import HoodieWaitlistModal from '@/components/nz/hoodie-waitlist-modal'
import AboutUs from '@/components/nz/about-us'
import ReviewsCarousel from '@/components/nz/reviews-carousel'
import { PRODUCTS, mergePricing } from '@/lib/pricing'
import { useOverride, useEditMode } from '@/lib/homepage/edit-context'

// Maroon particle haze behind the hero product — dense cinematic powder explosion
function ParticleHaze() {
  // Generate particles only on client to avoid SSR/CSR hydration mismatch (Math.random differs)
  const [particles, setParticles] = useState([])
  const [bigDust, setBigDust] = useState([])
  const editMode = useEditMode()
  // Override knobs — safe numeric ranges enforced by clamp().
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number(n) || 0))
  const partCount = clamp(useOverride('hero.particles.count',    60), 0, 200)
  const dustCount = clamp(useOverride('hero.particles.dustCount', 18), 0, 60)
  const partSpeed = clamp(useOverride('hero.particles.speed',      1), 0.2, 4)   // scales the animation duration inversely
  const partOpacity = clamp(useOverride('hero.particles.opacity',  1), 0, 1)     // multiplies per-particle opacity
  const partColor = useOverride('hero.particles.color', '#E85D7C')
  const enabled   = useOverride('hero.particles.enabled', true)
  useEffect(() => {
    if (!enabled) { setParticles([]); setBigDust([]); return }
    const p = Array.from({ length: Math.floor(partCount) }, () => ({
      cx: 120 + Math.random() * 700,
      cy: 100 + Math.random() * 700,
      r: 0.8 + Math.random() * 2.4,
      d: (3 + Math.random() * 5) / partSpeed,
      op: (0.45 + Math.random() * 0.5) * partOpacity,
    }))
    const b = Array.from({ length: Math.floor(dustCount) }, () => ({
      cx: 200 + Math.random() * 550,
      cy: 150 + Math.random() * 550,
      r: 12 + Math.random() * 30,
      d: (6 + Math.random() * 6) / partSpeed,
      op: (0.15 + Math.random() * 0.25) * partOpacity,
    }))
    setParticles(p); setBigDust(b)
  }, [enabled, partCount, dustCount, partSpeed, partOpacity])
  return (
    <div data-nz-edit-id="hero.particles" data-nz-edit-type="hero-particles" data-nz-editable={editMode?'1':undefined} className="absolute inset-0 pointer-events-none">
      {/* Multi-layer radial maroon glow — strong core, soft halo */}
      <div className="absolute inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(circle at 55% 50%, rgba(165,36,67,0.55) 0%, rgba(122,16,40,0.42) 20%, rgba(67,8,18,0.28) 42%, transparent 68%)' }}/>
      <div className="absolute inset-0 pointer-events-none mix-blend-screen"
        style={{ background: 'radial-gradient(circle at 60% 42%, rgba(194,69,96,0.35) 0%, transparent 40%)' }}/>
      {/* Powder-like SVG dust with dense particles + smoke */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 900 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <radialGradient id="smoke1" cx="50%" cy="50%" r="50%">
            <stop offset="0%"   stopColor="#A52443" stopOpacity="0.75"/>
            <stop offset="45%"  stopColor="#7A1028" stopOpacity="0.28"/>
            <stop offset="100%" stopColor="#7A1028" stopOpacity="0"/>
          </radialGradient>
          <radialGradient id="smoke2" cx="50%" cy="50%" r="50%">
            <stop offset="0%"   stopColor="#C24560" stopOpacity="0.60"/>
            <stop offset="60%"  stopColor="#7A1028" stopOpacity="0.10"/>
            <stop offset="100%" stopColor="#7A1028" stopOpacity="0"/>
          </radialGradient>
          <filter id="blur1"><feGaussianBlur stdDeviation="6"/></filter>
        </defs>
        {/* Two overlapping smoke plumes — static gradients only */}
        <ellipse cx="480" cy="440" rx="420" ry="330" fill="url(#smoke1)"/>
        <ellipse cx="560" cy="380" rx="260" ry="180" fill="url(#smoke2)" filter="url(#blur1)"/>
        <ellipse cx="330" cy="500" rx="200" ry="150" fill="url(#smoke2)" opacity="0.7"/>
        {/* Client-only big dust puffs */}
        {bigDust.map((p, i) => (
          <circle key={`b${i}`} cx={p.cx} cy={p.cy} r={p.r} fill="#7A1028" opacity={p.op} filter="url(#blur1)">
            <animate attributeName="opacity" values="0.08;0.35;0.08" dur={`${p.d}s`} repeatCount="indefinite"/>
            <animate attributeName="cy" values={`${p.cy};${p.cy - 30};${p.cy}`} dur={`${p.d}s`} repeatCount="indefinite"/>
          </circle>
        ))}
        {/* Client-only small bright particles */}
        {particles.map((p, i) => (
          <circle key={i} cx={p.cx} cy={p.cy} r={p.r} fill={partColor} opacity={p.op}>
            <animate attributeName="opacity" values="0.2;1;0.2" dur={`${p.d}s`} repeatCount="indefinite"/>
            <animate attributeName="cy" values={`${p.cy};${p.cy - 25};${p.cy}`} dur={`${p.d}s`} repeatCount="indefinite"/>
          </circle>
        ))}
      </svg>
      {/* Rim light on the right */}
      <div className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-[70%] pointer-events-none"
        style={{background:'linear-gradient(90deg, transparent, rgba(232,93,124,0.35))', filter:'blur(8px)'}}/>
    </div>
  )
}

// Homepage-only hero t-shirt: transparent PNG with natural cinematic float
function HeroTshirt({ mouse }) {
  const editMode = useEditMode()
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number(n) || 0))
  const src        = useOverride('hero.tshirt.src', '/hero-tshirt.png')
  const alt        = useOverride('hero.tshirt.alt', 'Nomadz Gear premium 2-tone t-shirt')
  const scale      = clamp(useOverride('hero.tshirt.scale', 1), 0.3, 2.5)
  const offsetX    = clamp(useOverride('hero.tshirt.offsetX', 0), -400, 400)
  const offsetY    = clamp(useOverride('hero.tshirt.offsetY', 0), -400, 400)
  const rotate     = clamp(useOverride('hero.tshirt.rotate', 0), -180, 180)
  const parallax   = clamp(useOverride('hero.tshirt.parallax', 1), 0, 3)
  const floatOn    = useOverride('hero.tshirt.floatEnabled', true)
  const floatSpeed = clamp(useOverride('hero.tshirt.floatSpeed', 14), 2, 60)     // seconds per cycle
  const floatDist  = clamp(useOverride('hero.tshirt.floatDistance', 10), 0, 60)  // px
  const spinOn     = useOverride('hero.tshirt.spinEnabled', false)
  const spinSpeed  = clamp(useOverride('hero.tshirt.spinSpeed', 40), 2, 120)     // seconds per full turn
  const spinDir    = useOverride('hero.tshirt.spinClockwise', true)
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.94, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
      style={{ transform: `translate3d(${mouse.x * 18 * parallax + offsetX}px, ${mouse.y * 10 * parallax + offsetY}px, 0)` }}
      className="absolute inset-0 flex items-center justify-center transition-transform duration-500 ease-out will-change-transform"
    >
      {/* Outer motion loop: gentle float + subtle sway. */}
      <motion.div
        animate={floatOn ? {
          y:      [0, -floatDist, 0, floatDist * 0.8, 0],
          x:      [0, floatDist * 0.4, 0, -floatDist * 0.4, 0],
          rotate: [-0.6, 0.3, 0.6, 0.2, -0.6],
        } : { y: 0, x: 0, rotate: 0 }}
        transition={{ duration: floatSpeed, ease: 'easeInOut', repeat: floatOn ? Infinity : 0 }}
        className="relative w-full max-w-[720px] aspect-square motion-reduce:animate-none"
        // Filter is driven by a CSS variable so each theme can style the
        // T-shirt's drop-shadow independently. Nike/white theme sets it to a
        // subtle grey shadow so the shirt reads as "stuck onto the page"
        // rather than "photo inside a maroon box".
        style={{ filter: 'var(--nz-hero-tshirt-filter, drop-shadow(0 55px 90px rgba(122,16,40,0.65)) drop-shadow(0 25px 45px rgba(0,0,0,0.75)))', transform: `scale(${scale}) rotate(${rotate}deg)` }}
      >
        <motion.div
          animate={spinOn ? { rotate: spinDir ? [0, 360] : [0, -360] } : { scaleY: [1, 1.004, 1, 0.997, 1], skewX: [0, 0.15, 0, -0.15, 0] }}
          transition={{ duration: spinOn ? spinSpeed : 10, ease: spinOn ? 'linear' : 'easeInOut', repeat: Infinity }}
          className="w-full h-full motion-reduce:animate-none"
          style={{ transformOrigin: '50% 45%' }}
        >
          <img
            src={src}
            alt={alt}
            width={1254}
            height={1254}
            data-nz-edit-id="hero.tshirt" data-nz-edit-type="hero-tshirt" data-nz-editable={editMode?'1':undefined}
            className="w-full h-full object-contain select-none pointer-events-none"
            draggable="false"
            fetchPriority="high"
            decoding="async"
          />
        </motion.div>
      </motion.div>
    </motion.div>
  )
}

function FeatureIcon({ Icon }) {
  return (
    <div className="w-11 h-11 rounded-xl flex items-center justify-center border border-[rgba(122,16,40,0.55)] bg-[rgba(122,16,40,0.10)]">
      <Icon className="w-5 h-5 text-[#A52443]" strokeWidth={1.6}/>
    </div>
  )
}

function Home() {
  const heroRef = useRef(null)
  const [mouse, setMouse] = useState({ x: 0, y: 0 })
  const [waitlistOpen, setWaitlistOpen] = useState(false)
  const editMode = useEditMode()
  // Editable copy (falls back to hard-coded defaults when no override exists).
  const heroEyebrow  = useOverride('hero.eyebrow',   'Premium Custom Apparel')
  const heroHeading1 = useOverride('hero.heading.line1', 'WEAR')
  const heroHeading2 = useOverride('hero.heading.line2', 'YOUR')
  const heroHeading3 = useOverride('hero.heading.line3', 'STORY')
  const heroPara     = useOverride('hero.paragraph', 'Custom apparel made easy. Design premium T-shirts, tote bags, and canvas wallets, professionally printed in St. Louis.')
  const heroBtn1Txt  = useOverride('hero.button.primary.text',   'START DESIGNING')
  const heroBtn1Url  = useOverride('hero.button.primary.href',   '/studio')
  const heroBtn2Txt  = useOverride('hero.button.secondary.text', 'SHOP COLLECTION')
  const heroBtn2Url  = useOverride('hero.button.secondary.href', '/shop')
  const heroBtn3Txt  = useOverride('hero.button.tertiary.text',  'UPLOAD YOUR DESIGN')
  const heroBtn3Url  = useOverride('hero.button.tertiary.href',  '/transfers')
  const heroLocation = useOverride('hero.location', 'Printed locally in St. Louis, MO')

  // Feature bar labels (array of 4 { title, body }).
  const featureBar   = useOverride('featurebar.items', [
    { title: 'PREMIUM QUALITY', body: 'Durable garments and professional DTF printing.' },
    { title: 'CUSTOM DESIGNS',  body: 'Upload and position your own artwork.' },
    { title: 'FAST TURNAROUND', body: 'Locally prepared in St. Louis.' },
    { title: 'SECURE CHECKOUT', body: 'Protected payment through Stripe.' },
  ])

  // Product-cards section header + button labels.
  const collectionEyebrow = useOverride('products.eyebrow', 'The Collection')
  const collectionHead1   = useOverride('products.heading.line1', 'DESIGN YOUR')
  const collectionHead2   = useOverride('products.heading.line2', 'SIGNATURE PIECE.')
  const openStudioText    = useOverride('products.openstudio.text', 'OPEN STUDIO')
  const openStudioHref    = useOverride('products.openstudio.href', '/studio')

  // Hydrate the catalog with the live admin-managed pricing so the "OUR PRODUCTS" cards
  // reflect price edits instantly instead of showing the seed defaults.
  const [liveProducts, setLiveProducts] = useState(PRODUCTS)
  useEffect(() => {
    fetch('/api/pricing', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : { pricing: null })
      .then(j => { if (j?.pricing) setLiveProducts(mergePricing(j.pricing)) })
      .catch(() => {})
  }, [])

  useEffect(() => {
    const el = heroRef.current; if (!el) return
    const onMove = (e) => {
      const r = el.getBoundingClientRect()
      setMouse({ x: (e.clientX - r.left - r.width/2) / r.width, y: (e.clientY - r.top - r.height/2) / r.height })
    }
    el.addEventListener('mousemove', onMove); return () => el.removeEventListener('mousemove', onMove)
  }, [])

  // Card overrides — arrays of { title, tagline, href, image }.  Only meta
  // shown on the cards themselves is editable; the mockup rendering and
  // pricing pipeline remain untouched.
  const productCardsOverride = useOverride('products.cards', null)
  const productCards = productCardsOverride || [
    { id: 'tshirt', title: 'CUSTOM T-SHIRTS', tagline: 'Timeless comfort. Everyday essential.', href: '/studio?product=tshirt', hex: '#7a1220' /* Maroon garment for card */ },
    { id: 'hoodie', title: 'PREMIUM HOODIES', tagline: 'Heavyweight quality. Maximum warmth.', href: null, comingSoon: true },
    { id: 'tote',   title: 'CANVAS TOTE BAGS', tagline: 'Relaxed carry. Modern look.', href: '/studio?product=tote', hex: '#e5d5b0' },
    { id: 'wallet', title: 'CANVAS WALLETS', tagline: 'Your design. No limits.', href: '/studio?product=wallet', hex: '#c9b590' },
  ]

  return (
    <div className="min-h-screen nz-ambient relative overflow-hidden">
      <NzNav />

      {/* ============ HERO ============ */}
      <section ref={heroRef} className="relative pt-28 md:pt-36 pb-16 md:pb-24">
        <div className="max-w-7xl mx-auto px-5 grid lg:grid-cols-[1.05fr_1fr] gap-10 lg:gap-6 items-center">
          {/* Left: Copy */}
          <div className="relative z-10">
            <motion.div initial={{opacity:0,y:16}} animate={{opacity:1,y:0}} transition={{duration:0.7}}
              data-nz-edit-id="hero.eyebrow" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}
              className="inline-flex items-center gap-2 text-[11px] tracking-[0.28em] font-semibold text-[#A52443] uppercase">
              <span className="w-6 h-px bg-[#A52443]"/> {heroEyebrow}
            </motion.div>
            <motion.h1 initial={{opacity:0,y:24}} animate={{opacity:1,y:0}} transition={{duration:0.9, delay:0.1}}
              data-nz-edit-id="hero.heading" data-nz-edit-type="text-multiline" data-nz-editable={editMode?'1':undefined}
              className="nz-display mt-5 text-white text-[56px] sm:text-[80px] md:text-[112px] lg:text-[148px] leading-[0.88] sm:leading-[0.86] font-normal">
              <span data-nz-edit-id="hero.heading.line1" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{heroHeading1}</span><br/>
              <span data-nz-edit-id="hero.heading.line2" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{heroHeading2}</span><br/>
              <span data-nz-edit-id="hero.heading.line3" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{heroHeading3}</span><span className="text-[#A52443]">.</span>
            </motion.h1>
            <motion.p initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} transition={{duration:0.9, delay:0.25}}
              data-nz-edit-id="hero.paragraph" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}
              className="mt-5 max-w-lg text-[14px] sm:text-[15px] leading-relaxed text-[#B7B7B7]">
              {heroPara}
            </motion.p>
            <motion.div initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} transition={{duration:0.9, delay:0.35}}
              className="mt-7 flex flex-wrap items-center gap-3">
              <Link href={heroBtn1Url}
                data-nz-edit-id="hero.button.primary" data-nz-edit-type="link" data-nz-editable={editMode?'1':undefined}
                onClick={editMode ? (e)=>e.preventDefault() : undefined}
                className="nz-primary-btn px-5 sm:px-6 py-3 sm:py-3.5 rounded-full inline-flex items-center gap-2 text-[12px] sm:text-[13px] tracking-[0.18em] font-semibold">
                {heroBtn1Txt} <ArrowRight className="w-4 h-4"/>
              </Link>
              <Link href={heroBtn2Url}
                data-nz-edit-id="hero.button.secondary" data-nz-edit-type="link" data-nz-editable={editMode?'1':undefined}
                onClick={editMode ? (e)=>e.preventDefault() : undefined}
                className="px-5 sm:px-6 py-3 sm:py-3.5 rounded-full inline-flex items-center gap-2 text-[12px] sm:text-[13px] tracking-[0.18em] font-semibold border border-white/25 text-white hover:border-[#A52443] hover:text-[#A52443] transition">
                {heroBtn2Txt}
              </Link>
              <Link href={heroBtn3Url}
                data-nz-edit-id="hero.button.tertiary" data-nz-edit-type="link" data-nz-editable={editMode?'1':undefined}
                onClick={editMode ? (e)=>e.preventDefault() : undefined}
                className="px-5 sm:px-6 py-3 sm:py-3.5 rounded-full inline-flex items-center gap-2 text-[12px] sm:text-[13px] tracking-[0.18em] font-semibold border border-[#A52443]/60 bg-[#A52443]/10 text-white hover:bg-[#A52443]/25 hover:border-[#A52443] transition">
                {heroBtn3Txt} <ArrowRight className="w-4 h-4"/>
              </Link>
            </motion.div>
            <motion.div initial={{opacity:0}} animate={{opacity:1}} transition={{duration:0.9, delay:0.5}}
              data-nz-edit-id="hero.location" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}
              className="mt-8 inline-flex items-center gap-2 text-xs text-white/50">
              <MapPin className="w-3.5 h-3.5 text-[#A52443]"/> {heroLocation}
            </motion.div>
          </div>

          {/* Right: Cinematic hero t-shirt */}
          <div className="relative h-[420px] sm:h-[520px] md:h-[600px] lg:h-[700px] overflow-hidden">
            <ParticleHaze/>
            <HeroTshirt mouse={mouse}/>
          </div>
        </div>
      </section>

      {/* ============ FEATURE BAR ============ */}
      <section className="relative -mt-6 md:-mt-4 px-5">
        <div className="max-w-7xl mx-auto rounded-2xl border border-white/10 bg-[#0D0D0D]/85 backdrop-blur-md px-6 py-6 md:py-7">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 md:gap-4">
            {[
              { Icon: Gem,         key: 'quality'   },
              { Icon: Pencil,      key: 'designs'   },
              { Icon: Truck,       key: 'turnaround'},
              { Icon: Lock,        key: 'checkout'  },
            ].map((f, i) => (
              <div key={i} className="flex items-start gap-3" data-nz-edit-id={`featurebar.item.${i}`} data-nz-edit-type="feature-item" data-nz-editable={editMode?'1':undefined}>
                <FeatureIcon Icon={f.Icon}/>
                <div>
                  <div className="text-white font-semibold text-[13px] tracking-[0.14em]"
                    data-nz-edit-id={`featurebar.item.${i}.title`} data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
                    {featureBar[i]?.title || ''}
                  </div>
                  <div className="text-[12px] text-[#B7B7B7] leading-snug mt-1"
                    data-nz-edit-id={`featurebar.item.${i}.body`} data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
                    {featureBar[i]?.body || ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ PRODUCT CATEGORIES ============ */}
      <section id="products" className="relative py-20 md:py-24 px-5">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-end justify-between flex-wrap gap-6 mb-10">
            <div>
              <div className="text-[11px] tracking-[0.28em] font-semibold text-[#A52443] uppercase"
                data-nz-edit-id="products.eyebrow" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
                {collectionEyebrow}
              </div>
              <h2 className="mt-3 nz-display text-white text-4xl md:text-6xl leading-[0.9]">
                <span data-nz-edit-id="products.heading.line1" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{collectionHead1}</span><br/>
                <span data-nz-edit-id="products.heading.line2" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{collectionHead2}</span>
              </h2>
            </div>
            <Link href={openStudioHref}
              data-nz-edit-id="products.openstudio" data-nz-edit-type="link" data-nz-editable={editMode?'1':undefined}
              onClick={editMode ? (e)=>e.preventDefault() : undefined}
              className="hidden md:inline-flex items-center gap-2 text-[12px] tracking-[0.18em] font-semibold text-white/80 hover:text-[#A52443] transition">
              {openStudioText} <ArrowUpRight className="w-4 h-4"/>
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5">
            {productCards.map((p, i) => {
              const isHoodie = p.comingSoon
              const cardInner = (
                <motion.div
                  initial={{opacity:0, y:24}}
                  whileInView={{opacity:1, y:0}}
                  viewport={{once:true, margin:'-40px'}}
                  transition={{duration:0.6, delay: i*0.08, ease:[0.16,1,0.3,1]}}
                  whileHover={{ y: -6 }}
                  className="group relative rounded-[22px] overflow-hidden border border-white/10 bg-gradient-to-b from-[#141014] to-[#0A0A0A] cursor-pointer h-full flex flex-col"
                >
                  {/* Maroon accent overlay */}
                  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none"
                    style={{ background: 'radial-gradient(ellipse at top, rgba(122,16,40,0.30), transparent 60%)' }}/>
                  {/* Product visual */}
                  <div className="relative w-full aspect-[4/5] flex items-center justify-center overflow-hidden"
                    data-nz-edit-id={`products.card.${p.id}.visual`} data-nz-edit-type="section" data-nz-editable={editMode?'1':undefined}>
                    <div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 55%, rgba(122,16,40,0.35), transparent 55%)' }}/>
                    {isHoodie ? (
                      <>
                        <img src={useOverride(`products.card.${p.id}.image.src`, '/hoodie-coming-soon.jpg')} alt={useOverride(`products.card.${p.id}.image.alt`,'Premium Hoodie coming soon')}
                          data-nz-edit-id={`products.card.${p.id}.image`} data-nz-edit-type="image" data-nz-editable={editMode?'1':undefined}
                          className="absolute inset-0 w-full h-full"
                          style={{
                            objectFit: useOverride(`products.card.${p.id}.image.objectFit`, 'cover'),
                            borderRadius: `${useOverride(`products.card.${p.id}.image.borderRadius`, 0)}px`,
                            opacity: useOverride(`products.card.${p.id}.image.opacity`, 1),
                          }}/>
                        <div className="absolute inset-0" style={{background:'linear-gradient(180deg, transparent 40%, rgba(0,0,0,0.75) 100%)'}}/>
                        <div className="absolute inset-0" style={{background:'radial-gradient(circle at 50% 55%, rgba(122,16,40,0.28), transparent 60%)'}}/>
                        {/* Coming soon badge */}
                        <div className="absolute top-3 right-3 bg-[#7A1028] text-white text-[10px] tracking-[0.24em] font-bold px-2.5 py-1 rounded-full shadow-lg"
                          data-nz-edit-id={`products.card.${p.id}.badge`} data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
                          {useOverride(`products.card.${p.id}.badge`, 'COMING SOON')}
                        </div>
                      </>
                    ) : (
                      <div className="w-[78%] h-[86%] relative">
                        <ProductMockup productId={p.id} color={useOverride(`products.card.${p.id}.color`, p.hex)} showPrintArea={false}/>
                      </div>
                    )}
                  </div>
                  {/* Info */}
                  <div className="relative p-5 flex-1 flex flex-col justify-between border-t border-white/5">
                    <div>
                      <div className="nz-display text-2xl tracking-wide text-white"
                        data-nz-edit-id={`products.card.${p.id}.title`} data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{p.title}</div>
                      <div className="mt-1.5 text-[12.5px] text-[#B7B7B7] leading-relaxed"
                        data-nz-edit-id={`products.card.${p.id}.tagline`} data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{p.tagline}</div>
                    </div>
                    <div className="mt-4 inline-flex items-center gap-1.5 text-[11px] tracking-[0.24em] font-semibold text-[#A52443] group-hover:text-white transition">
                      {isHoodie ? 'NOTIFY ME' : 'SHOP NOW'} <ArrowRight className="w-3.5 h-3.5"/>
                    </div>
                  </div>
                </motion.div>
              )
              return isHoodie ? (
                <button key={p.id} type="button" onClick={() => setWaitlistOpen(true)} className="text-left h-full">
                  {cardInner}
                </button>
              ) : (
                <Link key={p.id} href={p.href} className="h-full">{cardInner}</Link>
              )
            })}
          </div>
        </div>
      </section>

      {/* ============ PROCESS SECTION ============ */}
      <ProcessSection/>

      {/* ============ THREE PRODUCTS · REAL PRICES + COLORS ============ */}
      <section id="products-detail" className="relative py-20 md:py-24 px-5">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-end justify-between flex-wrap gap-6 mb-8">
            <div>
              <div className="text-[11px] tracking-[0.28em] font-semibold text-[#A52443] uppercase">Our Products</div>
              <h2 className="mt-3 nz-display text-white text-4xl md:text-5xl leading-[0.9]">THREE PRODUCTS. ENDLESS DESIGNS.</h2>
            </div>
            <Link href="/studio" className="hidden md:inline-flex items-center gap-2 text-[12px] tracking-[0.18em] font-semibold text-white/80 hover:text-[#A52443] transition">
              OPEN STUDIO <ArrowUpRight className="w-4 h-4"/>
            </Link>
          </div>
          <div className="grid md:grid-cols-3 gap-5">
            {Object.values(liveProducts).filter(p => p.status !== 'inactive').map((p, i) => (
              <motion.div key={p.id}
                initial={{opacity:0, y:24}}
                whileInView={{opacity:1, y:0}}
                viewport={{once:true, margin:'-40px'}}
                transition={{duration:0.6, delay: i*0.08, ease:[0.16,1,0.3,1]}}
                className="rounded-[22px] overflow-hidden border border-white/10 bg-[#0D0D0D]">
                <div className="relative w-full aspect-[5/4] flex items-center justify-center">
                  <div className="absolute inset-0" style={{background:'radial-gradient(circle at 50% 55%, rgba(122,16,40,0.30), transparent 55%)'}}/>
                  <div className="relative w-[78%] h-[92%]">
                    <ProductMockup productId={p.id} color={p.colors[0].hex} showPrintArea={false}/>
                  </div>
                </div>
                <div className="p-5 border-t border-white/5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="text-white font-semibold text-lg">{p.name}</div>
                      <div className="text-sm text-[#B7B7B7]">{p.tagline}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] tracking-[0.2em] text-white/50 uppercase">from</div>
                      <div className="nz-display text-2xl text-[#A52443]">${p.basePrice}</div>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center gap-1.5 flex-wrap">
                    {p.colors.slice(0,9).map(c => (
                      <div key={c.id} className="w-5 h-5 rounded-full border border-white/25" style={{background:c.hex}} title={c.name}/>
                    ))}
                  </div>
                  <Link href={`/studio?product=${p.id}`} className="mt-5 nz-primary-btn w-full py-2.5 rounded-full text-[12px] tracking-[0.18em] font-semibold inline-flex items-center justify-center gap-2">
                    CUSTOMIZE <ArrowRight className="w-3.5 h-3.5"/>
                  </Link>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ HOW IT WORKS · 4 STEPS ============ */}
      <section id="how" className="relative py-20 md:py-24 px-5">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-10">
            <div className="text-[11px] tracking-[0.28em] font-semibold text-[#A52443] uppercase">How It Works</div>
            <h2 className="mt-3 nz-display text-white text-4xl md:text-5xl leading-[0.9]">FROM IDEA TO WORN IN DAYS.</h2>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { title: 'Upload Artwork', body: 'PNG, JPG, SVG, or PDF — drop it in the studio.' },
              { title: 'Create & Place', body: 'Drag, resize, and place your design exactly how you want.' },
              { title: 'Instant Quote',  body: 'Get a live price based on your design and options.' },
              { title: 'We Print & Ship',body: 'Quality DTF printing in St. Louis or local pickup.' },
            ].map((s, i) => (
              <motion.div key={i}
                initial={{opacity:0, y:20}}
                whileInView={{opacity:1, y:0}}
                viewport={{once:true}}
                transition={{duration:0.5, delay: i*0.08}}
                className="rounded-2xl border border-white/10 bg-[#0D0D0D] p-6">
                <div className="w-11 h-11 rounded-lg flex items-center justify-center border border-[rgba(122,16,40,0.55)] bg-[rgba(122,16,40,0.10)]">
                  <span className="nz-display text-xl text-[#A52443]">{String(i+1).padStart(2,'0')}</span>
                </div>
                <div className="mt-4 text-white font-semibold text-[15px]">{s.title}</div>
                <div className="mt-1.5 text-[13px] text-[#B7B7B7] leading-relaxed">{s.body}</div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ BOTTOM FEATURE STRIP ============ */}
      <section className="relative px-5 py-10">
        <div className="max-w-7xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-4">
          {(useOverride('bottomstrip.items', [
            { title: 'DTF TECHNOLOGY',  body: 'Vibrant colors. Long lasting.'      },
            { title: 'FAST TURNAROUND', body: 'Locally prepared in St. Louis.'    },
            { title: 'CUSTOM DESIGNS',  body: 'Bring your ideas to life.'         },
            { title: 'SECURE CHECKOUT', body: '100% safe & secure.'               },
          ])).map((f, i) => {
            const Ic = [Gem, Zap, Pencil, ShieldCheck][i] || Gem
            return (
              <div key={i} className="flex items-start gap-3" data-nz-edit-id={`bottomstrip.item.${i}`} data-nz-edit-type="feature-item" data-nz-editable={editMode?'1':undefined}>
                <FeatureIcon Icon={Ic}/>
                <div>
                  <div className="text-white font-semibold text-[12px] tracking-[0.16em]"
                    data-nz-edit-id={`bottomstrip.item.${i}.title`} data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{f.title}</div>
                  <div className="text-[11.5px] text-[#B7B7B7] mt-0.5"
                    data-nz-edit-id={`bottomstrip.item.${i}.body`} data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{f.body}</div>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* ============ RECENT WORK ============ */}
      <RecentWork/>

      {/* ============ REVIEWS ============ */}
      <ReviewsSection/>

      {/* ============ CTA ============ */}
      <section className="relative py-24 px-5">
        <div className="max-w-5xl mx-auto">
          <div className="relative overflow-hidden rounded-[26px] border border-white/10 bg-gradient-to-br from-[#0F0F0F] to-[#0A0507] p-10 md:p-14">
            <div className="absolute -top-32 -right-32 w-[420px] h-[420px] rounded-full pointer-events-none"
              style={{background:'radial-gradient(circle,rgba(122,16,40,0.4),transparent 65%)'}}/>
            <div className="relative">
              <div className="text-[11px] tracking-[0.28em] font-semibold text-[#A52443] uppercase"
                data-nz-edit-id="cta.eyebrow" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
                {useOverride('cta.eyebrow', 'Ready when you are')}
              </div>
              <h3 className="nz-display mt-3 text-white text-4xl md:text-6xl leading-[0.9] max-w-2xl">
                <span data-nz-edit-id="cta.heading.line1" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{useOverride('cta.heading.line1', 'DESIGN IT NOW.')}</span><br/>
                <span data-nz-edit-id="cta.heading.line2" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{useOverride('cta.heading.line2', 'WEAR IT THIS WEEK.')}</span>
              </h3>
              <p className="mt-5 text-[#B7B7B7] max-w-xl"
                data-nz-edit-id="cta.paragraph" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
                {useOverride('cta.paragraph', 'Open the Nomadz Gear studio and see your artwork on a real product in seconds.')}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href={useOverride('cta.button.primary.href', '/studio')}
                  onClick={editMode ? (e)=>e.preventDefault() : undefined}
                  data-nz-edit-id="cta.button.primary" data-nz-edit-type="link" data-nz-editable={editMode?'1':undefined}
                  className="nz-primary-btn px-6 py-3.5 rounded-full inline-flex items-center gap-2 text-[13px] tracking-[0.18em] font-semibold">
                  {useOverride('cta.button.primary.text', 'OPEN DESIGNER STUDIO')} <ArrowRight className="w-4 h-4"/>
                </Link>
                <a href={useOverride('cta.button.secondary.href', '#products')}
                  onClick={editMode ? (e)=>e.preventDefault() : undefined}
                  data-nz-edit-id="cta.button.secondary" data-nz-edit-type="link" data-nz-editable={editMode?'1':undefined}
                  className="px-6 py-3.5 rounded-full inline-flex items-center gap-2 text-[13px] tracking-[0.18em] font-semibold border border-white/25 text-white hover:border-[#A52443] hover:text-[#A52443] transition">
                  {useOverride('cta.button.secondary.text', 'BROWSE PRODUCTS')}
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============ FAQ ============ */}
      <section id="faq" className="relative py-16 px-5">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-10">
            <div className="text-[11px] tracking-[0.28em] font-semibold text-[#A52443] uppercase">FAQ</div>
            <h2 className="nz-display mt-3 text-white text-4xl md:text-5xl leading-[0.9]">ANSWERS, RIGHT HERE.</h2>
          </div>
          <div className="space-y-3">
            {[
              ['What is DTF printing?','DTF (direct-to-film) delivers vivid, durable prints on virtually any garment color with no minimums.'],
              ['How fast is turnaround?','Standard 5–7 business days. Rush 2–3 days for +30%.'],
              ['Can I pick up locally?','Yes — free local pickup in St. Louis, Missouri.'],
              ['What files do you accept?','PNG, SVG, AI, PDF, PSD, JPG. Transparent PNG at 300 DPI works best.'],
              ['How do I pay?','Card via Stripe (Apple Pay / Google Pay supported), or Venmo, Zelle, and Cash App with a confirmation code.'],
            ].map(([q,a],i)=>(
              <details key={i} className="rounded-2xl border border-white/10 bg-[#0D0D0D] p-5 group open:border-[rgba(122,16,40,0.55)]">
                <summary className="cursor-pointer list-none flex items-center justify-between">
                  <span className="font-medium text-white">{q}</span>
                  <span className="text-[#A52443] text-xl group-open:rotate-45 transition-transform">+</span>
                </summary>
                <p className="mt-3 text-[#B7B7B7] text-sm leading-relaxed">{a}</p>
              </details>
            ))}
          </div>
          <div className="text-center mt-6">
            <Link href="/contact" className="text-sm text-[#A52443] hover:text-white transition tracking-[0.14em]">HAVE ANOTHER QUESTION? REACH US →</Link>
          </div>
        </div>
      </section>

      {/* About Us — premium story block, sits directly above the footer */}
      <AboutUs/>

      {/* Public Reviews Carousel — auto-scrolling, pauses on hover, only approved reviews */}
      <ReviewsCarousel/>

      {/* Footer */}
      <NzFooter/>

      {/* Hoodie waitlist modal */}
      <HoodieWaitlistModal open={waitlistOpen} onOpenChange={setWaitlistOpen}/>
    </div>
  )
}

function ProcessSection() {
  const [gallery, setGallery] = useState([])
  useEffect(() => {
    fetch('/api/gallery').then(r => r.json()).then(d => {
      const items = Array.isArray(d?.gallery) ? d.gallery : (Array.isArray(d?.items) ? d.items : [])
      setGallery(items.slice(0, 4))
    }).catch(() => {})
  }, [])
  const heroImg = gallery[0]?.imageDataUrl || gallery[0]?.url || '/products/real/tshirt_maroon_front.png'
  return (
    <section className="relative px-5 py-20 md:py-24">
      <div className="max-w-7xl mx-auto">
        <div className="relative overflow-hidden rounded-[26px] border border-white/10 bg-[#0A0507]">
          <div className="grid md:grid-cols-[1fr_1.1fr] items-stretch">
            {/* Left: Copy */}
            <div className="p-8 md:p-12 lg:p-14 flex flex-col justify-center">
              <div className="text-[11px] tracking-[0.28em] font-semibold text-[#A52443] uppercase">Our Promise</div>
              <h2 className="nz-display mt-4 text-white text-4xl md:text-5xl lg:text-[64px] leading-[0.9]">
                MADE IN<br/>ST. LOUIS.<br/>PRINTED WITH<br/>PRECISION.<br/>CREATED FOR YOU.
              </h2>
              <p className="mt-6 text-[#B7B7B7] max-w-md text-[14px] leading-relaxed">
                Every piece is crafted with care in our St. Louis facility using premium DTF printing technology that stands out and lasts wash after wash.
              </p>
              <div className="mt-8">
                <Link href="#how" className="nz-primary-btn px-6 py-3.5 rounded-full inline-flex items-center gap-2 text-[13px] tracking-[0.18em] font-semibold">
                  SEE OUR PROCESS <ArrowRight className="w-4 h-4"/>
                </Link>
              </div>
            </div>
            {/* Right: Real workshop / product image */}
            <div className="relative min-h-[340px] md:min-h-[520px] overflow-hidden">
              <img src={heroImg} alt="Nomadz Gear printing workshop" className="absolute inset-0 w-full h-full object-cover"/>
              <div className="absolute inset-0" style={{background:'linear-gradient(90deg, #0A0507 0%, rgba(10,5,7,0.4) 30%, rgba(10,5,7,0.2) 60%, rgba(10,5,7,0.65) 100%)'}}/>
              <div className="absolute inset-0" style={{background:'radial-gradient(circle at 60% 50%, rgba(122,16,40,0.30), transparent 60%)'}}/>
              {/* St. Louis stamp */}
              <div className="absolute bottom-6 right-6 w-24 h-24 rounded-full border border-[#A52443]/60 bg-black/40 backdrop-blur-sm flex items-center justify-center text-center">
                <div>
                  <div className="text-[8px] tracking-[0.22em] font-bold text-[#A52443]">ST. LOUIS</div>
                  <div className="text-[8px] tracking-[0.22em] font-bold text-[#A52443]">MO 63xxx</div>
                  <div className="mt-1 text-[7px] tracking-[0.22em] text-white/60">PROUDLY PRINTED</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export default function App() { return <Home /> }

// ═════════════════════════════════════════════════════════════════════════════
// Phase 7 · Named exports — individual sections wrapped as self-contained
// components for use as `legacy-slot` blocks inside Builder pages.  These
// intentionally duplicate the logic of the original `<Home/>` sections so the
// default export stays 1:1 identical to the pre-Builder homepage (safety net).
// ═════════════════════════════════════════════════════════════════════════════

export { ParticleHaze, ProcessSection }

// A static (non-parallax) version of the hero tshirt used inside Builder pages
// where we don't own a mouse-tracking ref.  Preserves the full Framer Motion
// float/sway loop.
export function HeroTshirtStatic() {
  return <HeroTshirt mouse={{ x: 0, y: 0 }}/>
}

export function HeroCopy() {
  const heroRef = useRef(null)
  const [mouse, setMouse] = useState({ x: 0, y: 0 })
  useEffect(() => {
    const el = heroRef.current; if (!el) return
    const onMove = (e) => {
      const r = el.getBoundingClientRect()
      setMouse({ x: (e.clientX - r.left - r.width/2) / r.width, y: (e.clientY - r.top - r.height/2) / r.height })
    }
    el.addEventListener('mousemove', onMove); return () => el.removeEventListener('mousemove', onMove)
  }, [])
  return (
    <section ref={heroRef} className="relative pt-28 md:pt-36 pb-16 md:pb-24">
      <div className="max-w-7xl mx-auto px-5 grid lg:grid-cols-[1.05fr_1fr] gap-10 lg:gap-6 items-center">
        <div className="relative z-10">
          <motion.div initial={{opacity:0,y:16}} animate={{opacity:1,y:0}} transition={{duration:0.7}}
            className="inline-flex items-center gap-2 text-[11px] tracking-[0.28em] font-semibold text-[#A52443] uppercase">
            <span className="w-6 h-px bg-[#A52443]"/> Premium Custom Apparel
          </motion.div>
          <motion.h1 initial={{opacity:0,y:24}} animate={{opacity:1,y:0}} transition={{duration:0.9, delay:0.1}}
            className="nz-display mt-5 text-white text-[56px] sm:text-[80px] md:text-[112px] lg:text-[148px] leading-[0.88] sm:leading-[0.86] font-normal">
            WEAR<br/>YOUR<br/>STORY<span className="text-[#A52443]">.</span>
          </motion.h1>
          <motion.p initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} transition={{duration:0.9, delay:0.25}}
            className="mt-5 max-w-lg text-[14px] sm:text-[15px] leading-relaxed text-[#B7B7B7]">
            Custom apparel made easy. Design premium T-shirts, tote bags, and canvas wallets, professionally printed in St. Louis.
          </motion.p>
          <motion.div initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} transition={{duration:0.9, delay:0.35}}
            className="mt-7 flex flex-wrap items-center gap-3">
            <Link href="/studio" className="nz-primary-btn px-5 sm:px-6 py-3 sm:py-3.5 rounded-full inline-flex items-center gap-2 text-[12px] sm:text-[13px] tracking-[0.18em] font-semibold">
              START DESIGNING <ArrowRight className="w-4 h-4"/>
            </Link>
            <Link href="/shop" className="px-5 sm:px-6 py-3 sm:py-3.5 rounded-full inline-flex items-center gap-2 text-[12px] sm:text-[13px] tracking-[0.18em] font-semibold border border-white/25 text-white hover:border-[#A52443] hover:text-[#A52443] transition">
              SHOP COLLECTION
            </Link>
            <Link href="/transfers" className="px-5 sm:px-6 py-3 sm:py-3.5 rounded-full inline-flex items-center gap-2 text-[12px] sm:text-[13px] tracking-[0.18em] font-semibold border border-[#A52443]/60 bg-[#A52443]/10 text-white hover:bg-[#A52443]/25 hover:border-[#A52443] transition">
              UPLOAD YOUR DESIGN <ArrowRight className="w-4 h-4"/>
            </Link>
          </motion.div>
          <motion.div initial={{opacity:0}} animate={{opacity:1}} transition={{duration:0.9, delay:0.5}}
            className="mt-8 inline-flex items-center gap-2 text-xs text-white/50">
            <MapPin className="w-3.5 h-3.5 text-[#A52443]"/> Printed locally in St. Louis, MO
          </motion.div>
        </div>
        <div className="relative h-[420px] sm:h-[520px] md:h-[600px] lg:h-[700px] overflow-hidden">
          <ParticleHaze/>
          <HeroTshirt mouse={mouse}/>
        </div>
      </div>
    </section>
  )
}

export function FeatureBar() {
  return (
    <section className="relative -mt-6 md:-mt-4 px-5">
      <div className="max-w-7xl mx-auto rounded-2xl border border-white/10 bg-[#0D0D0D]/85 backdrop-blur-md px-6 py-6 md:py-7">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 md:gap-4">
          {[
            { Icon: Gem,    title: 'PREMIUM QUALITY', body: 'Durable garments and professional DTF printing.' },
            { Icon: Pencil, title: 'CUSTOM DESIGNS',  body: 'Upload and position your own artwork.' },
            { Icon: Truck,  title: 'FAST TURNAROUND', body: 'Locally prepared in St. Louis.' },
            { Icon: Lock,   title: 'SECURE CHECKOUT', body: 'Protected payment through Stripe.' },
          ].map((f, i) => (
            <div key={i} className="flex items-start gap-3">
              <FeatureIcon Icon={f.Icon}/>
              <div>
                <div className="text-white font-semibold text-[13px] tracking-[0.14em]">{f.title}</div>
                <div className="text-[12px] text-[#B7B7B7] leading-snug mt-1">{f.body}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function ProductCategoryCards() {
  const [waitlistOpen, setWaitlistOpen] = useState(false)
  const productCards = [
    { id: 'tshirt', title: 'CUSTOM T-SHIRTS', tagline: 'Timeless comfort. Everyday essential.', href: '/studio?product=tshirt', hex: '#7a1220' },
    { id: 'hoodie', title: 'PREMIUM HOODIES', tagline: 'Heavyweight quality. Maximum warmth.', href: null, comingSoon: true },
    { id: 'tote',   title: 'CANVAS TOTE BAGS', tagline: 'Relaxed carry. Modern look.', href: '/studio?product=tote', hex: '#e5d5b0' },
    { id: 'wallet', title: 'CANVAS WALLETS', tagline: 'Your design. No limits.', href: '/studio?product=wallet', hex: '#c9b590' },
  ]
  return (
    <>
      <section id="products" className="relative py-20 md:py-24 px-5">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-end justify-between flex-wrap gap-6 mb-10">
            <div>
              <div className="text-[11px] tracking-[0.28em] font-semibold text-[#A52443] uppercase">The Collection</div>
              <h2 className="mt-3 nz-display text-white text-4xl md:text-6xl leading-[0.9]">DESIGN YOUR<br/>SIGNATURE PIECE.</h2>
            </div>
            <Link href="/studio" className="hidden md:inline-flex items-center gap-2 text-[12px] tracking-[0.18em] font-semibold text-white/80 hover:text-[#A52443] transition">
              OPEN STUDIO <ArrowUpRight className="w-4 h-4"/>
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5">
            {productCards.map((p, i) => {
              const isHoodie = p.comingSoon
              const cardInner = (
                <motion.div initial={{opacity:0, y:24}} whileInView={{opacity:1, y:0}} viewport={{once:true, margin:'-40px'}} transition={{duration:0.6, delay: i*0.08, ease:[0.16,1,0.3,1]}} whileHover={{ y: -6 }}
                  className="group relative rounded-[22px] overflow-hidden border border-white/10 bg-gradient-to-b from-[#141014] to-[#0A0A0A] cursor-pointer h-full flex flex-col">
                  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" style={{ background: 'radial-gradient(ellipse at top, rgba(122,16,40,0.30), transparent 60%)' }}/>
                  <div className="relative w-full aspect-[4/5] flex items-center justify-center overflow-hidden">
                    <div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 55%, rgba(122,16,40,0.35), transparent 55%)' }}/>
                    {isHoodie ? (
                      <>
                        <img src="/hoodie-coming-soon.jpg" alt="Premium Hoodie coming soon" className="absolute inset-0 w-full h-full object-cover"/>
                        <div className="absolute inset-0" style={{background:'linear-gradient(180deg, transparent 40%, rgba(0,0,0,0.75) 100%)'}}/>
                        <div className="absolute inset-0" style={{background:'radial-gradient(circle at 50% 55%, rgba(122,16,40,0.28), transparent 60%)'}}/>
                        <div className="absolute top-3 right-3 bg-[#7A1028] text-white text-[10px] tracking-[0.24em] font-bold px-2.5 py-1 rounded-full shadow-lg">COMING SOON</div>
                      </>
                    ) : (
                      <div className="w-[78%] h-[86%] relative">
                        <ProductMockup productId={p.id} color={p.hex} showPrintArea={false}/>
                      </div>
                    )}
                  </div>
                  <div className="relative p-5 flex-1 flex flex-col justify-between border-t border-white/5">
                    <div>
                      <div className="nz-display text-2xl tracking-wide text-white">{p.title}</div>
                      <div className="mt-1.5 text-[12.5px] text-[#B7B7B7] leading-relaxed">{p.tagline}</div>
                    </div>
                    <div className="mt-4 inline-flex items-center gap-1.5 text-[11px] tracking-[0.24em] font-semibold text-[#A52443] group-hover:text-white transition">
                      {isHoodie ? 'NOTIFY ME' : 'SHOP NOW'} <ArrowRight className="w-3.5 h-3.5"/>
                    </div>
                  </div>
                </motion.div>
              )
              return isHoodie ? (
                <button key={p.id} type="button" onClick={() => setWaitlistOpen(true)} className="text-left h-full">{cardInner}</button>
              ) : (
                <Link key={p.id} href={p.href} className="h-full">{cardInner}</Link>
              )
            })}
          </div>
        </div>
      </section>
      <HoodieWaitlistModal open={waitlistOpen} onOpenChange={setWaitlistOpen}/>
    </>
  )
}

export function ProductsDetailed() {
  const [liveProducts, setLiveProducts] = useState(PRODUCTS)
  useEffect(() => {
    fetch('/api/pricing', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : { pricing: null })
      .then(j => { if (j?.pricing) setLiveProducts(mergePricing(j.pricing)) })
      .catch(() => {})
  }, [])
  return (
    <section id="products-detail" className="relative py-20 md:py-24 px-5">
      <div className="max-w-7xl mx-auto">
        <div className="flex items-end justify-between flex-wrap gap-6 mb-8">
          <div>
            <div className="text-[11px] tracking-[0.28em] font-semibold text-[#A52443] uppercase">Our Products</div>
            <h2 className="mt-3 nz-display text-white text-4xl md:text-5xl leading-[0.9]">THREE PRODUCTS. ENDLESS DESIGNS.</h2>
          </div>
          <Link href="/studio" className="hidden md:inline-flex items-center gap-2 text-[12px] tracking-[0.18em] font-semibold text-white/80 hover:text-[#A52443] transition">
            OPEN STUDIO <ArrowUpRight className="w-4 h-4"/>
          </Link>
        </div>
        <div className="grid md:grid-cols-3 gap-5">
          {Object.values(liveProducts).filter(p => p.status !== 'inactive').map((p, i) => (
            <motion.div key={p.id} initial={{opacity:0, y:24}} whileInView={{opacity:1, y:0}} viewport={{once:true, margin:'-40px'}} transition={{duration:0.6, delay: i*0.08, ease:[0.16,1,0.3,1]}}
              className="rounded-[22px] overflow-hidden border border-white/10 bg-[#0D0D0D]">
              <div className="relative w-full aspect-[5/4] flex items-center justify-center">
                <div className="absolute inset-0" style={{background:'radial-gradient(circle at 50% 55%, rgba(122,16,40,0.30), transparent 55%)'}}/>
                <div className="relative w-[78%] h-[92%]"><ProductMockup productId={p.id} color={p.colors[0].hex} showPrintArea={false}/></div>
              </div>
              <div className="p-5 border-t border-white/5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-white font-semibold text-lg">{p.name}</div>
                    <div className="text-sm text-[#B7B7B7]">{p.tagline}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] tracking-[0.2em] text-white/50 uppercase">from</div>
                    <div className="nz-display text-2xl text-[#A52443]">${p.basePrice}</div>
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-1.5 flex-wrap">
                  {p.colors.slice(0,9).map(c => (
                    <div key={c.id} className="w-5 h-5 rounded-full border border-white/25" style={{background:c.hex}} title={c.name}/>
                  ))}
                </div>
                <Link href={`/studio?product=${p.id}`} className="mt-5 nz-primary-btn w-full py-2.5 rounded-full text-[12px] tracking-[0.18em] font-semibold inline-flex items-center justify-center gap-2">
                  CUSTOMIZE <ArrowRight className="w-3.5 h-3.5"/>
                </Link>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function HowItWorks() {
  return (
    <section id="how" className="relative py-20 md:py-24 px-5">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-10">
          <div className="text-[11px] tracking-[0.28em] font-semibold text-[#A52443] uppercase">How It Works</div>
          <h2 className="mt-3 nz-display text-white text-4xl md:text-5xl leading-[0.9]">FROM IDEA TO WORN IN DAYS.</h2>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { title: 'Upload Artwork', body: 'PNG, JPG, SVG, or PDF — drop it in the studio.' },
            { title: 'Create & Place', body: 'Drag, resize, and place your design exactly how you want.' },
            { title: 'Instant Quote',  body: 'Get a live price based on your design and options.' },
            { title: 'We Print & Ship',body: 'Quality DTF printing in St. Louis or local pickup.' },
          ].map((s, i) => (
            <motion.div key={i} initial={{opacity:0, y:20}} whileInView={{opacity:1, y:0}} viewport={{once:true}} transition={{duration:0.5, delay: i*0.08}}
              className="rounded-2xl border border-white/10 bg-[#0D0D0D] p-6">
              <div className="w-11 h-11 rounded-lg flex items-center justify-center border border-[rgba(122,16,40,0.55)] bg-[rgba(122,16,40,0.10)]">
                <span className="nz-display text-xl text-[#A52443]">{String(i+1).padStart(2,'0')}</span>
              </div>
              <div className="mt-4 text-white font-semibold text-[15px]">{s.title}</div>
              <div className="mt-1.5 text-[13px] text-[#B7B7B7] leading-relaxed">{s.body}</div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function BottomFeatureStrip() {
  return (
    <section className="relative px-5 py-10">
      <div className="max-w-7xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { Icon: Gem,         title: 'DTF TECHNOLOGY', body: 'Vibrant colors. Long lasting.' },
          { Icon: Zap,         title: 'FAST TURNAROUND', body: 'Locally prepared in St. Louis.' },
          { Icon: Pencil,      title: 'CUSTOM DESIGNS', body: 'Bring your ideas to life.' },
          { Icon: ShieldCheck, title: 'SECURE CHECKOUT', body: '100% safe & secure.' },
        ].map((f, i) => (
          <div key={i} className="flex items-start gap-3">
            <FeatureIcon Icon={f.Icon}/>
            <div>
              <div className="text-white font-semibold text-[12px] tracking-[0.16em]">{f.title}</div>
              <div className="text-[11.5px] text-[#B7B7B7] mt-0.5">{f.body}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

export function CtaBlock() {
  return (
    <section className="relative py-24 px-5">
      <div className="max-w-5xl mx-auto">
        <div className="relative overflow-hidden rounded-[26px] border border-white/10 bg-gradient-to-br from-[#0F0F0F] to-[#0A0507] p-10 md:p-14">
          <div className="absolute -top-32 -right-32 w-[420px] h-[420px] rounded-full pointer-events-none" style={{background:'radial-gradient(circle,rgba(122,16,40,0.4),transparent 65%)'}}/>
          <div className="relative">
            <div className="text-[11px] tracking-[0.28em] font-semibold text-[#A52443] uppercase">Ready when you are</div>
            <h3 className="nz-display mt-3 text-white text-4xl md:text-6xl leading-[0.9] max-w-2xl">DESIGN IT NOW.<br/>WEAR IT THIS WEEK.</h3>
            <p className="mt-5 text-[#B7B7B7] max-w-xl">Open the Nomadz Gear studio and see your artwork on a real product in seconds.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/studio" className="nz-primary-btn px-6 py-3.5 rounded-full inline-flex items-center gap-2 text-[13px] tracking-[0.18em] font-semibold">
                OPEN DESIGNER STUDIO <ArrowRight className="w-4 h-4"/>
              </Link>
              <a href="#products" className="px-6 py-3.5 rounded-full inline-flex items-center gap-2 text-[13px] tracking-[0.18em] font-semibold border border-white/25 text-white hover:border-[#A52443] hover:text-[#A52443] transition">
                BROWSE PRODUCTS
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export function FaqBlock() {
  return (
    <section id="faq" className="relative py-16 px-5">
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-10">
          <div className="text-[11px] tracking-[0.28em] font-semibold text-[#A52443] uppercase">FAQ</div>
          <h2 className="nz-display mt-3 text-white text-4xl md:text-5xl leading-[0.9]">ANSWERS, RIGHT HERE.</h2>
        </div>
        <div className="space-y-3">
          {[
            ['What is DTF printing?','DTF (direct-to-film) delivers vivid, durable prints on virtually any garment color with no minimums.'],
            ['How fast is turnaround?','Standard 5–7 business days. Rush 2–3 days for +30%.'],
            ['Can I pick up locally?','Yes — free local pickup in St. Louis, Missouri.'],
            ['What files do you accept?','PNG, SVG, AI, PDF, PSD, JPG. Transparent PNG at 300 DPI works best.'],
            ['How do I pay?','Card via Stripe (Apple Pay / Google Pay supported), or Venmo, Zelle, and Cash App with a confirmation code.'],
          ].map(([q,a],i)=>(
            <details key={i} className="rounded-2xl border border-white/10 bg-[#0D0D0D] p-5 group open:border-[rgba(122,16,40,0.55)]">
              <summary className="cursor-pointer list-none flex items-center justify-between">
                <span className="font-medium text-white">{q}</span>
                <span className="text-[#A52443] text-xl group-open:rotate-45 transition-transform">+</span>
              </summary>
              <p className="mt-3 text-[#B7B7B7] text-sm leading-relaxed">{a}</p>
            </details>
          ))}
        </div>
        <div className="text-center mt-6">
          <Link href="/contact" className="text-sm text-[#A52443] hover:text-white transition tracking-[0.14em]">HAVE ANOTHER QUESTION? REACH US →</Link>
        </div>
      </div>
    </section>
  )
}
