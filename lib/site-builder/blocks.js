// Block registry — the single source of truth for what the Visual Builder
// understands.  Adding a new block ONLY requires appending an entry here plus
// a matching render function in ./renderer.jsx.
//
// Each block has:
//   type:        machine id (never rename — versioned via `schemaVersion`).
//   label:       human name shown in the Add-Element panel.
//   icon:        lucide-react icon name (string).
//   defaults:    initial props shape when the block is added to the tree.
//   allowedChildren: array of type ids allowed as .children — [] means leaf.
//   sanitize:    (props) => cleaned props.  Rejects invalid shapes, forbids
//                javascript: URIs, oversized strings, unknown fields.
//
// The renderer MUST use only the fields defined in `defaults`.  Anything else
// coming from the DB is ignored so a rogue revision cannot inject styles or
// scripts we didn't sign off on.

const MAX_TEXT = 20_000
const MAX_URL  = 2_000

function str(v, max = MAX_TEXT) {
  if (v == null) return ''
  const s = String(v)
  return s.length > max ? s.slice(0, max) : s
}
function safeUrl(v) {
  const s = str(v, MAX_URL).trim()
  if (!s) return ''
  // Only http(s), mailto, tel, and same-origin relative paths.
  if (/^(https?:|mailto:|tel:)/i.test(s)) return s
  if (s.startsWith('/') && !s.startsWith('//')) return s
  return ''
}
function color(v, fallback = '#0a0a0a') {
  const s = str(v, 24).trim()
  if (/^#[0-9a-f]{3,8}$/i.test(s)) return s
  if (/^rgba?\([\d.,\s%]+\)$/i.test(s)) return s
  if (/^hsla?\([\d.,\s%]+\)$/i.test(s)) return s
  return fallback
}
function cssLength(v, fallback = '') {
  const s = str(v, 16).trim()
  if (!s) return fallback
  if (/^-?\d+(\.\d+)?(px|rem|em|%|vh|vw|auto)$/i.test(s)) return s
  if (/^\d+(\.\d+)?$/.test(s)) return s + 'px'
  return fallback
}
function pickEnum(v, allowed, fallback) {
  const s = String(v || '').toLowerCase()
  return allowed.includes(s) ? s : fallback
}
function bool(v, fallback = false) {
  if (v === true || v === 'true' || v === 1 || v === '1') return true
  if (v === false || v === 'false' || v === 0 || v === '0') return false
  return fallback
}

export const BLOCKS = {
  section: {
    type: 'section', label: 'Section', icon: 'Rows', schemaVersion: 1,
    defaults: {
      paddingY: '80px', paddingX: '24px', maxWidth: '1200px',
      background: 'transparent', textAlign: 'left', minHeight: '',
    },
    allowedChildren: '*',
    sanitize(p = {}) {
      return {
        paddingY:  cssLength(p.paddingY, '80px'),
        paddingX:  cssLength(p.paddingX, '24px'),
        maxWidth:  cssLength(p.maxWidth, '1200px'),
        background: p.background === 'transparent' ? 'transparent' : color(p.background, 'transparent'),
        textAlign: pickEnum(p.textAlign, ['left','center','right'], 'left'),
        minHeight: cssLength(p.minHeight, ''),
      }
    },
  },
  container: {
    type: 'container', label: 'Container', icon: 'Box', schemaVersion: 1,
    defaults: { padding: '16px', gap: '16px', direction: 'column', align: 'stretch', background: 'transparent', radius: '0px' },
    allowedChildren: '*',
    sanitize(p = {}) {
      return {
        padding: cssLength(p.padding, '16px'),
        gap: cssLength(p.gap, '16px'),
        direction: pickEnum(p.direction, ['row','column'], 'column'),
        align:     pickEnum(p.align, ['start','center','end','stretch'], 'stretch'),
        background: p.background === 'transparent' ? 'transparent' : color(p.background, 'transparent'),
        radius: cssLength(p.radius, '0px'),
      }
    },
  },
  heading: {
    type: 'heading', label: 'Heading', icon: 'Heading', schemaVersion: 1,
    defaults: { text: 'Adventure Without Limits', level: 1, align: 'left', color: '', size: '' },
    allowedChildren: [],
    sanitize(p = {}) {
      return {
        text: str(p.text, 500),
        level: Math.min(6, Math.max(1, Number(p.level) || 1)),
        align: pickEnum(p.align, ['left','center','right'], 'left'),
        color: p.color ? color(p.color, '') : '',
        size: cssLength(p.size, ''),
      }
    },
  },
  text: {
    type: 'text', label: 'Paragraph', icon: 'Type', schemaVersion: 1,
    defaults: { text: 'Premium outdoor gear for your next adventure.', align: 'left', color: '', size: '' },
    allowedChildren: [],
    sanitize(p = {}) {
      return {
        text: str(p.text, 5000),
        align: pickEnum(p.align, ['left','center','right','justify'], 'left'),
        color: p.color ? color(p.color, '') : '',
        size: cssLength(p.size, ''),
      }
    },
  },
  button: {
    type: 'button', label: 'Button', icon: 'MousePointerClick', schemaVersion: 1,
    defaults: { text: 'Shop Now', href: '/shop', variant: 'primary', size: 'md', align: 'left', newTab: false },
    allowedChildren: [],
    sanitize(p = {}) {
      return {
        text: str(p.text, 200),
        href: safeUrl(p.href),
        variant: pickEnum(p.variant, ['primary','secondary','ghost','link'], 'primary'),
        size: pickEnum(p.size, ['sm','md','lg'], 'md'),
        align: pickEnum(p.align, ['left','center','right'], 'left'),
        newTab: bool(p.newTab, false),
      }
    },
  },
  image: {
    type: 'image', label: 'Image', icon: 'Image', schemaVersion: 1,
    defaults: { url: '', alt: '', width: '100%', height: 'auto', radius: '0px', align: 'center', href: '' },
    allowedChildren: [],
    sanitize(p = {}) {
      return {
        url: safeUrl(p.url),
        alt: str(p.alt, 500),
        width: cssLength(p.width, '100%'),
        height: cssLength(p.height, 'auto'),
        radius: cssLength(p.radius, '0px'),
        align: pickEnum(p.align, ['left','center','right'], 'center'),
        href: safeUrl(p.href),
      }
    },
  },
  spacer: {
    type: 'spacer', label: 'Spacer', icon: 'ArrowUpDown', schemaVersion: 1,
    defaults: { height: '32px' },
    allowedChildren: [],
    sanitize(p = {}) { return { height: cssLength(p.height, '32px') } },
  },
  divider: {
    type: 'divider', label: 'Divider', icon: 'Minus', schemaVersion: 1,
    defaults: { color: '#e5e5e5', thickness: '1px', marginY: '16px' },
    allowedChildren: [],
    sanitize(p = {}) {
      return {
        color: color(p.color, '#e5e5e5'),
        thickness: cssLength(p.thickness, '1px'),
        marginY: cssLength(p.marginY, '16px'),
      }
    },
  },
}

export function listBlockTypes() {
  return Object.values(BLOCKS).map(b => ({ type: b.type, label: b.label, icon: b.icon, allowedChildren: b.allowedChildren }))
}

// Can `childType` be placed inside `parentType`?  Used by the drag & drop
// validator to reject illegal drops without corrupting the tree.
export function canNest(parentType, childType) {
  const parent = BLOCKS[parentType]
  const child  = BLOCKS[childType]
  if (!parent || !child) return false
  const allowed = parent.allowedChildren
  if (allowed === '*') return true
  if (Array.isArray(allowed)) {
    if (allowed.length === 0) return false
    return allowed.includes(childType)
  }
  return false
}

// True if a block type can have children at all (rendered as a container).
export function isContainerType(type) {
  const spec = BLOCKS[type]
  if (!spec) return false
  return spec.allowedChildren === '*' || (Array.isArray(spec.allowedChildren) && spec.allowedChildren.length > 0)
}

// Deep-sanitize a block tree.  Filters out unknown types, forbidden props,
// javascript: URIs, oversized strings, and mismatched children.
export function sanitizeTree(node, depth = 0) {
  if (!node || typeof node !== 'object') return null
  if (depth > 20) return null // block absurd nesting
  const spec = BLOCKS[node.type]
  if (!spec) return null
  const cleanId = typeof node.id === 'string' && node.id.length < 100 ? node.id : cryptoRandom()
  const props = spec.sanitize({ ...(spec.defaults || {}), ...(node.props || {}) })
  const visibility = {
    desktop: bool(node.visibility?.desktop, true),
    tablet:  bool(node.visibility?.tablet, true),
    mobile:  bool(node.visibility?.mobile, true),
  }
  // Phase 5 · Responsive overrides.  Only stores the DIFFERENCE between the
  // desktop base props and the tablet / mobile view.  Sanitize each breakpoint
  // separately, and drop keys whose value already equals the base so the
  // storage doesn't drift.
  const responsive = {}
  const rIn = node.responsive || {}
  for (const bp of ['tablet', 'mobile']) {
    if (!rIn[bp] || typeof rIn[bp] !== 'object') continue
    // Merge base + override, then re-sanitize the whole thing through the block's
    // own validator so unknown keys / bad values are stripped.
    const merged = { ...(spec.defaults || {}), ...(node.props || {}), ...rIn[bp] }
    const cleanMerged = spec.sanitize(merged)
    const diff = {}
    for (const [k, v] of Object.entries(cleanMerged)) {
      if (rIn[bp][k] === undefined) continue        // key wasn't in override → skip
      if (JSON.stringify(v) === JSON.stringify(props[k])) continue // same as base → drop
      diff[k] = v
    }
    if (Object.keys(diff).length) responsive[bp] = diff
  }
  const children = Array.isArray(node.children)
    ? node.children.map(c => sanitizeTree(c, depth + 1)).filter(Boolean).slice(0, 500)
    : []
  if (spec.allowedChildren !== '*' && children.length && !Array.isArray(spec.allowedChildren)) {
    return { id: cleanId, type: spec.type, props, responsive, visibility, children: [] }
  }
  if (Array.isArray(spec.allowedChildren) && spec.allowedChildren.length === 0) {
    return { id: cleanId, type: spec.type, props, responsive, visibility, children: [] }
  }
  return { id: cleanId, type: spec.type, props, responsive, visibility, children }
}

// Resolve the effective props for a block at a given breakpoint.  Inheritance
// chain: mobile ⟵ tablet ⟵ desktop (base props).  Missing keys inherit from the
// wider breakpoint.  Pure function; safe to call in the renderer.
export function resolveEffectiveProps(node, breakpoint = 'desktop') {
  const base = node.props || {}
  if (breakpoint === 'desktop') return base
  const tablet = node.responsive?.tablet || {}
  if (breakpoint === 'tablet') return { ...base, ...tablet }
  // mobile: base ⟶ tablet ⟶ mobile
  const mobile = node.responsive?.mobile || {}
  return { ...base, ...tablet, ...mobile }
}

function cryptoRandom() {
  return 'blk_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

// Emit a starter tree for a new blank page.
export function starterTree() {
  return {
    id: cryptoRandom(),
    type: 'section',
    props: BLOCKS.section.sanitize({ paddingY: '96px', paddingX: '24px', maxWidth: '1200px', textAlign: 'center' }),
    visibility: { desktop: true, tablet: true, mobile: true },
    children: [
      { id: cryptoRandom(), type: 'heading', props: BLOCKS.heading.sanitize({ text: 'Your headline here', level: 1, align: 'center' }), visibility: { desktop: true, tablet: true, mobile: true }, children: [] },
      { id: cryptoRandom(), type: 'text',    props: BLOCKS.text.sanitize({ text: 'A short paragraph explaining what makes this page special.', align: 'center' }), visibility: { desktop: true, tablet: true, mobile: true }, children: [] },
      { id: cryptoRandom(), type: 'button',  props: BLOCKS.button.sanitize({ text: 'Shop Now', href: '/shop', variant: 'primary', size: 'lg', align: 'center' }), visibility: { desktop: true, tablet: true, mobile: true }, children: [] },
    ],
  }
}
