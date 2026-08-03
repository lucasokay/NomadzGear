// Server-side renderer for a Builder block tree.  Runs inside an RSC.  Never
// includes client JS unless the block explicitly needs it — Phase 1 emits pure
// static HTML.
//
// The renderer is defensive:  it re-sanitizes the tree at render time even if
// the DB already contains sanitized data (belt-and-braces against corrupt docs).

import { BLOCKS, sanitizeTree } from './blocks'

function inlineStyle(obj) {
  const out = {}
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === '' || v == null) continue
    out[k] = v
  }
  return out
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
  if (node.visibility && node.visibility[breakpoint] === false) return null
  const R = RENDERERS[node.type]
  if (!R) return null
  const kids = (node.children || []).map(c => <RenderBlock key={c.id} node={c} breakpoint={breakpoint} editable={editable}/>)
  const rendered = <R props={node.props}>{kids}</R>
  if (!editable) return rendered
  // Edit mode: wrap so the editor script can hit-test clicks & show outlines.
  return (
    <div data-block-id={node.id} data-block-type={node.type} style={{ position: 'relative', outline: '1px dashed transparent', outlineOffset: '-1px' }}>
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
