// Phase 7 · Idempotent Homepage / Header / Footer migration.
//
// Reads the LEGACY nav / footer / homepage structure (referenced by their
// stable slugs `home`, `_header`, `_footer` inside `builder_pages`) and
// creates them if they don't already exist.
//
// Idempotency: every call re-uses the existing page by slug; nothing is
// duplicated and nothing is overwritten (unless `force: true` is passed).
// The migration NEVER edits the legacy React source files.

import { v4 as uuidv4 } from 'uuid'
import { MongoClient } from 'mongodb'
import { sanitizeTree } from './blocks'

let __client = null
async function getDb() {
  if (!__client) __client = await MongoClient.connect(process.env.MONGO_URL)
  return __client.db(process.env.DB_NAME || 'nomadz_gear')
}

const uid = () => 'blk_' + uuidv4().replace(/-/g, '').slice(0, 10)

// ─── Phase 9 · Editable Hero + CTA blocks ─────────────────────────────────
// The user asked us to preserve ParticleHaze + Framer Motion effects as a
// visual layer but expose the ACTUAL copy (heading, paragraph, buttons)
// as normal editable blocks.  Solution: keep `particle-haze` and
// `hero-tshirt` as legacy visual slots, but rebuild the hero copy column
// out of standard blocks.
function buildEditableHeroSection() {
  return {
    id: uid(), type: 'section',
    props: { paddingY: '96px', paddingX: '24px', maxWidth: '1400px', background: 'transparent', textAlign: 'left', position: 'relative' },
    visibility: allVis(),
    children: [
      // Cinematic background layer — kept as legacy so the animations
      // survive.  Sits absolutely so the editable copy above stays clickable.
      { id: uid(), type: 'legacy-slot', props: { name: 'particle-haze' },      visibility: allVis(), children: [] },
      {
        id: uid(), type: 'container',
        props: { padding: '0px', gap: '24px', direction: 'column', align: 'start', background: 'transparent', radius: '0px', maxWidth: '640px', position: 'relative', zIndex: '2' },
        visibility: allVis(),
        children: [
          { id: uid(), type: 'text',    props: { text: 'PREMIUM CUSTOM APPAREL', align: 'left', color: '#A52443', size: '12px' }, visibility: allVis(), children: [] },
          { id: uid(), type: 'heading', props: { text: 'WEAR YOUR STORY.', level: 1, align: 'left', color: '#ffffff', size: '' }, visibility: allVis(), responsive: { mobile: { size: '56px' }, tablet: { size: '80px' } }, children: [] },
          { id: uid(), type: 'text',    props: { text: 'Custom apparel made easy. Design premium T-shirts, tote bags, and canvas wallets, professionally printed in St. Louis.', align: 'left', color: '#B7B7B7', size: '15px' }, visibility: allVis(), children: [] },
          {
            id: uid(), type: 'container',
            props: { padding: '0px', gap: '12px', direction: 'row', align: 'center', background: 'transparent', radius: '0px', flexWrap: 'wrap' },
            visibility: allVis(),
            children: [
              { id: uid(), type: 'button', props: { text: 'START DESIGNING', href: '/studio', variant: 'primary',   size: 'lg', align: 'left', newTab: false }, visibility: allVis(), children: [] },
              { id: uid(), type: 'button', props: { text: 'SHOP COLLECTION', href: '/shop',   variant: 'secondary', size: 'lg', align: 'left', newTab: false }, visibility: allVis(), children: [] },
              { id: uid(), type: 'button', props: { text: 'UPLOAD YOUR DESIGN', href: '/transfers', variant: 'primary', size: 'lg', align: 'left', newTab: false }, visibility: allVis(), children: [] },
            ],
          },
          { id: uid(), type: 'text', props: { text: '📍 Printed locally in St. Louis, MO', align: 'left', color: 'rgba(255,255,255,0.5)', size: '12px' }, visibility: allVis(), children: [] },
        ],
      },
      // Visual hero mockup — legacy so Framer parallax survives.
      { id: uid(), type: 'legacy-slot', props: { name: 'hero-tshirt' }, visibility: allVis(), children: [] },
    ],
  }
}

