'use client'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { motion, useScroll, useTransform } from 'framer-motion'
import { ArrowRight, Upload, Wand2, Zap, ShieldCheck, MapPin, Star, Truck, Package, PaintBucket, Clock, Sparkles } from 'lucide-react'
import NzNav from '@/components/nz/nav'
import ProductMockup from '@/components/nz/product-mockup'
import RecentWork from '@/components/nz/recent-work'
import ReviewsSection from '@/components/nz/reviews-section'
import { PRODUCTS } from '@/lib/pricing'

function FloatingProduct({ productId, color, className, delay = 0, rotate = 0 }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 60, scale: 0.85 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 1, delay, ease: [0.16, 1, 0.3, 1] }}
      className={`absolute ${className}`}
      style={{ transform: `rotate(${rotate}deg)` }}
    >
      <div className="nz-float w-full h-full">
        <ProductMockup productId={productId} color={color} showPrintArea={false} />
      </div>
    </motion.div>
  )
}

// Scroll-triggered 3D reveal product row
function ScrollProductRow() {
  const ref = useRef(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] })
  const tee = { rotate: useTransform(scrollYProgress, [0,1], [-10, 8]),  y: useTransform(scrollYProgress, [0,1], [80, -60]), scale: useTransform(scrollYProgress, [0,1], [0.85, 1.05]) }
  const tot = { rotate: useTransform(scrollYProgress, [0,1], [8, -6]),   y: useTransform(scrollYProgress, [0,1], [120, -40]), scale: useTransform(scrollYProgress, [0,1], [0.8, 1.02]) }
  const wal = { rotate: useTransform(scrollYProgress, [0,1], [-6, 10]),  y: useTransform(scrollYProgress, [0,1], [140, -30]), scale: useTransform(scrollYProgress, [0,1], [0.78, 1.0]) }
  return (
    <div ref={ref} className="relative py-32 overflow-hidden">
      <div className="nz-orb" style={{width:520,height:520,background:'#7A1028',opacity:0.20,top:'20%',left:'-10%'}}/>
      <div className="nz-orb" style={{width:520,height:520,background:'#A52443',opacity:0.15,bottom:'-10%',right:'-10%'}}/>
      <div className="max-w-7xl mx-auto px-5">
        <div className="text-center mb-14">
          <motion.div initial={{opacity:0, y:20}} whileInView={{opacity:1, y:0}} viewport={{once:true}} className="inline-flex items-center gap-2 nz-glass rounded-full px-3 py-1.5 text-xs text-white/80">
            <Sparkles className="w-3.5 h-3.5 text-[#A52443]"/> Scroll to explore
          </motion.div>
          <h2 className="mt-4 text-4xl md:text-6xl font-semibold nz-text-gradient tracking-tight">Real products.<br/>Real premium.</h2>
          <p className="mt-4 text-white/60 max-w-xl mx-auto">Every piece is printed in-house in St. Louis with the same care as the design.</p>
        </div>
        <div className="relative h-[520px]">
          <motion.div style={{ rotate: tee.rotate, y: tee.y, scale: tee.scale }} className="absolute w-[42%] max-w-[380px] h-full left-[30%] top-0 z-20">
            <ProductMockup productId="tshirt" color="#0e0e11" showPrintArea={false} />
          </motion.div>
          <motion.div style={{ rotate: tot.rotate, y: tot.y, scale: tot.scale }} className="absolute w-[36%] max-w-[320px] h-full left-[2%] top-[10%] z-10">
            <ProductMockup productId="tote" color="#e5d5b0" showPrintArea={false} />
          </motion.div>
          <motion.div style={{ rotate: wal.rotate, y: wal.y, scale: wal.scale }} className="absolute w-[36%] max-w-[320px] h-full right-[2%] top-[15%] z-10">
            <ProductMockup productId="wallet" color="#c9b590" showPrintArea={false} />
          </motion.div>
        </div>
      </div>
    </div>
  )
}

