// Server-side renderer for a Builder block tree.  Runs inside an RSC.  Never
// includes client JS unless the block explicitly needs it — Phase 1 emits pure
// static HTML.
//
// The renderer is defensive:  it re-sanitizes the tree at render time even if
// the DB already contains sanitized data (belt-and-braces against corrupt docs).

import { BLOCKS, sanitizeTree } from './blocks'

// Phase 5 · Responsive CSS emitter.
// Walk the tree and generate a scoped stylesheet with @media queries for every
// block that has responsive overrides.  Each block wrapper gets a unique class
// `nzb-{id}`.  Base styles are inlined for compatibility; responsive overrides
// are emitted as media rules keyed on the iframe's own viewport width — which
// is exactly what the editor's device toolbar simulates.
// Breakpoints match /lib/site-builder/blocks.js defaults:
//   mobile ≤ 767px  ·  tablet 768–1023px  ·  desktop ≥ 1024px
const MEDIA = {
  tablet: '(max-width: 1023px)',
  mobile: '(max-width: 767px)',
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
// Uses the same rules as the inline renderer for each block type.
function propsToCss(type, p) {
  const style = {}
  if (type === 'section') {
    if (p.background)  style['background'] = p.background
    if (p.paddingY || p.paddingX) style['padding'] = `${p.paddingY || '0'} ${p.paddingX || '0'}`
    if (p.textAlign)   style['text-align'] = p.textAlign
    if (p.minHeight)   style['min-height'] = p.minHeight
  } else if (type === 'container') {
    style['display'] = 'flex'
    if (p.direction)   style['flex-direction'] = p.direction
    if (p.align)       style['align-items'] = p.align === 'stretch' ? 'stretch' : p.align
    if (p.gap)         style['gap'] = p.gap
    if (p.padding)     style['padding'] = p.padding
    if (p.background)  style['background'] = p.background
    if (p.radius)      style['border-radius'] = p.radius
  } else if (type === 'heading' || type === 'text') {
    if (p.align)  style['text-align'] = p.align
    if (p.color)  style['color'] = p.color
    if (p.size)   style['font-size'] = p.size
  } else if (type === 'image') {
    if (p.width)  style['width'] = p.width
    if (p.height) style['height'] = p.height
    if (p.radius) style['border-radius'] = p.radius
  } else if (type === 'spacer') {
    if (p.height) style['height'] = p.height
  } else if (type === 'divider') {
    if (p.color && p.thickness) style['border-top'] = `${p.thickness} solid ${p.color}`
    if (p.marginY) style['margin'] = `${p.marginY} 0`
  }
  return style
}
function styleToText(obj) {
  return Object.entries(obj).map(([k,v]) => `${k}:${v}`).join(';')
}

function collectResponsiveCss(node, out) {
  if (!node) return
  const cls = `nzb-${node.id}`
  const baseProps = node.props || {}
  const rules = { desktop: propsToCss(node.type, baseProps), tablet: {}, mobile: {} }
  for (const bp of ['tablet', 'mobile']) {
    const over = node.responsive?.[bp]
    if (!over || !Object.keys(over).length) continue
    const merged = { ...baseProps, ...over }
    const full = propsToCss(node.type, merged)
    // Emit only the keys that differ from the wider breakpoint (mobile inherits
    // from tablet if that has already overridden them).
    const previous = bp === 'mobile'
      ? { ...propsToCss(node.type, baseProps), ...propsToCss(node.type, { ...baseProps, ...(node.responsive?.tablet || {}) }) }
      : propsToCss(node.type, baseProps)
    for (const [k, v] of Object.entries(full)) {
      if (previous[k] !== v) rules[bp][k] = v
    }
  }
  // Visibility rules
  const vis = node.visibility || {}
  for (const bp of ['desktop','tablet','mobile']) {
    if (vis[bp] === false) rules[bp]['display'] = 'none'
  }
  // Emit
  if (Object.keys(rules.tablet).length) out.push(`@media ${MEDIA.tablet}{.${cls}{${styleToText(rules.tablet)}}}`)
  if (Object.keys(rules.mobile).length) out.push(`@media ${MEDIA.mobile}{.${cls}{${styleToText(rules.mobile)}}}`)
  for (const c of (node.children || [])) collectResponsiveCss(c, out)
}

export function generateResponsiveStylesheet(tree) {
  const out = []
  collectResponsiveCss(tree, out)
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
  const style = inlineStyle({ textAlign: props.align, color: props.color, fontSize: props.size, margin: 0, lineHeight: 1.15 })
  return <Tag style={style}>{props.text}</Tag>
}

function Text({ props }) {
  const style = inlineStyle({ textAlign: props.align, color: props.color, fontSize: props.size, margin: 0, lineHeight: 1.6 })
  return <p style={style}>{props.text}</p>
}

function Button({ props }) {
  const align = props.align
  const btnStyle = inlineStyle({
    display: 'inline-block',
    padding: props.size === 'sm' ? '8px 16px' : props.size === 'lg' ? '16px 32px' : '12px 24px',
    fontSize: props.size === 'sm' ? '13px' : props.size === 'lg' ? '17px' : '15px',
    fontWeight: 600,
    textDecoration: 'none',
    borderRadius: '999px',
    background: props.variant === 'primary' ? '#0a0a0a' : props.variant === 'secondary' ? '#A52443' : props.variant === 'ghost' ? 'transparent' : 'transparent',
    color: props.variant === 'ghost' ? '#0a0a0a' : props.variant === 'link' ? '#7A1028' : '#ffffff',
    border: props.variant === 'ghost' ? '1.5px solid #0a0a0a' : 'none',
    cursor: 'pointer',
  })
  const wrapStyle = inlineStyle({ textAlign: align })
  if (!props.href) return <div style={wrapStyle}><span style={btnStyle}>{props.text}</span></div>
  return (
    <div style={wrapStyle}>
      <a href={props.href} target={props.newTab ? '_blank' : undefined} rel={props.newTab ? 'noopener noreferrer' : undefined} style={btnStyle}>{props.text}</a>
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

const RENDERERS = { section: Section, container: Container, heading: Heading, text: Text, button: Button, image: ImageBlock, spacer: Spacer, divider: Divider }

export function RenderBlock({ node, breakpoint = 'desktop', editable = false }) {
  if (!node) return null
  const spec = BLOCKS[node.type]
  if (!spec) return null
  if (node.visibility && node.visibility[breakpoint] === false && !editable) return null
  const R = RENDERERS[node.type]
  if (!R) return null
  const kids = (node.children || []).map(c => <RenderBlock key={c.id} node={c} breakpoint={breakpoint} editable={editable}/>)
  const rendered = <R props={node.props}>{kids}</R>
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

export function RenderTree({ tree, editable = false }) {
  const clean = sanitizeTree(tree)
  if (!clean) return null
  return <RenderBlock node={clean} editable={editable}/>
}

// Utility for the theme CSS injector — Phase 6 will flesh this out.
export function themeCssVars(theme) {
  if (!theme?.tokens) return ''
  const t = theme.tokens
  const flat = {
    '--nzb-color-primary':     t.colors?.primary || '#0a0a0a',
    '--nzb-color-secondary':   t.colors?.secondary || '#A52443',
    '--nzb-color-accent':      t.colors?.accent || '#7A1028',
    '--nzb-color-background':  t.colors?.background || '#ffffff',
    '--nzb-color-text':        t.colors?.text || '#0a0a0a',
    '--nzb-font-heading':      t.typography?.headingFont || 'Inter, sans-serif',
    '--nzb-font-body':         t.typography?.bodyFont || 'Inter, sans-serif',
    '--nzb-radius-md':         t.radius?.md || '8px',
    '--nzb-container':         t.containerMaxWidth ? `${t.containerMaxWidth}px` : '1200px',
  }
  return Object.entries(flat).map(([k,v]) => `${k}:${v}`).join(';')
}