// Editable "Ready when you are" CTA — matches CtaBlock content but is now
// composed of normal editable blocks so an admin can rewrite headline, copy
// and buttons visually.
function buildEditableCtaSection() {
  return {
    id: uid(), type: 'section',
    props: { paddingY: '96px', paddingX: '24px', maxWidth: '1200px', background: '#0A0A0A', textAlign: 'center', borderRadius: '26px', borderWidth: '1px', borderStyle: 'solid', borderColor: 'rgba(255,255,255,0.10)' },
    visibility: allVis(),
    children: [
      { id: uid(), type: 'text',    props: { text: 'READY WHEN YOU ARE', align: 'center', color: '#A52443', size: '12px' }, visibility: allVis(), children: [] },
      { id: uid(), type: 'heading', props: { text: 'DESIGN IT NOW. WEAR IT THIS WEEK.', level: 2, align: 'center', color: '#ffffff', size: '' }, visibility: allVis(), children: [] },
      { id: uid(), type: 'text',    props: { text: 'Open the Nomadz Gear studio and see your artwork on a real product in seconds.', align: 'center', color: '#B7B7B7', size: '16px' }, visibility: allVis(), children: [] },
      {
        id: uid(), type: 'container',
        props: { padding: '0px', gap: '12px', direction: 'row', align: 'center', justify: 'center', background: 'transparent', radius: '0px', flexWrap: 'wrap' },
        visibility: allVis(),
        children: [
          { id: uid(), type: 'button', props: { text: 'OPEN DESIGNER STUDIO', href: '/studio',   variant: 'primary',   size: 'lg', align: 'center' }, visibility: allVis(), children: [] },
          { id: uid(), type: 'button', props: { text: 'BROWSE PRODUCTS',      href: '#products', variant: 'secondary', size: 'lg', align: 'center' }, visibility: allVis(), children: [] },
        ],
      },
    ],
  }
}

// ─── Legacy homepage tree (block representation of /app/app/page.js) ──────
// Every "hard to represent" original section is rendered via a `legacy-slot`
// block so animations, dynamic pricing and cinematic effects are preserved.
function buildHomepageTree(variant = 'legacy') {
  const editable = variant === 'editable'
  const heroBlocks = editable
    ? [ buildEditableHeroSection() ]
    : [ { id: uid(), type: 'legacy-slot', props: { name: 'hero-copy' }, visibility: allVis(), children: [] } ]
  const ctaBlocks = editable
    ? [ buildEditableCtaSection() ]
    : [ { id: uid(), type: 'legacy-slot', props: { name: 'cta-block' }, visibility: allVis(), children: [] } ]

  return {
    id: uid(), type: 'section',
    props: { paddingY: '0px', paddingX: '0px', maxWidth: '1400px', background: 'transparent', textAlign: 'left' },
    visibility: { desktop:true, tablet:true, mobile:true },
    children: [
      // Hero — either editable or legacy slot (preserves ParticleHaze + Framer Motion).
      ...heroBlocks,
      { id: uid(), type: 'legacy-slot', props: { name: 'feature-bar' },    visibility: allVis(), children: [] },
      { id: uid(), type: 'legacy-slot', props: { name: 'product-cards' },  visibility: allVis(), children: [] },
      { id: uid(), type: 'legacy-slot', props: { name: 'process-section' },visibility: allVis(), children: [] },
      { id: uid(), type: 'legacy-slot', props: { name: 'product-cards-detailed' }, visibility: allVis(), children: [] },
      { id: uid(), type: 'legacy-slot', props: { name: 'how-it-works' },   visibility: allVis(), children: [] },
      { id: uid(), type: 'legacy-slot', props: { name: 'bottom-feature-strip' }, visibility: allVis(), children: [] },
      { id: uid(), type: 'legacy-slot', props: { name: 'recent-work' },    visibility: allVis(), children: [] },
      { id: uid(), type: 'legacy-slot', props: { name: 'reviews-section' },visibility: allVis(), children: [] },
      ...ctaBlocks,
      { id: uid(), type: 'legacy-slot', props: { name: 'faq-block' },      visibility: allVis(), children: [] },
      { id: uid(), type: 'legacy-slot', props: { name: 'about-us' },       visibility: allVis(), children: [] },
      { id: uid(), type: 'legacy-slot', props: { name: 'reviews-carousel'},visibility: allVis(), children: [] },
    ],
  }
}

