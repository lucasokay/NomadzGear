// Server-side renderer for a Builder block tree.  Runs inside an RSC.  Never
// includes client JS unless the block explicitly needs it — Phase 1 emits pure
// static HTML.
//
// The renderer is defensive:  it re-sanitizes the tree at render time even if
// the DB already contains sanitized data (belt-and-braces against corrupt docs).

import { BLOCKS, sanitizeTree } from './blocks'
import { tokensToCssVars, themeBaseStylesheet } from './theme-tokens'
import { LegacySlot } from './legacy-slots.jsx'
import { shopKey as _shopKey, catKey as _catKey } from './shop-data.js'

// Phase 5 · Responsive CSS emitter.
// Walk the tree and generate a scoped stylesheet with @media queries for every
// block that has responsive overrides.  Each block wrapper gets a unique class
// `nzb-{id}`.  Base styles are inlined for compatibility; responsive overrides
// are emitted as media rules keyed on the iframe's own viewport width — which
// is exactly what the editor's device toolbar simulates.
// Breakpoints match /lib/site-builder/blocks.js defaults:
//   mobile ≤ 767px  ·  tablet 768–1023px  ·  desktop ≥ 1024px
// Phase 5-patch · media queries are now derived from the active theme's
// breakpoint tokens (see `resolveBreakpoints`).  The old sabit MEDIA constant
// has been removed.

// Helper: derive breakpoint media queries from theme tokens, with strict
// server-side validation.  Falls back to defaults when tokens are missing or
// invalid so an existing published site keeps working.
export function resolveBreakpoints(theme) {
  const raw = theme?.tokens?.breakpoints || {}
  let tablet = parseInt(raw.tablet, 10)
  let mobile = parseInt(raw.mobile, 10)
  if (!isFinite(tablet) || tablet < 400 || tablet > 1920) tablet = 1023
  if (!isFinite(mobile) || mobile < 240 || mobile > 900)  mobile = 767
  // Prevent overlap or inverted ranges (mobile must be strictly below tablet).
  if (mobile >= tablet) { tablet = 1023; mobile = 767 }
  return { tablet, mobile }
}

function inlineStyle(obj) {
  const out = {}
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === '' || v == null) continue
    out[k] = v
  }
  return out
}

// Given a set of props for a block, return the CSS text (JS object).
function propsToCss(type, p) {
  const style = {}
  const add = (k, v) => { if (v !== '' && v != null) style[k] = v }
  if (type === 'section') {
    add('background', p.background); add('text-align', p.textAlign)
    if (p.paddingY || p.paddingX) style['padding'] = `${p.paddingY || '0'} ${p.paddingX || '0'}`
    add('min-height', p.minHeight); add('min-width', p.minWidth); add('max-height', p.maxHeight)
  } else if (type === 'container') {
    add('display', 'flex')
    add('flex-direction', p.direction); add('align-items', p.align === 'stretch' ? 'stretch' : p.align)
    add('gap', p.gap); add('padding', p.padding); add('background', p.background); add('border-radius', p.radius)
    add('flex-wrap', p.flexWrap); add('justify-content', p.justify)
    if (p.gridColumns) { style['display'] = 'grid'; style['grid-template-columns'] = p.gridColumns }
    if (p.gridRows)    { style['display'] = 'grid'; style['grid-template-rows']    = p.gridRows }
    if (p.gridGap)     style['gap'] = p.gridGap
    add('min-width', p.minWidth); add('max-width', p.maxWidth)
    add('min-height', p.minHeight); add('max-height', p.maxHeight)
    add('order', p.order)
  } else if (type === 'heading' || type === 'text') {
    add('text-align', p.align); add('color', p.color); add('font-size', p.size)
  } else if (type === 'image') {
    add('width', p.width); add('height', p.height); add('border-radius', p.radius)
  } else if (type === 'spacer')  { add('height', p.height) }
  else if (type === 'divider')   { if (p.color && p.thickness) style['border-top'] = `${p.thickness} solid ${p.color}`; if (p.marginY) style['margin'] = `${p.marginY} 0` }
  // Cross-type advanced properties (section + container)
  if (type === 'section' || type === 'container') {
    add('opacity', p.opacity); add('position', p.position)
    add('top', p.top); add('right', p.right); add('bottom', p.bottom); add('left', p.left)
    add('z-index', p.zIndex)
    if (p.borderWidth || p.borderStyle || p.borderColor) {
      const bw = p.borderWidth || '1px'; const bs = p.borderStyle || 'solid'; const bc = p.borderColor || '#000'
      style['border'] = `${bw} ${bs} ${bc}`
    }
    add('border-radius', p.borderRadius)
    add('box-shadow', p.boxShadow)
  }
  return style
}
function styleToText(obj) {
  return Object.entries(obj).map(([k,v]) => `${k}:${v}`).join(';')
}

