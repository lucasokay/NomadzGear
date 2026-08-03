// Phase 9 · Full Homepage Editability Audit
//
// Walks a Builder page tree and classifies each visible customer-facing
// element as:
//   - fully_editable       : first-class block (text, heading, button…) that
//                             the Inspector renders typed inputs for.
//   - partially_editable   : block whose STRUCTURE is editable (nesting,
//                             layout) but whose child content is dynamic
//                             (product-grid / featured-products /
//                             collection-grid / nav-menu / logo /
//                             icon-bar / social-icons).
//   - legacy_only          : rendered via a legacy-slot — the surrounding
//                             frame is editable (position, visibility,
//                             breakpoint hides) but the inner React
//                             component is currently un-editable.
//
// The report is used by the Editor UX to (1) show a "Legacy Component –
// limited editing" badge on the affected blocks and (2) power the
// "Editability Audit" panel.

const FULLY_EDITABLE = new Set([
  'section', 'container', 'heading', 'text', 'button', 'image', 'spacer', 'divider',
])

// These blocks are structurally editable — the admin can move, hide, and
// tweak options — but they render dynamic data or complex inputs so we
// still surface them as "partially editable" to the user.
const PARTIAL_EDITABLE = new Set([
  'logo', 'nav-menu', 'icon-bar', 'social-icons',
  'product-grid', 'featured-products', 'collection-grid',
  'global-section',
])

// Human-friendly labels for the LEGACY slot names.  Everything that isn't
// listed here still shows up in the audit, just with a titlecased name.
const LEGACY_LABELS = {
  'particle-haze':          'Hero visual · ParticleHaze background (animation)',
  'hero-tshirt':             'Hero visual · T-shirt mockup with parallax',
  'hero-copy':               'Hero section (legacy · headline, copy, buttons)',
  'feature-bar':             'Feature bar (premium quality · fast turnaround …)',
  'product-cards':           'Product category cards (T-shirt · Hoodie · Tote · Wallet)',
  'product-cards-detailed':  'Detailed products carousel',
  'how-it-works':            'How it works · 4-step guide',
  'bottom-feature-strip':    'Bottom feature strip',
  'process-section':         'Process section (interactive)',
  'cta-block':               'CTA · Design it now · Wear it this week',
  'faq-block':               'FAQ accordion',
  'recent-work':             'Recent work / instagram feed',
  'reviews-section':         'Reviews section (grid)',
  'reviews-carousel':        'Reviews carousel',
  'about-us':                'About us section',
  'hoodie-waitlist':         'Hoodie waitlist modal',
}

function friendlyLabel(node) {
  if (node.type === 'legacy-slot') return LEGACY_LABELS[node.props?.name] || `Legacy: ${node.props?.name || 'unknown'}`
  if (node.type === 'heading') return `Heading${node.props?.text ? `: "${String(node.props.text).slice(0, 40)}"` : ''}`
  if (node.type === 'text')    return `Text${node.props?.text ? `: "${String(node.props.text).slice(0, 40)}…"` : ''}`
  if (node.type === 'button')  return `Button${node.props?.text ? `: "${String(node.props.text).slice(0, 40)}"` : ''}`
  if (node.type === 'image')   return `Image${node.props?.alt ? `: ${String(node.props.alt).slice(0, 40)}` : ''}`
  if (node.type === 'logo')    return `Logo${node.props?.text ? `: ${node.props.text}` : ''}`
  if (node.type === 'nav-menu') return `Navigation menu (${(node.props?.items || []).length} items)`
  if (node.type === 'icon-bar') return `Icon bar (search / account / cart)`
  if (node.type === 'social-icons') return `Social icons (${(node.props?.items || []).length})`
  if (node.type === 'product-grid') return `Product grid (${node.props?.source || 'newest'})`
  if (node.type === 'featured-products') return `Featured products`
  if (node.type === 'collection-grid') return `Category grid`
  if (node.type === 'global-section') return `Global section reference (${node.props?.sectionId?.slice(0, 8) || 'unset'})`
  return node.type
}

function classify(type) {
  if (type === 'legacy-slot')          return 'legacy_only'
  if (PARTIAL_EDITABLE.has(type))      return 'partially_editable'
  if (FULLY_EDITABLE.has(type))        return 'fully_editable'
  // Unknown block — surface it so admins know it's a gap.
  return 'partially_editable'
}

export function auditPageTree(tree) {
  const fully = [], partial = [], legacy = []
  const walk = (node, path = []) => {
    if (!node || typeof node !== 'object') return
    const p = [...path, node.type]
    const bucket = classify(node.type)
    const entry = { id: node.id, type: node.type, label: friendlyLabel(node), path: p.join(' > '), category: bucket, legacyName: node.type === 'legacy-slot' ? (node.props?.name || null) : null }
    if (bucket === 'fully_editable')    fully.push(entry)
    else if (bucket === 'legacy_only')  legacy.push(entry)
    else                                 partial.push(entry)
    for (const c of (node.children || [])) walk(c, p)
  }
  walk(tree)
  return {
    counts: { fully: fully.length, partial: partial.length, legacy: legacy.length, total: fully.length + partial.length + legacy.length },
    fully_editable: fully,
    partially_editable: partial,
    legacy_only: legacy,
  }
}