function allVis() { return { desktop:true, tablet:true, mobile:true } }

// ─── Header tree (nomads gear default nav) ────────────────────────────────
function buildHeaderTree() {
  return {
    id: uid(), type: 'section',
    props: { paddingY: '18px', paddingX: '24px', maxWidth: '1400px', background: '#0A0A0A', textAlign: 'left' },
    visibility: allVis(),
    children: [
      {
        id: uid(), type: 'container',
        props: { padding: '0px', gap: '20px', direction: 'row', align: 'center', justify: 'space-between', background: 'transparent', radius: '0px' },
        visibility: allVis(),
        children: [
          { id: uid(), type: 'logo', props: { url: '/brand/nomadz-logo.png', alt: 'Nomadz Gear', width: '36px', height: '36px', href: '/', align: 'left', showText: true, text: 'Nomadz Gear' }, visibility: allVis(), children: [] },
          {
            id: uid(), type: 'nav-menu',
            props: {
              items: [
                { label: 'HOME',          href: '/',          children: [] },
                { label: 'ABOUT US',      href: '/#about',    children: [] },
                { label: 'DESIGN STUDIO', href: '/studio',    children: [] },
                { label: 'TRANSFERS',     href: '/transfers', children: [] },
                { label: 'SHOP',          href: '/shop',      children: [] },
                { label: 'HOW IT WORKS',  href: '/#how',      children: [] },
                { label: 'FAQ',           href: '/#faq',      children: [] },
                { label: 'CONTACT',       href: '/contact',   children: [] },
              ],
              orientation: 'horizontal', gap: '22px', align: 'left',
              color: '#e5e5e5', fontSize: '12px', letterSpacing: '0.18em', weight: '500',
            },
            visibility: allVis(), children: [],
          },
          {
            id: uid(), type: 'icon-bar',
            props: { showSearch: false, showAccount: true, accountHref: '/account', showCart: true, cartHref: '/checkout', color: '#e5e5e5', size: '20px', gap: '8px', align: 'right' },
            visibility: allVis(), children: [],
          },
        ],
      },
    ],
  }
}