function collectResponsiveCss(node, out, bps) {
  if (!node) return
  const cls = `nzb-${node.id}`
  const baseProps = node.props || {}
  const rules = { desktop: propsToCss(node.type, baseProps), tablet: {}, mobile: {} }
  for (const bp of ['tablet', 'mobile']) {
    const over = node.responsive?.[bp]
    if (!over || !Object.keys(over).length) continue
    const merged = { ...baseProps, ...over }
    const full = propsToCss(node.type, merged)
    const previous = bp === 'mobile'
      ? { ...propsToCss(node.type, baseProps), ...propsToCss(node.type, { ...baseProps, ...(node.responsive?.tablet || {}) }) }
      : propsToCss(node.type, baseProps)
    for (const [k, v] of Object.entries(full)) {
      if (previous[k] !== v) rules[bp][k] = v
    }
  }
  const vis = node.visibility || {}
  for (const bp of ['desktop','tablet','mobile']) {
    if (vis[bp] === false) rules[bp]['display'] = 'none'
  }
  const tabletMq = `(max-width: ${bps.tablet}px)`
  const mobileMq = `(max-width: ${bps.mobile}px)`
  if (Object.keys(rules.tablet).length) out.push(`@media ${tabletMq}{.${cls}{${styleToText(rules.tablet)}}}`)
  if (Object.keys(rules.mobile).length) out.push(`@media ${mobileMq}{.${cls}{${styleToText(rules.mobile)}}}`)
  // Phase 5-patch · child order overrides per breakpoint.
  // Emit `order: N` for each child in the responsive order array.
  const co = node.childOrder || {}
  for (const bp of ['tablet', 'mobile']) {
    const arr = co[bp]
    if (!Array.isArray(arr) || !arr.length) continue
    const mq = bp === 'mobile' ? mobileMq : tabletMq
    const parentSel = `.${cls}`
    const orderRules = arr.map((childId, i) => `${parentSel} > .nzb-${childId}{order:${i}}`).join('')
    if (orderRules) out.push(`@media ${mq}{${parentSel}{display:flex;flex-wrap:wrap}${orderRules}}`)
  }
  for (const c of (node.children || [])) collectResponsiveCss(c, out, bps)
}

export function generateResponsiveStylesheet(tree, theme) {
  const out = []
  const bps = resolveBreakpoints(theme)
  collectResponsiveCss(tree, out, bps)
  return out.join('\n')
}

function Section({ props, children }) {
  const wrapStyle = inlineStyle({
    background: props.background,
    padding: `${props.paddingY} ${props.paddingX}`,
    textAlign: props.textAlign,
    minHeight: props.minHeight || undefined,
  })
  const innerStyle = inlineStyle({
    maxWidth: props.maxWidth,
    margin: '0 auto',
  })
  return (
    <section style={wrapStyle}>
      <div style={innerStyle}>{children}</div>
    </section>
  )
}

function Container({ props, children }) {
  const style = inlineStyle({
    display: 'flex',
    flexDirection: props.direction,
    alignItems: props.align === 'stretch' ? 'stretch' : props.align,
    gap: props.gap,
    padding: props.padding,
    background: props.background,
    borderRadius: props.radius,
  })
  return <div style={style}>{children}</div>
}

function Heading({ props }) {
  const Tag = `h${props.level}`
  // Only override tokens if the user provided explicit values on the block.
  // Empty ⇒ inherit from the theme baseline stylesheet (nz-themed h1..h6).
  const style = inlineStyle({ textAlign: props.align, color: props.color || undefined, fontSize: props.size || undefined, margin: 0 })
  return <Tag style={style}>{props.text}</Tag>
}

function Text({ props }) {
  const style = inlineStyle({ textAlign: props.align, color: props.color || undefined, fontSize: props.size || undefined, margin: 0 })
  return <p style={style}>{props.text}</p>
}

