'use client'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { Heart, MapPin, Printer, Star, Truck, Sparkles, ArrowRight, Coffee } from 'lucide-react'
import { useOverride, useEditMode } from '@/lib/homepage/edit-context'

const DEFAULT_FEATURES = [
  { icon: 'Heart',    title: 'Mom Owned',       desc: 'A small business run with love' },
  { icon: 'MapPin',   title: 'St. Louis, MO',   desc: 'Proudly local, always local' },
  { icon: 'Printer',  title: 'Printed In House',desc: 'Designed, printed & pressed by hand' },
  { icon: 'Star',     title: '5-Star Service',  desc: 'Customer happiness is our priority' },
  { icon: 'Truck',    title: 'Fast Turnaround', desc: 'Quick processing, careful packaging' },
]
const ICON_MAP = { Heart, MapPin, Printer, Star, Truck }

/**
 * Premium About Us section for the homepage.
 * Sits directly above the footer. Uses maroon (default) + purple (data-theme) accents
 * via existing globals.css tokens — no hardcoded theme switches needed here.
 */
export default function AboutUs() {
  const editMode = useEditMode()
  const photo    = useOverride('about.photo.src', '/ashley.jpeg')
  const photoAlt = useOverride('about.photo.alt', 'Ashley, founder of Nomadz Gear, holding her baby daughter')
  const eyebrow  = useOverride('about.eyebrow', 'About Us')
  const heading1 = useOverride('about.heading.line1', 'LOCAL GOODS,')
  const heading2 = useOverride('about.heading.line2', 'REAL QUALITY.')
  const meetAshley = useOverride('about.meetashley.title', 'Meet Ashley')
  const ctaTitle = useOverride('about.cta.title', 'Shop Small. Support Local. Support a Mom.')
  const ctaSub   = useOverride('about.cta.subtext', 'Thank you for supporting my small business and our growing dream!')
  const ctaBtnText = useOverride('about.cta.button.text', 'START DESIGNING')
  const ctaBtnHref = useOverride('about.cta.button.href', '/studio')
  const ctaHint  = useOverride('about.cta.hint', 'Create something custom today!')
  const scriptCaption = useOverride('about.photo.caption', 'Every order helps me continue staying home with my daughter and building a dream we\'re proud of.')
  const features = useOverride('about.features', DEFAULT_FEATURES)
  const preventNav = editMode ? (e) => e.preventDefault() : undefined
  return (
    <section id="about" className="relative py-24 md:py-28 px-5 overflow-hidden"
      data-nz-edit-id="about.root" data-nz-edit-type="section" data-nz-editable={editMode?'1':undefined}>
      {/* Ambient orbs — themed via #A52443 / #7A1028 which the purple mode already overrides */}
      <div className="absolute inset-0 pointer-events-none -z-10">
        <div className="absolute -top-32 -left-24 w-[520px] h-[520px] rounded-full opacity-[0.18]" style={{ background: 'radial-gradient(circle, #A52443 0%, transparent 65%)' }}/>
        <div className="absolute bottom-0 right-0 w-[440px] h-[440px] rounded-full opacity-[0.14]" style={{ background: 'radial-gradient(circle, #7A1028 0%, transparent 60%)' }}/>
      </div>

      <div className="max-w-7xl mx-auto">
        {/* Section header */}
        <motion.div
          initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-80px' }} transition={{ duration: 0.5 }}
          className="mb-10 md:mb-14"
        >
          <div className="flex items-center gap-3 mb-2">
            <div className="text-[11px] tracking-[0.28em] font-semibold uppercase text-[#A52443]"
              data-nz-edit-id="about.eyebrow" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
              {eyebrow}
            </div>
            <div className="h-px flex-1 max-w-[180px] bg-gradient-to-r from-[#A52443]/50 to-transparent"/>
          </div>
        </motion.div>

        <div className="grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] gap-10 lg:gap-16 items-start">
          {/* PHOTO CARD */}
          <motion.div
            initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-100px' }} transition={{ duration: 0.6 }}
            className="relative order-1 lg:order-1"
          >
            <div className="relative rounded-[36px] overflow-hidden border border-white/10 shadow-[0_30px_80px_-20px_rgba(122,16,40,0.55)]">
              {/* Photo */}
              <div className="relative aspect-[4/5] w-full">
                <img
                  src={photo}
                  alt={photoAlt}
                  data-nz-edit-id="about.photo" data-nz-edit-type="image" data-nz-editable={editMode?'1':undefined}
                  className="absolute inset-0 w-full h-full object-cover"
                  loading="lazy"
                />
                <div className="absolute inset-0 pointer-events-none" style={{ boxShadow: 'inset 0 0 120px 20px rgba(0,0,0,0.55)' }}/>
                <div className="absolute inset-x-0 bottom-0 h-2/5 pointer-events-none" style={{ background: 'linear-gradient(180deg, transparent 0%, rgba(10,4,8,0.45) 55%, rgba(10,4,8,0.9) 100%)' }}/>
                <Heart className="absolute top-6 left-6 w-6 h-6 text-[#A52443]/70 fill-[#A52443]/25" strokeWidth={1.5}/>
                <div className="absolute bottom-24 right-8 flex gap-1">
                  <Heart className="w-5 h-5 text-[#A52443]/80 fill-[#A52443]/30" strokeWidth={1.5}/>
                  <Heart className="w-4 h-4 text-[#A52443]/60" strokeWidth={1.5}/>
                </div>
                <div className="absolute inset-x-0 bottom-6 px-7 text-center pointer-events-none">
                  <p className="text-white text-[22px] md:text-[26px] leading-tight" style={{ fontFamily: 'var(--font-dancing), "Great Vibes", cursive', textShadow: '0 2px 14px rgba(0,0,0,0.7)' }}
                    data-nz-edit-id="about.photo.caption" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
                    {scriptCaption}
                  </p>
                </div>
              </div>
            </div>
          </motion.div>

          {/* STORY CONTENT */}
          <motion.div
            initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-100px' }} transition={{ duration: 0.6, delay: 0.1 }}
            className="order-2 lg:order-2 space-y-5"
          >
            {/* Title 1 */}
            <div>
              <h2 className="nz-display text-4xl md:text-5xl lg:text-6xl leading-[0.95] tracking-tight">
                <span data-nz-edit-id="about.heading.line1" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{heading1}</span>
                <br/>
                <span className="nz-orange-text" data-nz-edit-id="about.heading.line2" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{heading2}</span>
                <Heart className="inline-block ml-3 w-8 h-8 md:w-9 md:h-9 text-[#A52443] fill-[#A52443]/30 -translate-y-1" strokeWidth={1.5}/>
              </h2>
            </div>

            <p className="text-white/85 text-base md:text-[15.5px] leading-relaxed"
              data-nz-edit-id="about.p1" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
              {useOverride('about.p1', 'Every order is made right here in St. Louis by STL Made Co.')}
            </p>
            <p className="text-white/70 text-sm md:text-[15px] leading-relaxed"
              data-nz-edit-id="about.p2" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
              {useOverride('about.p2', "We don't outsource, mass produce, or send orders to a large warehouse. Every design is printed, pressed, inspected, and packaged by hand in our home studio.")}
            </p>
            <p className="text-white/70 text-sm md:text-[15px] leading-relaxed"
              data-nz-edit-id="about.p3" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
              {useOverride('about.p3', 'From custom T-shirts and canvas tote bags to DTF transfers, every order receives the same care and attention we would expect as customers ourselves.')}
            </p>
            <p className="text-white/70 text-sm md:text-[15px] leading-relaxed"
              data-nz-edit-id="about.p4" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
              {useOverride('about.p4', "When you shop with us, you're supporting a real family, a local small business, and a dream that grows one order at a time.")}
            </p>

            <div className="h-px bg-gradient-to-r from-[#A52443]/30 via-white/10 to-transparent my-6"/>

            {/* Title 2 · Meet Ashley */}
            <div className="flex items-center gap-3">
              <h3 className="text-3xl md:text-4xl text-white" style={{ fontFamily: 'var(--font-dancing), "Great Vibes", cursive' }}
                data-nz-edit-id="about.meetashley.title" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
                {meetAshley}
              </h3>
              <span className="inline-flex items-center gap-1">
                <Heart className="w-5 h-5 text-[#A52443] fill-[#A52443]" strokeWidth={1.5}/>
                <Heart className="w-4 h-4 text-[#A52443]/70 fill-[#A52443]/60" strokeWidth={1.5}/>
              </span>
            </div>

            <p className="text-white/80 text-sm md:text-[15px] leading-relaxed"
              data-nz-edit-id="about.ashley.p1" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
              {useOverride('about.ashley.p1', "Hi! I'm Ashley — the owner, designer, printer, customer service representative, packer, and sometimes the person answering your message while holding my sweet baby girl.")}
            </p>
            <p className="text-white/70 text-sm md:text-[15px] leading-relaxed"
              data-nz-edit-id="about.ashley.p2" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
              {useOverride('about.ashley.p2', 'I started this business after becoming a mom. I wanted to be present for every smile, milestone, first laugh, and all the little moments that pass far too quickly. Instead of returning to a traditional job, I decided to create something of my own that would allow me to stay home with my daughter while building a business I could be proud of.')}
            </p>
            <p className="text-white/70 text-sm md:text-[15px] leading-relaxed"
              data-nz-edit-id="about.ashley.p3" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
              {useOverride('about.ashley.p3', 'What began as a small creative hobby during nap times quickly turned into something much bigger. Today, I personally design, print, press, inspect, and package every order from my home studio in St. Louis.')}
            </p>
            <p className="text-white/70 text-sm md:text-[15px] leading-relaxed"
              data-nz-edit-id="about.ashley.p4" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
              {useOverride('about.ashley.p4', 'My daughter is my biggest inspiration and the heart behind this business. She is the reason I continue learning, improving, and working hard to make every order special. Every shirt I press and every tote bag I prepare helps me continue doing what matters most to me — being home with her while building something meaningful for our family.')}
            </p>
            <p className="text-white/70 text-sm md:text-[15px] leading-relaxed"
              data-nz-edit-id="about.ashley.p5" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
              {useOverride('about.ashley.p5', "This small business is powered by creativity, coffee, and baby giggles. Some days the printer behaves, some days the baby behaves, and occasionally they both decide to test me at the same time — but that's all part of the journey.")}
            </p>
            <p className="text-white/70 text-sm md:text-[15px] leading-relaxed"
              data-nz-edit-id="about.ashley.p6" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
              {useOverride('about.ashley.p6', 'When you order from us, you are not buying from a large corporation. You are supporting a real mom, a real family, and a local dream that is growing one customer at a time.')}
            </p>
            <p className="text-[#A52443] text-sm md:text-[15px] leading-relaxed font-medium"
              data-nz-edit-id="about.ashley.thanks" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
              {useOverride('about.ashley.thanks', 'Thank you for supporting my small business and helping make this dream possible. It truly means more to us than you know.')}
            </p>
          </motion.div>
        </div>

        {/* FEATURE ICONS */}
        <motion.div
          initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-80px' }} transition={{ duration: 0.55, delay: 0.1 }}
          className="mt-14 md:mt-20"
        >
          <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.03] to-white/[0.01] backdrop-blur-sm p-5 md:p-7">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 md:gap-2">
              {features.map((f, i) => {
                const Ic = ICON_MAP[f.icon] || Heart
                return (
                  <div key={i} className="flex flex-col items-center text-center px-2 py-3 group"
                    data-nz-edit-id={`about.feature.${i}`} data-nz-edit-type="feature-item" data-nz-editable={editMode?'1':undefined}>
                    <div className="w-14 h-14 md:w-16 md:h-16 rounded-2xl border border-[#A52443]/40 bg-[#7A1028]/10 flex items-center justify-center mb-3 group-hover:scale-105 group-hover:border-[#A52443]/70 transition">
                      <Ic className="w-6 h-6 md:w-7 md:h-7 text-[#A52443]" strokeWidth={1.6}/>
                    </div>
                    <div className="text-[11px] md:text-[12px] uppercase tracking-[0.16em] font-bold text-white"
                      data-nz-edit-id={`about.feature.${i}.title`} data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{f.title}</div>
                    <div className="text-[10.5px] md:text-[11px] text-white/55 mt-1 leading-snug max-w-[140px]"
                      data-nz-edit-id={`about.feature.${i}.desc`} data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>{f.desc}</div>
                  </div>
                )
              })}
            </div>
          </div>
        </motion.div>

        {/* CTA BANNER */}
        <motion.div
          initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-80px' }} transition={{ duration: 0.6, delay: 0.15 }}
          className="mt-8 md:mt-10"
        >
          <div className="relative overflow-hidden rounded-3xl border border-[#A52443]/40 bg-gradient-to-r from-[#7A1028]/20 via-[#A52443]/15 to-[#7A1028]/20 backdrop-blur-sm p-6 md:p-8">
            <Sparkles className="absolute top-4 left-4 w-6 h-6 text-[#A52443]/40" strokeWidth={1.4}/>
            <Sparkles className="absolute bottom-4 right-4 w-5 h-5 text-[#A52443]/40" strokeWidth={1.4}/>
            <Heart className="absolute top-5 right-6 w-4 h-4 text-[#A52443]/40 fill-[#A52443]/20" strokeWidth={1.5}/>

            <div className="relative flex flex-col md:flex-row items-center gap-6 md:gap-8 justify-between">
              <div className="text-center md:text-left flex-1">
                <div className="text-2xl md:text-3xl lg:text-4xl text-white leading-tight" style={{ fontFamily: 'var(--font-dancing), "Great Vibes", cursive' }}
                  data-nz-edit-id="about.cta.title" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
                  {ctaTitle}
                </div>
                <div className="text-white/70 text-xs md:text-sm mt-2"
                  data-nz-edit-id="about.cta.subtext" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
                  {ctaSub}
                </div>
              </div>
              <div className="flex flex-col items-center">
                <Link href={ctaBtnHref} onClick={preventNav}
                  data-nz-edit-id="about.cta.button" data-nz-edit-type="link" data-nz-editable={editMode?'1':undefined}
                  className="nz-primary-btn inline-flex items-center gap-2 px-7 py-3.5 rounded-full text-[13px] font-semibold tracking-[0.14em]">
                  {ctaBtnText} <ArrowRight className="w-4 h-4"/>
                </Link>
                <div className="text-[11px] text-white/50 mt-2"
                  data-nz-edit-id="about.cta.hint" data-nz-edit-type="text" data-nz-editable={editMode?'1':undefined}>
                  {ctaHint}
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}