// ─── Footer tree ──────────────────────────────────────────────────────────
function buildFooterTree() {
  return {
    id: uid(), type: 'section',
    props: { paddingY: '40px', paddingX: '24px', maxWidth: '1400px', background: '#0A0A0A', textAlign: 'left' },
    visibility: allVis(),
    children: [
      {
        id: uid(), type: 'container',
        props: { padding: '0px', gap: '24px', direction: 'row', align: 'center', justify: 'space-between', background: 'transparent', radius: '0px', flexWrap: 'wrap' },
        visibility: allVis(),
        children: [
          {
            id: uid(), type: 'nav-menu',
            props: {
              items: [
                { label: 'Designer Studio', href: '/studio',   children: [] },
                { label: 'Shop',            href: '/shop',     children: [] },
                { label: 'FAQ',             href: '/#faq',     children: [] },
                { label: 'Contact',         href: '/contact',  children: [] },
                { label: 'Cart',            href: '/checkout', children: [] },
              ],
              orientation: 'horizontal', gap: '18px', align: 'left',
              color: '#B7B7B7', fontSize: '13px', letterSpacing: '0.05em', weight: '400',
            },
            visibility: allVis(), children: [],
          },
          {
            id: uid(), type: 'social-icons',
            props: { items: [{ platform: 'instagram', href: 'https://instagram.com/stlmadeco' }], size: '20px', gap: '12px', align: 'right', color: '#A52443' },
            visibility: allVis(), children: [],
          },
        ],
      },
      { id: uid(), type: 'divider', props: { color: 'rgba(255,255,255,0.1)', thickness: '1px', marginY: '24px' }, visibility: allVis(), children: [] },
      { id: uid(), type: 'text', props: { text: '© Nomadz Gear · Printed with pride in St. Louis, MO', align: 'center', color: '#666666', size: '12px' }, visibility: allVis(), children: [] },
    ],
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// The migration entry point.  Fully idempotent — safe to call many times.
// ═════════════════════════════════════════════════════════════════════════════
export async function migrateHomepage({ force = false, admin = 'system', variant = 'legacy' } = {}) {
  const db = await getDb()
  const now = new Date().toISOString()
  const homeVariant = variant === 'editable' ? 'editable' : 'legacy'

  const findBySlug = (slug) => db.collection('builder_pages').findOne({ slug })
  const created = { home: false, header: false, footer: false }
  const results = { home: null, header: null, footer: null }

  const upsert = async (slug, title, type, treeFn) => {
    const existing = await findBySlug(slug)
    if (existing && !force) {
      const { _id, ...clean } = existing
      return { doc: clean, wasCreated: false }
    }
    const pageId = existing?.id || uuidv4()
    const revId = uuidv4()
    const tree = sanitizeTree(treeFn())
    await db.collection('builder_revisions').insertOne({ id: revId, pageId, version: 1, tree, createdBy: admin, createdAt: now, note: force ? 'Force-migrated' : 'Migrated from legacy source' })
    // Publish immediately so `/` can serve the migrated homepage.
    const insertDoc = {
      id: pageId, type,
      title, slug,
      status: 'published',
      draftRevisionId: revId,
      publishedRevisionId: revId,
      seo: existing?.seo || { title: 'Nomadz Gear — Custom Apparel', description: 'Design premium T-shirts, tote bags, and canvas wallets, professionally printed in St. Louis.', ogImage: '', canonical: '', noindex: false },
      createdBy: admin, createdAt: existing?.createdAt || now, updatedAt: now, publishedAt: now,
    }
    if (existing) {
      await db.collection('builder_pages').updateOne({ id: pageId }, { $set: { ...insertDoc, createdAt: existing.createdAt } })
    } else {
      await db.collection('builder_pages').insertOne({ ...insertDoc })
    }
    // Re-fetch so we return the canonical doc without the mutated Mongo `_id`.
    const fresh = await db.collection('builder_pages').findOne({ id: pageId })
    const { _id, ...clean } = fresh
    return { doc: clean, wasCreated: !existing }
  }

  const homeR   = await upsert('home',     'Home',   'page',   () => buildHomepageTree(homeVariant))
  const headerR = await upsert('_header',  'Header', 'header', buildHeaderTree)
  const footerR = await upsert('_footer',  'Footer', 'footer', buildFooterTree)

  results.home = homeR.doc; created.home = homeR.wasCreated
  results.header = headerR.doc; created.header = headerR.wasCreated
  results.footer = footerR.doc; created.footer = footerR.wasCreated

  // Wire them into `builder_site` — but only assign home if:
  //  - We just created (or force-migrated) it AND
  //  - The user has not previously set a different active homepage.
  // Header/footer are auto-wired (safe: LEGACY renderers still serve when
  // HOMEPAGE_BUILDER_ENABLED is off).
  const site = await db.collection('builder_site').findOne({ id: 'site' })
  const $set = { id: 'site', updatedAt: now }
  if (!site || site.headerPageId == null) $set.headerPageId = headerR.doc.id
  if (!site || site.footerPageId == null) $set.footerPageId = footerR.doc.id
  if (force || !site || site.activeHomePageId == null) $set.activeHomePageId = homeR.doc.id
  await db.collection('builder_site').updateOne({ id: 'site' }, { $set }, { upsert: true })

  const finalSite = (await db.collection('builder_site').findOne({ id: 'site' })) || { id: 'site' }
  const { _id, ...cleanSite } = finalSite

  return { created, results, site: cleanSite }
}

// Roll back — clear the site singleton pointers so `/` falls back to legacy.
// The Builder pages themselves are PRESERVED so admins can re-activate later
// without redoing customizations.
export async function restoreLegacyHomepage() {
  const db = await getDb()
  await db.collection('builder_site').updateOne(
    { id: 'site' },
    { $set: { activeHomePageId: null, headerPageId: null, footerPageId: null, updatedAt: new Date().toISOString() } },
    { upsert: true },
  )
  return { ok: true }
}