function Button({ props }) {
  const align = props.align
  const variant = ['primary','secondary','ghost','link'].includes(props.variant) ? props.variant : 'primary'
  // Map legacy `link` variant to the outline class.
  const cls = `nz-btn nz-btn-${variant === 'link' ? 'outline' : variant}`
  // Optional per-size adjustments via inline style — kept minimal so the theme
  // owns the visual language.
  const sizeStyle = props.size === 'sm'
    ? { fontSize: '13px' }
    : props.size === 'lg'
      ? { fontSize: '17px' }
      : { fontSize: '15px' }
  const wrapStyle = inlineStyle({ textAlign: align })
  if (!props.href) return <div style={wrapStyle}><span className={cls} style={sizeStyle}>{props.text}</span></div>
  return (
    <div style={wrapStyle}>
      <a href={props.href} target={props.newTab ? '_blank' : undefined} rel={props.newTab ? 'noopener noreferrer' : undefined} className={cls} style={sizeStyle}>{props.text}</a>
    </div>
  )
}

function ImageBlock({ props }) {
  const wrapStyle = inlineStyle({ textAlign: props.align, width: '100%' })
  const imgStyle = inlineStyle({
    display: 'inline-block',
    width: props.width,
    height: props.height,
    borderRadius: props.radius,
    maxWidth: '100%',
    objectFit: 'cover',
  })
  if (!props.url) {
    return <div style={wrapStyle}><div style={{ ...imgStyle, background: '#f5f5f5', minHeight: '160px', display:'inline-flex', alignItems:'center', justifyContent:'center', color:'#999', fontSize:'12px' }}>No image</div></div>
  }
  const img = <img src={props.url} alt={props.alt} style={imgStyle}/>
  return <div style={wrapStyle}>{props.href ? <a href={props.href}>{img}</a> : img}</div>
}

function Spacer({ props }) { return <div style={{ height: props.height }} aria-hidden/> }
function Divider({ props }) {
  return <hr style={{ border: 0, borderTop: `${props.thickness} solid ${props.color}`, margin: `${props.marginY} 0` }}/>
}

// ─── Phase 7 · Header / Footer / Homepage blocks ─────────────────────────
function LogoBlock({ props }) {
  const wrapStyle = inlineStyle({ textAlign: props.align, display: 'flex', alignItems: 'center', justifyContent: props.align === 'center' ? 'center' : props.align === 'right' ? 'flex-end' : 'flex-start', gap: '10px' })
  const imgStyle = inlineStyle({ width: props.width, height: props.height, objectFit: 'contain' })
  const inner = (
    <>
      {props.url ? <img src={props.url} alt={props.alt || 'Logo'} style={imgStyle}/> : null}
      {props.showText && props.text ? <span style={{ fontFamily: 'var(--nz-font-heading)', fontWeight: 700, fontSize: '18px', letterSpacing: '0.02em' }}>{props.text}</span> : null}
    </>
  )
  return <div style={wrapStyle}>{props.href ? <a href={props.href} style={{ display:'inline-flex', alignItems:'center', gap:'10px', textDecoration: 'none', color: 'inherit' }}>{inner}</a> : inner}</div>
}

function NavMenuBlock({ props }) {
  const wrap = inlineStyle({
    display: 'flex', gap: props.gap,
    flexDirection: props.orientation === 'vertical' ? 'column' : 'row',
    alignItems: props.orientation === 'vertical' ? (props.align === 'right' ? 'flex-end' : props.align === 'center' ? 'center' : 'flex-start') : 'center',
    justifyContent: props.align === 'right' ? 'flex-end' : props.align === 'center' ? 'center' : 'flex-start',
    flexWrap: 'wrap',
  })
  const link = inlineStyle({
    color: props.color || 'inherit', textDecoration: 'none',
    fontSize: props.fontSize || undefined, letterSpacing: props.letterSpacing || undefined, fontWeight: props.weight || undefined,
    position: 'relative', display: 'inline-flex', alignItems: 'center', gap: '6px',
  })
  return (
    <nav style={wrap} className="nz-nav-menu">
      {(props.items || []).map((it, i) => (
        <div key={i} className="nz-nav-item" style={{ position:'relative' }}>
          <a href={it.href || '#'} style={link}>{it.label}{it.children?.length ? <span style={{ opacity:0.6, fontSize:'10px' }}>▾</span> : null}</a>
          {it.children?.length > 0 && (
            <div className="nz-nav-dropdown" style={{ position:'absolute', top:'100%', left:0, minWidth:'180px', background:'var(--nz-color-background,#111)', border:'1px solid var(--nz-color-border,rgba(255,255,255,0.1))', borderRadius:'var(--nz-radius-md,8px)', padding:'8px 0', boxShadow:'var(--nz-shadow-lg, 0 10px 30px rgba(0,0,0,0.4))', display:'none', flexDirection:'column', zIndex: 60, marginTop:'4px' }}>
              {it.children.map((ch, j) => (
                <a key={j} href={ch.href || '#'} style={{ padding:'8px 16px', color:'inherit', textDecoration:'none', fontSize:'13px', whiteSpace:'nowrap' }}>{ch.label}</a>
              ))}
            </div>
          )}
        </div>
      ))}
      {/* Show dropdown on hover via a scoped tag rule */}
      <style dangerouslySetInnerHTML={{ __html: `.nz-nav-item:hover>.nz-nav-dropdown{display:flex !important}` }}/>
    </nav>
  )
}