function Home() {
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
    <div className="min-h-screen nz-ambient relative overflow-hidden">
      <NzNav />

      <section ref={heroRef} className="relative pt-32 md:pt-40 pb-20 md:pb-28">
        <div className="nz-grid-bg absolute inset-0" />
        <div className="nz-orb" style={{width:420,height:420,background:'#7A1028',opacity:0.28,top:-60,left:-40}} />
        <div className="nz-orb" style={{width:520,height:520,background:'#A52443',opacity:0.20,bottom:-100,right:-80}} />
        <div className="relative max-w-7xl mx-auto px-5 grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <motion.div initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} transition={{duration:0.7}} className="inline-flex items-center gap-2 nz-glass rounded-full px-3 py-1.5 text-xs text-white/80">
              <MapPin className="w-3.5 h-3.5 text-[#A52443]"/> Printed locally in St. Louis, MO
            </motion.div>
            <motion.h1 initial={{opacity:0,y:24}} animate={{opacity:1,y:0}} transition={{duration:0.9, delay:0.1}} className="mt-6 text-5xl md:text-7xl leading-[1.02] font-semibold tracking-tight">
              <span className="nz-text-gradient">Premium Custom Apparel</span><br/>
              <span className="nz-orange-text">&amp; DTF Printing</span>
              <span className="block mt-2 text-2xl md:text-3xl font-medium text-white/80">by STLmadeco Styles</span>
            </motion.h1>
            <motion.p initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} transition={{duration:0.9, delay:0.2}} className="mt-6 max-w-xl text-lg text-white/70">
              High-quality custom apparel printed locally in St. Louis. Fast turnaround, premium materials, and pro-grade results — designed live in your browser.
            </motion.p>
            <motion.div initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} transition={{duration:0.9, delay:0.3}} className="mt-8 flex flex-wrap gap-3">
              <Link href="/studio" className="nz-orange-btn px-6 py-3 rounded-full inline-flex items-center gap-2">
                <Upload className="w-4 h-4"/> Upload Your Design <ArrowRight className="w-4 h-4"/>
              </Link>
              <Link href="#products" className="nz-ghost-btn px-6 py-3 rounded-full inline-flex items-center gap-2">Shop Now</Link>
            </motion.div>
            <div className="mt-10 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-xl">
              {[{icon:Star,label:'5-star rated'},{icon:Zap,label:'Fast turnaround'},{icon:ShieldCheck,label:'Secure checkout'},{icon:Truck,label:'Local pickup'}].map((it,i)=>(
                <div key={i} className="nz-glass rounded-xl px-3 py-2.5 flex items-center gap-2 text-xs text-white/80">
                  <it.icon className="w-3.5 h-3.5 text-[#A52443]"/>{it.label}
                </div>
              ))}
            </div>
          </div>
          <div className="relative h-[520px] md:h-[600px]">
            <motion.div style={{ transform: `translate3d(${mouse.x*20}px, ${mouse.y*15}px, 0)` }} className="absolute inset-0 transition-transform duration-300 ease-out">
              <FloatingProduct productId="tshirt" color="#0e0e11" className="w-[70%] h-[70%] left-[12%] top-[6%]" delay={0.1} rotate={-4} />
              <FloatingProduct productId="tote" color="#e5d5b0" className="w-[42%] h-[42%] left-[-6%] top-[42%]" delay={0.3} rotate={6} />
              <FloatingProduct productId="wallet" color="#c9b590" className="w-[46%] h-[46%] right-[-4%] top-[48%]" delay={0.45} rotate={-6} />
            </motion.div>
            <motion.div initial={{opacity:0, y:20}} animate={{opacity:1, y:0}} transition={{delay:0.7, duration:0.8}} className="absolute -bottom-2 left-2 nz-glass rounded-2xl p-4 max-w-[250px]">
              <div className="flex items-center gap-2 text-xs text-white/60"><Wand2 className="w-3.5 h-3.5 text-[#A52443]"/> AI Price Calculator</div>
              <div className="mt-2 text-2xl font-semibold">$18.<span className="text-white/60 text-base">99</span></div>
              <div className="text-[11px] text-white/50">1 Tee · Medium print · 1 location</div>
            </motion.div>
            <motion.div initial={{opacity:0, y:20}} animate={{opacity:1, y:0}} transition={{delay:0.9, duration:0.8}} className="absolute top-4 right-2 nz-glass rounded-2xl p-4 flex items-center gap-3">
              <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{background:'linear-gradient(135deg,#7A1028,#A52443)'}}><Clock className="w-4 h-4 text-black"/></div>
              <div><div className="text-sm font-medium">5–7 day turnaround</div><div className="text-[11px] text-white/50">Rush available</div></div>
            </motion.div>
          </div>
        </div>
      </section>

      <ScrollProductRow />

      <RecentWork />

      {/* Products */}
      <section id="products" className="relative py-24">
        <div className="max-w-7xl mx-auto px-5">
          <div className="flex items-end justify-between flex-wrap gap-6 mb-10">
            <div>
              <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">The Collection</div>
              <h2 className="mt-2 text-4xl md:text-5xl font-semibold tracking-tight nz-text-gradient">Three products. Endless designs.</h2>
            </div>
            <Link href="/studio" className="nz-ghost-btn px-5 py-2.5 rounded-full text-sm inline-flex items-center gap-2">Open the Studio <ArrowRight className="w-4 h-4"/></Link>
          </div>
          <div className="grid md:grid-cols-3 gap-5">
            {Object.values(PRODUCTS).map((p, i) => (
              <motion.div key={p.id} initial={{opacity:0, y:24}} whileInView={{opacity:1, y:0}} viewport={{once:true}} transition={{duration:0.6, delay: i*0.1}} className="nz-card p-5 group relative overflow-hidden">
                <div className="absolute -top-24 -right-24 w-64 h-64 rounded-full pointer-events-none" style={{background:'radial-gradient(circle,#7A102855,transparent 70%)'}}/>
                <div className="relative w-full aspect-square flex items-center justify-center overflow-hidden mb-5">
                  <div className="h-full aspect-[500/620] max-w-full nz-float-slow" style={{animationDelay:`${i*1.2}s`}}>
                    <ProductMockup productId={p.id} color={p.colors[0].hex} showPrintArea={false} />
                  </div>
                </div>
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-lg font-semibold">{p.name}</div>
                    <div className="text-sm text-white/60">{p.tagline}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-white/50 text-xs">from</div>
                    <div className="text-xl font-semibold nz-orange-text">${p.basePrice}</div>
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-1.5 flex-wrap">
                  {p.colors.slice(0,9).map(c => (
                    <div key={c.id} className="w-5 h-5 rounded-full border border-white/25" style={{background:c.hex}} title={c.name}/>
                  ))}
                </div>
                <Link href={`/studio?product=${p.id}`} className="mt-5 nz-orange-btn w-full py-2.5 rounded-full text-sm inline-flex items-center justify-center gap-2">
                  Customize <ArrowRight className="w-4 h-4"/>
                </Link>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="relative py-24">
        <div className="max-w-7xl mx-auto px-5">
          <div className="text-center mb-14">
            <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">How it works</div>
            <h2 className="mt-2 text-4xl md:text-5xl font-semibold nz-text-gradient">From idea to worn in days.</h2>
          </div>
          <div className="grid md:grid-cols-4 gap-4">
            {[{icon:Upload,title:'Upload artwork',body:'PNG, JPG, SVG, PDF, AI, PSD — drop it into the studio.'},{icon:PaintBucket,title:'Customize live',body:'Drag, scale, and place your design on a real mockup.'},{icon:Wand2,title:'Instant quote',body:'Our AI price calculator updates as you customize.'},{icon:Package,title:'Pickup or ship',body:'Grab it locally in St. Louis or ship anywhere.'}].map((s, i) => (
              <motion.div key={i} initial={{opacity:0, y:20}} whileInView={{opacity:1, y:0}} viewport={{once:true}} transition={{duration:0.5, delay: i*0.08}} className="nz-card p-6">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{background:'linear-gradient(135deg,#7A1028,#A52443)'}}><s.icon className="w-5 h-5 text-black"/></div>
                <div className="mt-4 text-white/50 text-xs">Step {String(i+1).padStart(2,'0')}</div>
                <div className="mt-1 text-lg font-semibold">{s.title}</div>
                <div className="mt-2 text-sm text-white/60">{s.body}</div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      <section id="faq" className="relative py-24">
        <div className="max-w-7xl mx-auto px-5 mb-16">
          <div className="text-center mb-10">
            <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Loved locally</div>
            <h2 className="mt-2 text-4xl md:text-5xl font-semibold nz-text-gradient">What our customers say.</h2>
          </div>
          <div className="grid md:grid-cols-3 gap-4">
            {[
              { name: 'Marcus J.', role: 'Local band merch', body: 'Turnaround was 5 days. Prints look amazing on our black tees. Cotton is thick, holds up wash after wash.', stars: 5 },
              { name: 'Rachel D.', role: 'Small business owner', body: 'Ordered 40 canvas totes for our launch. Quality is unreal — customers keep asking where we got them. St. Louis pickup was clutch.', stars: 5 },
              { name: 'Kevin T.', role: 'Church volunteer', body: 'The AI price calculator saved me a phone call. Uploaded the design, saw the price, ordered. Wallets came out perfect.', stars: 5 },
            ].map((r,i)=>(
              <div key={i} className="nz-card p-5">
                <div className="flex gap-0.5 text-[#A52443]">
                  {Array.from({length:r.stars}).map((_,i)=>(<span key={i}>★</span>))}
                </div>
                <p className="mt-3 text-white/80 text-sm leading-relaxed">"{r.body}"</p>
                <div className="mt-4 pt-4 border-t border-white/5 text-xs">
                  <div className="font-medium">{r.name}</div>
                  <div className="text-white/50">{r.role}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="text-center mt-6 text-[11px] text-white/40">
            Placeholder testimonials shown until real Google Reviews are connected.
          </div>
        </div>

        <div className="max-w-4xl mx-auto px-5">
          <div className="text-center mb-10">
            <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Frequently Asked</div>
            <h2 className="mt-2 text-4xl font-semibold nz-text-gradient">Answers, right here.</h2>
          </div>
          <div className="space-y-3">
            {[['What is DTF printing?','DTF (direct-to-film) delivers vivid, durable prints on virtually any garment color with no minimums.'],['How fast is turnaround?','Standard 5–7 business days. Rush 2–3 days for +30%.'],['Can I pick up locally?','Yes — free local pickup in St. Louis, Missouri.'],['What files do you accept?','PNG, SVG, AI, PDF, PSD, JPG. Transparent PNG at 300 DPI works best.'],['How do I pay?','Card via Stripe (Apple Pay / Google Pay supported), or Venmo, Zelle, and Cash App with a confirmation code.']].map(([q,a],i)=>(
              <details key={i} className="nz-card p-5 group">
                <summary className="cursor-pointer list-none flex items-center justify-between"><span className="font-medium">{q}</span><span className="text-[#A52443] group-open:rotate-45 transition-transform">+</span></summary>
                <p className="mt-3 text-white/60 text-sm">{a}</p>
              </details>
            ))}
          </div>
          <div className="text-center mt-6">
            <Link href="/contact" className="text-sm text-[#A52443] hover:underline">Have another question? Reach us →</Link>
          </div>
        </div>
      </section>

      <section className="relative py-24">
        <div className="max-w-5xl mx-auto px-5">
          <div className="nz-card p-10 md:p-14 relative overflow-hidden">
            <div className="nz-orb" style={{width:340,height:340,background:'#7A1028',opacity:0.35,top:-80,right:-80}}/>
            <div className="relative">
              <h3 className="text-4xl md:text-5xl font-semibold tracking-tight nz-text-gradient max-w-2xl">Design it now. Wear it this week.</h3>
              <p className="mt-4 text-white/60 max-w-xl">Open the Nomadz Gear studio and see your artwork on a real product in seconds.</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/studio" className="nz-orange-btn px-6 py-3 rounded-full inline-flex items-center gap-2">Open Designer Studio <ArrowRight className="w-4 h-4"/></Link>
                <a href="#products" className="nz-ghost-btn px-6 py-3 rounded-full inline-flex items-center gap-2">Browse products</a>
              </div>
            </div>
          </div>
        </div>
      </section>

      <ReviewsSection/>

      {/* Real product photos showcase */}
      <section id="products-real" className="py-20 px-5 relative">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-10">
            <div className="text-xs uppercase tracking-[0.2em] text-[#A52443]">Available in</div>
            <h2 className="mt-2 text-4xl md:text-5xl font-semibold nz-text-gradient">9 Premium colors</h2>
            <p className="mt-3 text-white/60 text-sm max-w-xl mx-auto">100% ring-spun cotton. Real Bella+Canvas / Gildan bases — photographed as they arrive in-studio, ready for DTF.</p>
          </div>
          <div className="grid md:grid-cols-2 gap-6 items-center">
            <div className="nz-card p-4 overflow-hidden">
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">T-Shirts · 9 colors</div>
              <img src="/products/real/tshirts-grid.png" alt="Nomadz Gear T-Shirt color options" className="w-full h-auto rounded-xl"/>
            </div>
            <div className="nz-card p-4 overflow-hidden">
              <div className="text-[10px] uppercase tracking-widest text-white/50 mb-2">Canvas Tote Bags · Natural &amp; White</div>
              <img src="/products/real/totes.png" alt="Nomadz Gear Canvas Tote Bags" className="w-full h-auto rounded-xl"/>
            </div>
          </div>
          <div className="text-center mt-8">
            <Link href="/studio" className="nz-orange-btn inline-flex items-center gap-2 px-6 py-3 rounded-full">Start designing on real products <ArrowRight className="w-4 h-4"/></Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/5 py-10">
        <div className="max-w-7xl mx-auto px-5 flex flex-wrap items-center justify-between gap-4 text-sm text-white/50">
          <div className="flex items-center gap-2">
            <img src="/brand/nomadz-logo.png" alt="" className="h-6 w-6 object-contain"/>
            <span>© {new Date().getFullYear()} Nomadz Gear · St. Louis, MO · 100% cotton apparel</span>
          </div>
          <div className="flex gap-5 items-center">
            <Link href="/studio">Designer Studio</Link>
            <a href="#products">Shop</a>
            <a href="#faq">FAQ</a>
            <Link href="/contact">Contact</Link>
            <Link href="/checkout">Cart</Link>
            <a href="https://instagram.com/stlmadeco" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#A52443] hover:text-white">
              <span className="text-xs">@stlmadeco</span>
            </a>
            <Link href="/admin/login" className="text-white/30 hover:text-white/60 text-xs">Admin</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default function App() { return <Home /> }