function IconWrap({ href, label, children }) {
  return <a href={href} aria-label={label} style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', color: 'inherit', textDecoration: 'none', width:'36px', height:'36px', borderRadius:'999px' }}>{children}</a>
}
function IconBarBlock({ props }) {
  const wrap = inlineStyle({
    display: 'flex', gap: props.gap, alignItems: 'center',
    justifyContent: props.align === 'right' ? 'flex-end' : props.align === 'center' ? 'center' : 'flex-start',
    color: props.color || 'inherit',
  })
  const sz = { width: props.size, height: props.size }
  return (
    <div style={wrap}>
      {props.showSearch && (
        <IconWrap href={props.searchHref} label="Search">
          <svg xmlns="http://www.w3.org/2000/svg" style={sz} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
        </IconWrap>
      )}
      {props.showAccount && (
        <IconWrap href={props.accountHref} label="Account">
          <svg xmlns="http://www.w3.org/2000/svg" style={sz} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/></svg>
        </IconWrap>
      )}
      {props.showCart && (
        <IconWrap href={props.cartHref} label="Cart">
          <svg xmlns="http://www.w3.org/2000/svg" style={sz} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 0-8 0"/></svg>
        </IconWrap>
      )}
    </div>
  )
}

function SocialIconsBlock({ props }) {
  const wrap = inlineStyle({
    display:'flex', gap: props.gap, alignItems:'center',
    justifyContent: props.align === 'right' ? 'flex-end' : props.align === 'center' ? 'center' : 'flex-start',
    color: props.color || 'inherit',
  })
  const sz = { width: props.size, height: props.size }
  const PATH = {
    instagram: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" style={sz}><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg>,
    facebook:  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" style={sz}><path d="M22 12a10 10 0 1 0-11.5 9.9v-7H8v-3h2.5V9.5C10.5 7 12 5.7 14.2 5.7c1 0 2.1.2 2.1.2v2.3h-1.2c-1.2 0-1.6.7-1.6 1.5V12h2.7l-.4 3H13.5v7A10 10 0 0 0 22 12z"/></svg>,
    twitter:   <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" style={sz}><path d="M18.244 2H21l-6.522 7.451L22.5 22h-6.02l-4.71-6.163L6.5 22H3.744l6.98-7.978L1.5 2h6.166l4.256 5.626L18.244 2Zm-1.06 18.373h1.663L7.36 3.503H5.6L17.184 20.373Z"/></svg>,
    youtube:   <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" style={sz}><path d="M23 12s0-3.7-.5-5.4a2.8 2.8 0 0 0-2-2C18.7 4 12 4 12 4s-6.7 0-8.5.6a2.8 2.8 0 0 0-2 2C1 8.3 1 12 1 12s0 3.7.5 5.4a2.8 2.8 0 0 0 2 2c1.8.6 8.5.6 8.5.6s6.7 0 8.5-.6a2.8 2.8 0 0 0 2-2C23 15.7 23 12 23 12ZM10 15.5v-7l6 3.5-6 3.5Z"/></svg>,
    tiktok:    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" style={sz}><path d="M19.6 6.5a5 5 0 0 1-3-4.5H13v13.4a3 3 0 1 1-2-2.8V9a6 6 0 1 0 5 5.9V9.4a8 8 0 0 0 3.6.9V6.7c-.1 0-.1 0 0-.2Z"/></svg>,
    linkedin:  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" style={sz}><path d="M4 4a2 2 0 1 1 4 0 2 2 0 0 1-4 0Zm0 4h4v12H4V8Zm7 0h4v2c.6-1 2-2 4-2 3 0 4 2 4 5v7h-4v-6c0-1.5-.6-2.5-2-2.5s-2 1-2 2.5V20h-4V8Z"/></svg>,
    etsy:      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" style={sz}><path d="M9 3h11v3h-2c0-1-.5-1-1-1h-4v6h3c1 0 1-.5 1-1v-1h2v6h-2v-1c0-.5 0-1-1-1h-3v5c0 1 .5 1 1 1h4c1 0 1-.5 1-1V17h2v4H9v-2c1 0 1-.4 1-1V6c0-.6 0-1-1-1V3Z"/></svg>,
    pinterest: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" style={sz}><path d="M12 2a10 10 0 0 0-3.6 19.3c-.1-.8-.2-2 0-2.9l1-4.4s-.3-.5-.3-1.3c0-1.3.7-2.2 1.6-2.2.8 0 1.2.6 1.2 1.3 0 .8-.5 2-.8 3.1-.2.9.5 1.7 1.4 1.7 1.7 0 3-1.8 3-4.3 0-2.2-1.6-3.8-4-3.8-2.7 0-4.4 2-4.4 4.2 0 .8.3 1.7.7 2.2l.2.5-.4 1.4c-.1.2-.2.3-.4.2-1.5-.7-2.4-2.9-2.4-4.6 0-3.8 2.7-7.2 7.9-7.2 4.1 0 7.3 3 7.3 6.9 0 4.1-2.6 7.4-6.2 7.4a3.3 3.3 0 0 1-2.8-1.4l-.8 2.9c-.3 1-1 2.4-1.5 3.2A10 10 0 1 0 12 2Z"/></svg>,
  }
  return (
    <div style={wrap}>
      {(props.items || []).map((it, i) => (
        <a key={i} href={it.href} target="_blank" rel="noopener noreferrer" aria-label={it.platform} style={{ display:'inline-flex', color:'inherit', textDecoration:'none' }}>
          {PATH[it.platform] || PATH.instagram}
        </a>
      ))}
    </div>
  )
}

function LegacySlotBlock({ props }) {
  // Server component wrapper — the actual legacy component is a Client
  // Component loaded via next/dynamic, so this stays isomorphic.
  return <LegacySlot name={props.name}/>
}

// ─── Phase 9 · Global (reusable) Section block ───────────────────────────
// Renders the section referenced by `props.sectionId` by looking it up in
// the pre-fetched `sectionData.sections` map generated by
// /app/lib/site-builder/section-data.js#prefetchSectionData().  If the
// section is missing (deleted, unpublished, or not yet fetched) we render
// a small placeholder (only visible in editable mode) so the page never
// silently loses content in production.
function GlobalSectionBlock({ props, sectionData, editable, shopData }) {
  const rec = sectionData?.sections?.[props.sectionId]
  if (!rec || !rec.tree) {
    if (!editable) return null
    return (
      <div style={{ padding: '18px', border: '1px dashed var(--nz-color-border, rgba(0,0,0,0.15))', borderRadius: 'var(--nz-radius-md, 8px)', background: 'rgba(122,16,40,0.05)', color: 'var(--nz-color-muted-foreground, #666)', fontSize: '12px', textAlign: 'center' }}>
        <div style={{ fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--nz-color-secondary, #A52443)', fontSize: '10px' }}>Global Section · unresolved</div>
        <div style={{ marginTop: '4px', fontFamily: 'monospace' }}>sectionId: {props.sectionId || '<none>'}</div>
      </div>
    )
  }
  // Render nested tree, still passing shopData + sectionData so nested
  // shop blocks and nested global sections keep working.  We DO NOT
  // recurse global sections indefinitely — a top-level guard prevents
  // circular references (see RenderBlock below).
  return <RenderBlock node={rec.tree} editable={false} shopData={shopData} sectionData={sectionData} isNestedGlobal={true}/>
}

// ─── Phase 8 · Shop blocks (SSR, pre-fetched data) ────────────────────────
// The `shopData` prop is a `{ products, categories }` map generated at page
// level by /app/lib/site-builder/shop-data.js#prefetchShopData().  If it's
// missing, the block gracefully renders an empty state rather than crashing.

function ProductCard({ p, opts }) {
  const priceStr = typeof p.basePrice === 'number' ? `$${p.basePrice.toFixed(2)}` : ''
  const salePriceStr = (typeof p.salePrice === 'number' && p.salePrice > 0 && p.salePrice < p.basePrice) ? `$${p.salePrice.toFixed(2)}` : ''
  const soldOut = p.status === 'sold_out'
  const cardBg = opts.cardStyle === 'card' ? 'var(--nz-color-card-bg, #0D0D0D)' : 'transparent'
  const border = opts.cardStyle === 'card' ? '1px solid var(--nz-color-border, rgba(255,255,255,0.1))' : 'none'
  const badges = []
  if (opts.showBadge) {
    if (p.newArrival) badges.push({ label: 'NEW',        bg: 'var(--nz-color-success, #10b981)' })
    if (p.bestSeller) badges.push({ label: 'BEST SELLER',bg: 'var(--nz-color-secondary, #A52443)' })
    if (soldOut)      badges.push({ label: 'SOLD OUT',   bg: 'var(--nz-color-danger, #ef4444)' })
    if (salePriceStr) badges.push({ label: 'SALE',       bg: 'var(--nz-color-warning, #f59e0b)' })
  }
  const img = (Array.isArray(p.images) && p.images[0]) || p.image || '/products/real/tshirt_maroon_front.png'
  const href = `/shop/products/${p.slug || p.id}`
  return (
    <a href={href} style={{ textDecoration: 'none', color: 'inherit', display: 'flex', flexDirection: 'column', gap: 'var(--nz-space-sm)', background: cardBg, border, borderRadius: 'var(--nz-radius-lg, 16px)', overflow: 'hidden', boxShadow: opts.cardStyle === 'card' ? 'var(--nz-shadow-sm)' : 'none' }}>
      <div style={{ position: 'relative', width: '100%', aspectRatio: '1/1', background: 'var(--nz-color-muted, #f5f5f5)', overflow: 'hidden' }}>
        <img src={img} alt={p.title || 'Product'} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}/>
        {badges.length > 0 && (
          <div style={{ position: 'absolute', top: '8px', left: '8px', display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
            {badges.map((b, i) => (
              <span key={i} style={{ background: b.bg, color: '#fff', fontSize: '10px', letterSpacing: '0.14em', fontWeight: 700, padding: '3px 8px', borderRadius: 'var(--nz-radius-sm, 4px)' }}>{b.label}</span>
            ))}
          </div>
        )}
      </div>
      <div style={{ padding: opts.cardStyle === 'card' ? 'var(--nz-space-md, 16px)' : '8px 0', display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {opts.showTitle && <div style={{ fontWeight: 600, fontSize: '15px', lineHeight: 1.3 }}>{p.title || p.name || 'Untitled'}</div>}
        {opts.showPrice && priceStr && (
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
            {salePriceStr ? (
              <>
                <span style={{ color: 'var(--nz-color-secondary, #A52443)', fontWeight: 700 }}>{salePriceStr}</span>
                <span style={{ color: 'var(--nz-color-muted-foreground, #666)', textDecoration: 'line-through', fontSize: '13px' }}>{priceStr}</span>
              </>
            ) : (
              <span style={{ color: 'var(--nz-color-secondary, #A52443)', fontWeight: 700 }}>{priceStr}</span>
            )}
          </div>
        )}
        {opts.showAddToCart && !soldOut && (
          <span className="nz-btn nz-btn-primary" style={{ fontSize: '12px', textAlign: 'center', marginTop: '4px', padding: '10px 16px' }}>Add to Cart</span>
        )}
        {opts.showAddToCart && soldOut && (
          <span className="nz-btn nz-btn-outline" style={{ fontSize: '12px', textAlign: 'center', marginTop: '4px', padding: '10px 16px', opacity: 0.6 }}>Sold Out</span>
        )}
      </div>
    </a>
  )
}

function SectionHeader({ title, subtitle, viewAllHref, viewAllLabel }) {
  if (!title && !subtitle && !viewAllHref) return null
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 'var(--nz-space-md, 16px)', marginBottom: 'var(--nz-space-lg, 24px)', flexWrap: 'wrap' }}>
      <div>
        {title    && <h2 style={{ margin: 0 }}>{title}</h2>}
        {subtitle && <p style={{ margin: '6px 0 0 0', color: 'var(--nz-color-muted-foreground)' }}>{subtitle}</p>}
      </div>
      {viewAllHref && <a href={viewAllHref} className="nz-btn nz-btn-outline" style={{ fontSize: '12px' }}>{viewAllLabel || 'View all'} →</a>}
    </div>
  )
}

function ProductGridBlock({ props, shopData }) {
  const key = _shopKey(props.source, props.categorySlug, props.manualIds, props.limit)
  const items = (shopData?.products?.[key]) || []
  const cols = Math.max(1, Math.min(6, props.columns))
  return (
    <section style={{ padding: 'var(--nz-space-lg) var(--nz-space-md)', maxWidth: 'var(--nz-container)', margin: '0 auto', width: '100%' }}>
      <SectionHeader title={props.title} subtitle={props.subtitle} viewAllHref={props.viewAllHref} viewAllLabel={props.viewAllLabel}/>
      {items.length === 0 ? (
        <div style={{ padding: 'var(--nz-space-xl)', textAlign: 'center', color: 'var(--nz-color-muted-foreground)', border: '1px dashed var(--nz-color-border)', borderRadius: 'var(--nz-radius-lg)' }}>
          No matching products in the Shop right now.
        </div>
      ) : (
        <div className={`nz-shop-grid nz-shop-grid-${cols}`} style={{ display: 'grid', gap: 'var(--nz-space-md)', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {items.map(p => <ProductCard key={p.id || p.slug} p={p} opts={props}/>)}
        </div>
      )}
    </section>
  )
}

function FeaturedProductsBlock({ props, shopData }) {
  const key = _shopKey('featured', '', [], props.limit)
  const items = (shopData?.products?.[key]) || []
  const cols = Math.max(1, Math.min(6, props.columns))
  return (
    <section style={{ padding: 'var(--nz-space-lg) var(--nz-space-md)', maxWidth: 'var(--nz-container)', margin: '0 auto', width: '100%' }}>
      <SectionHeader title={props.title} subtitle={props.subtitle} viewAllHref={props.viewAllHref} viewAllLabel={props.viewAllLabel}/>
      {items.length === 0 ? (
        <div style={{ padding: 'var(--nz-space-xl)', textAlign: 'center', color: 'var(--nz-color-muted-foreground)', border: '1px dashed var(--nz-color-border)', borderRadius: 'var(--nz-radius-lg)' }}>
          Mark products as “Featured” in <a href="/admin/shop" style={{color:'var(--nz-color-secondary)'}}>Admin → Shop</a> to see them here.
        </div>
      ) : (
        <div className={`nz-shop-grid nz-shop-grid-${cols}`} style={{ display: 'grid', gap: 'var(--nz-space-md)', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {items.map(p => <ProductCard key={p.id || p.slug} p={p} opts={props}/>)}
        </div>
      )}
    </section>
  )
}

function CollectionGridBlock({ props, shopData }) {
  const key = _catKey(props.manualIds, props.limit)
  const items = (shopData?.categories?.[key]) || []
  const cols = Math.max(1, Math.min(6, props.columns))
  return (
    <section style={{ padding: 'var(--nz-space-lg) var(--nz-space-md)', maxWidth: 'var(--nz-container)', margin: '0 auto', width: '100%' }}>
      <SectionHeader title={props.title} subtitle={props.subtitle}/>
      {items.length === 0 ? (
        <div style={{ padding: 'var(--nz-space-xl)', textAlign: 'center', color: 'var(--nz-color-muted-foreground)', border: '1px dashed var(--nz-color-border)', borderRadius: 'var(--nz-radius-lg)' }}>
          No active categories in the Shop.  Create some in <a href="/admin/shop/categories" style={{color:'var(--nz-color-secondary)'}}>Admin → Shop → Categories</a>.
        </div>
      ) : (
        <div className={`nz-collection-grid nz-collection-grid-${cols}`} style={{ display: 'grid', gap: 'var(--nz-space-md)', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {items.map(c => {
            const href = `/shop?category=${encodeURIComponent(c.slug || '')}`
            const image = c.image || c.heroImage || ''
            return (
              <a key={c.id} href={href} style={{ textDecoration: 'none', color: 'inherit', display: 'flex', flexDirection: 'column', gap: '8px', background: 'var(--nz-color-card-bg, #0D0D0D)', border: '1px solid var(--nz-color-border)', borderRadius: 'var(--nz-radius-lg)', overflow: 'hidden', boxShadow: 'var(--nz-shadow-sm)' }}>
                {props.showImage && (
                  <div style={{ position:'relative', width:'100%', aspectRatio:'4/3', background:'var(--nz-color-muted, #222)', overflow:'hidden' }}>
                    {image ? <img src={image} alt={c.name || ''} style={{ width:'100%', height:'100%', objectFit:'cover', display:'block' }}/> : null}
                  </div>
                )}
                <div style={{ padding: 'var(--nz-space-md)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {props.showTitle       && <div style={{ fontWeight: 600, fontSize: '17px' }}>{c.name}</div>}
                  {props.showDescription && c.description && <div style={{ color: 'var(--nz-color-muted-foreground)', fontSize: '13px', lineHeight: 1.5 }}>{c.description}</div>}
                  {props.showButton      && <span className="nz-btn nz-btn-primary" style={{ fontSize: '12px', marginTop: '4px', alignSelf: 'flex-start', padding: '8px 14px' }}>{props.buttonText || 'Shop now'}</span>}
                </div>
              </a>
            )
          })}
        </div>
      )}
    </section>
  )
}

const RENDERERS = {
  section: Section, container: Container, heading: Heading, text: Text, button: Button, image: ImageBlock, spacer: Spacer, divider: Divider,
  logo: LogoBlock, 'nav-menu': NavMenuBlock, 'icon-bar': IconBarBlock, 'social-icons': SocialIconsBlock, 'legacy-slot': LegacySlotBlock,
  'product-grid': ProductGridBlock, 'featured-products': FeaturedProductsBlock, 'collection-grid': CollectionGridBlock,
  'global-section': GlobalSectionBlock,
}

// Which block types need `shopData` threaded down at render time.
const SHOP_BLOCK_TYPES = new Set(['product-grid', 'featured-products', 'collection-grid'])
// Which block types need `sectionData` threaded down at render time.
const SECTION_BLOCK_TYPES = new Set(['global-section'])

export function RenderBlock({ node, breakpoint = 'desktop', editable = false, shopData = null, sectionData = null, isNestedGlobal = false }) {
  if (!node) return null
  const spec = BLOCKS[node.type]
  if (!spec) return null
  if (node.visibility && node.visibility[breakpoint] === false && !editable) return null
  const R = RENDERERS[node.type]
  if (!R) return null
  const kids = (node.children || []).map(c => <RenderBlock key={c.id} node={c} breakpoint={breakpoint} editable={editable} shopData={shopData} sectionData={sectionData} isNestedGlobal={isNestedGlobal}/>)
  const extra = {}
  if (SHOP_BLOCK_TYPES.has(node.type))    extra.shopData    = shopData
  if (SECTION_BLOCK_TYPES.has(node.type)) {
    // Belt-and-braces circular-reference guard: a global section referenced
    // from inside another global section would infinite-loop.  If we're
    // already inside a global-section render pass, refuse to recurse.
    if (isNestedGlobal) {
      return <div style={{ padding:'8px', border:'1px dashed #A52443', color:'#A52443', fontSize:'11px' }}>Nested global-section blocked</div>
    }
    extra.sectionData = sectionData
    extra.editable    = editable
    extra.shopData    = shopData
  }
  const rendered = <R props={node.props} {...extra}>{kids}</R>
  // Every block wrapper gets a unique `nzb-{id}` class so the responsive
  // stylesheet emitted at page level can target it via media queries.
  const wrapperClass = `nzb-${node.id}`
  if (!editable) {
    // Even in the public render we still wrap so the media queries apply.
    return <div className={wrapperClass}>{rendered}</div>
  }
  return (
    <div data-block-id={node.id} data-block-type={node.type} className={wrapperClass} style={{ position: 'relative', outline: '1px dashed transparent', outlineOffset: '-1px' }}>
      {rendered}
    </div>
  )
}

export function RenderTree({ tree, editable = false, shopData = null, sectionData = null }) {
  const clean = sanitizeTree(tree)
  if (!clean) return null
  return <RenderBlock node={clean} editable={editable} shopData={shopData} sectionData={sectionData}/>
}

// Utility for the theme CSS injector — Phase 6.
// Delegates to the token helper so a single source of truth governs which
// CSS variables get emitted.  Keeps the old export name so callers (page.js,
// editor iframe) don't need to change.
export function themeCssVars(theme) {
  return tokensToCssVars(theme?.tokens || {})
}

// Baseline stylesheet consumed by the /site/[slug] wrapper so H1..H6, P, and
// button variants pick up the theme automatically.
export function themeBaseline(theme) {
  return themeBaseStylesheet(theme?.tokens || {})
}
