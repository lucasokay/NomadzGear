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
// Phase 5-patch · sanitizers for the extra responsive props
function sanitizeOpacity(v) {
  if (v === '' || v == null) return ''
  const n = Number(v)
  if (!isFinite(n)) return ''
  return Math.max(0, Math.min(1, n)).toString()
}
// A permissive but safe sanitizer for grid template values ("1fr 1fr", "repeat(3,1fr)", "200px auto").
// Only allows letters, digits, spaces, commas, parens, ., %, - and unit tokens.
function cssGrid(v, fallback = '') {
  const s = String(v || '').trim()
  if (!s) return fallback
  if (s.length > 200) return fallback
  if (/;|<|>|url\s*\(|expression|javascript:/i.test(s)) return fallback
  if (!/^[a-z0-9\s,.\-%()]+fr$|^[a-z0-9\s,.\-%()fr\/]+$/i.test(s)) return fallback
  return s
}
function sanitizeInt(v, fallback) {
  if (v === '' || v == null) return fallback
  const n = parseInt(v, 10)
  if (!isFinite(n)) return fallback
  // Cap to a sensible range so stored values can't be `Number.MAX_VALUE`.
  return Math.max(-9999, Math.min(9999, n)).toString()
}
// Very small allow-list for box-shadow so an attacker cannot inject `url()`
// or CSS functions.  Accepts patterns like  `0 4px 12px rgba(0,0,0,0.15)`  or
// `0 4px 12px #00000030`.  Rejects anything with a paren-fn that isn't rgb/rgba/hsl/hsla.
function sanitizeShadow(v) {
  const s = String(v || '').trim()
  if (!s) return ''
  if (s.length > 200) return ''
  // Disallow url(), attr(), var(), expression(), any script/entity
  if (/url\s*\(|attr\s*\(|expression|<|>|;|javascript:/i.test(s)) return ''
  // Only allow digits, letters, spaces, commas, dots, hyphens, %, #, and rgb/rgba/hsl/hsla parens.
  const paren = s.match(/([a-z]+)\s*\(/gi) || []
  for (const fn of paren) {
    const name = fn.replace(/\s*\($/, '').toLowerCase()
    if (!['rgb', 'rgba', 'hsl', 'hsla'].includes(name)) return ''
  }
  if (!/^[a-z0-9\s,.\-%#()]+$/i.test(s)) return ''
  return s
}
// Sanitize breakpoint-specific childOrder array — list of stable child IDs.
function sanitizeChildIdOrder(v, childIds) {
  if (!Array.isArray(v)) return null
  const seen = new Set()
  const out = []
  for (const raw of v) {
    const id = typeof raw === 'string' ? raw : null
    if (!id || !childIds.has(id) || seen.has(id)) continue
    seen.add(id); out.push(id)
    if (out.length >= 500) break
  }
  return out.length ? out : null
}

export const BLOCKS = {
  section: {
    type: 'section', label: 'Section', icon: 'Rows', schemaVersion: 1,
    defaults: {
      paddingY: '80px', paddingX: '24px', maxWidth: '1200px',
      background: 'transparent', textAlign: 'left', minHeight: '',
      minWidth: '', maxHeight: '', opacity: '', position: '', top: '', right: '', bottom: '', left: '', zIndex: '',
      borderWidth: '', borderStyle: '', borderColor: '', borderRadius: '', boxShadow: '',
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
        minWidth:  cssLength(p.minWidth, ''),
        maxHeight: cssLength(p.maxHeight, ''),
        opacity:   sanitizeOpacity(p.opacity),
        position:  pickEnum(p.position, ['','static','relative','absolute','fixed','sticky'], ''),
        top: cssLength(p.top, ''), right: cssLength(p.right, ''),
        bottom: cssLength(p.bottom, ''), left: cssLength(p.left, ''),
        zIndex: sanitizeInt(p.zIndex, ''),
        borderWidth: cssLength(p.borderWidth, ''),
        borderStyle: pickEnum(p.borderStyle, ['','solid','dashed','dotted','double','none'], ''),
        borderColor: p.borderColor ? color(p.borderColor, '') : '',
        borderRadius: cssLength(p.borderRadius, ''),
        boxShadow: sanitizeShadow(p.boxShadow),
      }
    },
  },
  container: {
    type: 'container', label: 'Container', icon: 'Box', schemaVersion: 1,
    defaults: {
      padding: '16px', gap: '16px', direction: 'column', align: 'stretch',
      background: 'transparent', radius: '0px',
      flexWrap: '', justify: '',
      gridColumns: '', gridRows: '', gridGap: '',
      minWidth: '', maxWidth: '', minHeight: '', maxHeight: '',
      opacity: '', position: '', top: '', right: '', bottom: '', left: '', zIndex: '',
      order: '',
      borderWidth: '', borderStyle: '', borderColor: '', boxShadow: '',
    },
    allowedChildren: '*',
    sanitize(p = {}) {
      return {
        padding: cssLength(p.padding, '16px'),
        gap: cssLength(p.gap, '16px'),
        direction: pickEnum(p.direction, ['row','column'], 'column'),
        align:     pickEnum(p.align, ['start','center','end','stretch'], 'stretch'),
        background: p.background === 'transparent' ? 'transparent' : color(p.background, 'transparent'),
        radius: cssLength(p.radius, '0px'),
        flexWrap: pickEnum(p.flexWrap, ['','nowrap','wrap','wrap-reverse'], ''),
        justify:  pickEnum(p.justify, ['','start','center','end','space-between','space-around','space-evenly'], ''),
        gridColumns: cssGrid(p.gridColumns, ''),
        gridRows: cssGrid(p.gridRows, ''),
        gridGap: cssLength(p.gridGap, ''),
        minWidth: cssLength(p.minWidth, ''), maxWidth: cssLength(p.maxWidth, ''),
        minHeight: cssLength(p.minHeight, ''), maxHeight: cssLength(p.maxHeight, ''),
        opacity: sanitizeOpacity(p.opacity),
        position: pickEnum(p.position, ['','static','relative','absolute','fixed','sticky'], ''),
        top: cssLength(p.top, ''), right: cssLength(p.right, ''),
        bottom: cssLength(p.bottom, ''), left: cssLength(p.left, ''),
        zIndex: sanitizeInt(p.zIndex, ''),
        order: sanitizeInt(p.order, ''),
        borderWidth: cssLength(p.borderWidth, ''),
        borderStyle: pickEnum(p.borderStyle, ['','solid','dashed','dotted','double','none'], ''),
        borderColor: p.borderColor ? color(p.borderColor, '') : '',
        boxShadow: sanitizeShadow(p.boxShadow),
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
  // ═════════════════════════════════════════════════════════════════════════
  // Phase 7 · Header/Footer/Homepage blocks
  // ═════════════════════════════════════════════════════════════════════════
  logo: {
    type: 'logo', label: 'Logo', icon: 'Image', schemaVersion: 1,
    defaults: { url: '/brand/nomadz-logo.png', alt: 'Nomadz Gear', width: '40px', height: '40px', href: '/', align: 'left', showText: true, text: 'Nomadz Gear' },
    allowedChildren: [],
    sanitize(p = {}) {
      return {
        url: safeUrl(p.url) || '/brand/nomadz-logo.png',
        alt: str(p.alt, 200),
        width:  cssLength(p.width, '40px'),
        height: cssLength(p.height, '40px'),
        href:   safeUrl(p.href) || '/',
        align:  pickEnum(p.align, ['left','center','right'], 'left'),
        showText: bool(p.showText, true),
        text: str(p.text, 100),
      }
    },
  },
  'nav-menu': {
    type: 'nav-menu', label: 'Nav Menu', icon: 'Menu', schemaVersion: 1,
    defaults: {
      items: [
        { label: 'HOME', href: '/', children: [] },
        { label: 'SHOP', href: '/shop', children: [] },
        { label: 'STUDIO', href: '/studio', children: [] },
      ],
      orientation: 'horizontal',
      gap: '20px',
      color: '',
      hoverColor: '',
      align: 'left',
      fontSize: '',
      letterSpacing: '',
      weight: '500',
    },
    allowedChildren: [],
    sanitize(p = {}) {
      // Item structure: { label, href, children: [ { label, href } ] } — one level deep.
      const rawItems = Array.isArray(p.items) ? p.items.slice(0, 24) : []
      const items = rawItems.map(it => ({
        label: str(it?.label, 100),
        href:  safeUrl(it?.href),
        children: Array.isArray(it?.children) ? it.children.slice(0, 24).map(ch => ({
          label: str(ch?.label, 100),
          href:  safeUrl(ch?.href),
        })).filter(ch => ch.label) : [],
      })).filter(it => it.label)
      return {
        items,
        orientation: pickEnum(p.orientation, ['horizontal','vertical'], 'horizontal'),
        gap:  cssLength(p.gap, '20px'),
        color: p.color ? color(p.color, '') : '',
        hoverColor: p.hoverColor ? color(p.hoverColor, '') : '',
        align: pickEnum(p.align, ['left','center','right'], 'left'),
        fontSize: cssLength(p.fontSize, ''),
        letterSpacing: /^[-\d.]+(px|em|rem)$/.test(String(p.letterSpacing||'')) ? p.letterSpacing : '',
        weight: /^(100|200|300|400|500|600|700|800|900|normal|bold)$/.test(String(p.weight||'')) ? String(p.weight) : '500',
      }
    },
  },
  'icon-bar': {
    type: 'icon-bar', label: 'Icon Bar', icon: 'ShoppingCart', schemaVersion: 1,
    defaults: {
      showSearch: false, searchHref: '/shop',
      showAccount: true, accountHref: '/account',
      showCart:    true, cartHref:    '/checkout',
      color: '', hoverColor: '',
      size: '20px', gap: '12px', align: 'right',
    },
    allowedChildren: [],
    sanitize(p = {}) {
      return {
        showSearch:  bool(p.showSearch, false),
        searchHref:  safeUrl(p.searchHref) || '/shop',
        showAccount: bool(p.showAccount, true),
        accountHref: safeUrl(p.accountHref) || '/account',
        showCart:    bool(p.showCart, true),
        cartHref:    safeUrl(p.cartHref) || '/checkout',
        color:      p.color ? color(p.color, '') : '',
        hoverColor: p.hoverColor ? color(p.hoverColor, '') : '',
        size: cssLength(p.size, '20px'),
        gap:  cssLength(p.gap,  '12px'),
        align: pickEnum(p.align, ['left','center','right'], 'right'),
      }
    },
  },
  'social-icons': {
    type: 'social-icons', label: 'Social Icons', icon: 'Instagram', schemaVersion: 1,
    defaults: {
      items: [
        { platform: 'instagram', href: 'https://instagram.com/stlmadeco' },
      ],
      size: '20px', gap: '12px', align: 'left', color: '', hoverColor: '',
    },
    allowedChildren: [],
    sanitize(p = {}) {
      const allowed = ['instagram','facebook','twitter','youtube','tiktok','linkedin','etsy','pinterest']
      const raw = Array.isArray(p.items) ? p.items.slice(0, 12) : []
      const items = raw.map(it => ({
        platform: allowed.includes(String(it?.platform||'').toLowerCase()) ? String(it.platform).toLowerCase() : 'instagram',
        href: safeUrl(it?.href),
      })).filter(it => it.href)
      return {
        items,
        size: cssLength(p.size, '20px'),
        gap:  cssLength(p.gap,  '12px'),
        align: pickEnum(p.align, ['left','center','right'], 'left'),
        color:      p.color ? color(p.color, '') : '',
        hoverColor: p.hoverColor ? color(p.hoverColor, '') : '',
      }
    },
  },
  'legacy-slot': {
    type: 'legacy-slot', label: 'Legacy Component', icon: 'Package', schemaVersion: 1,
    // A safe pass-through for the pieces of the original homepage that can't
    // be losslessly represented as blocks (animations, dynamic React state).
    // The `name` prop MUST match a key in the server-side allowlist
    // /app/lib/site-builder/legacy-slots.jsx — anything else renders nothing.
    defaults: { name: 'particle-haze' },
    allowedChildren: [],
    sanitize(p = {}) {
      const allowed = ['particle-haze','hero-tshirt','product-mockup','recent-work','reviews-section','reviews-carousel','about-us','process-section','hoodie-waitlist','feature-bar','product-cards','product-cards-detailed','how-it-works','bottom-feature-strip','cta-block','faq-block','hero-copy']
      const n = String(p.name || '').toLowerCase()
      return { name: allowed.includes(n) ? n : 'particle-haze' }
    },
  },
  // ═════════════════════════════════════════════════════════════════════════
  // Phase 8 · Shop blocks (read-only wrappers around existing Shop APIs)
  // Never duplicate product data.  Server-side pre-fetched via
  // /app/lib/site-builder/shop-data.js  →  prefetchShopData().
  // ═════════════════════════════════════════════════════════════════════════
  'product-grid': {
    type: 'product-grid', label: 'Product Grid', icon: 'Grid3x3', schemaVersion: 1,
    defaults: {
      source: 'newest',           // newest | best_selling | featured | category | manual
      categorySlug: '',           // used when source === 'category'
      manualIds: [],              // used when source === 'manual'
      limit: 8,
      columns: 4,                 // 1..6
      showTitle: true,
      showPrice: true,
      showBadge: true,
      showAddToCart: true,
      showQuickView: false,
      cardStyle: 'card',          // card | plain
      title: '',                  // optional section heading
      subtitle: '',
      viewAllHref: '',            // optional "view all" link at top-right
      viewAllLabel: 'View all',
    },
    allowedChildren: [],
    sanitize(p = {}) {
      const sources = ['newest','best_selling','featured','category','manual']
      const manualIds = Array.isArray(p.manualIds) ? p.manualIds.slice(0, 48).map(x => String(x).slice(0, 100)).filter(Boolean) : []
      return {
        source:  sources.includes(String(p.source||'').toLowerCase()) ? String(p.source).toLowerCase() : 'newest',
        categorySlug: str(p.categorySlug, 100).toLowerCase().replace(/[^a-z0-9-_]+/g,'-'),
        manualIds,
        limit:   Math.max(1, Math.min(48, parseInt(p.limit, 10) || 8)),
        columns: Math.max(1, Math.min(6,  parseInt(p.columns, 10) || 4)),
        showTitle:      bool(p.showTitle, true),
        showPrice:      bool(p.showPrice, true),
        showBadge:      bool(p.showBadge, true),
        showAddToCart:  bool(p.showAddToCart, true),
        showQuickView:  bool(p.showQuickView, false),
        cardStyle: pickEnum(p.cardStyle, ['card','plain'], 'card'),
        title:    str(p.title, 200),
        subtitle: str(p.subtitle, 300),
        viewAllHref:  safeUrl(p.viewAllHref),
        viewAllLabel: str(p.viewAllLabel, 40),
      }
    },
  },
  'featured-products': {
    // Thin wrapper around product-grid with `source` locked to 'featured'.
    // Kept as a first-class block so admins can "Add featured products"
    // without needing to know the source-picker exists.
    type: 'featured-products', label: 'Featured Products', icon: 'Star', schemaVersion: 1,
    defaults: {
      limit: 4, columns: 4,
      showTitle: true, showPrice: true, showBadge: true, showAddToCart: true, showQuickView: false,
      cardStyle: 'card',
      title: 'Featured Products', subtitle: '',
      viewAllHref: '/shop?featured=1', viewAllLabel: 'View all',
    },
    allowedChildren: [],
    sanitize(p = {}) {
      return {
        limit:   Math.max(1, Math.min(48, parseInt(p.limit, 10) || 4)),
        columns: Math.max(1, Math.min(6,  parseInt(p.columns, 10) || 4)),
        showTitle:     bool(p.showTitle, true),
        showPrice:     bool(p.showPrice, true),
        showBadge:     bool(p.showBadge, true),
        showAddToCart: bool(p.showAddToCart, true),
        showQuickView: bool(p.showQuickView, false),
        cardStyle: pickEnum(p.cardStyle, ['card','plain'], 'card'),
        title:    str(p.title, 200),
        subtitle: str(p.subtitle, 300),
        viewAllHref:  safeUrl(p.viewAllHref),
        viewAllLabel: str(p.viewAllLabel, 40),
      }
    },
  },
  // ═════════════════════════════════════════════════════════════════════════
  // Phase 9 · Reusable Global Section reference.
  // The block itself carries NO content — it only holds a stable pointer to
  // a document in the `builder_sections` collection.  The server-side
  // renderer resolves the referenced section tree during SSR and injects it
  // in place.  Editing the section updates every page that references it.
  // "Detach from Global" is an editor-only action that replaces one instance
  // with a deep copy of the section's current tree (fresh IDs).
  // ═════════════════════════════════════════════════════════════════════════
  'global-section': {
    type: 'global-section', label: 'Global Section', icon: 'Puzzle', schemaVersion: 1,
    defaults: { sectionId: '', label: '' },
    allowedChildren: [],
    sanitize(p = {}) {
      return {
        sectionId: str(p.sectionId, 200).replace(/[^a-zA-Z0-9\-_]/g, ''),
        label:     str(p.label, 120),
      }
    },
  },
  'collection-grid': {
    type: 'collection-grid', label: 'Category Grid', icon: 'LayoutGrid', schemaVersion: 1,
    defaults: {
      limit: 6, columns: 3,
      manualIds: [],
      showImage: true, showTitle: true, showDescription: true, showButton: true,
      buttonText: 'Shop now',
      title: 'Shop by Category', subtitle: '',
    },
    allowedChildren: [],
    sanitize(p = {}) {
      const manualIds = Array.isArray(p.manualIds) ? p.manualIds.slice(0, 24).map(x => String(x).slice(0, 100)).filter(Boolean) : []
      return {
        limit:   Math.max(1, Math.min(24, parseInt(p.limit, 10) || 6)),
        columns: Math.max(1, Math.min(6,  parseInt(p.columns, 10) || 3)),
        manualIds,
        showImage:       bool(p.showImage, true),
        showTitle:       bool(p.showTitle, true),
        showDescription: bool(p.showDescription, true),
        showButton:      bool(p.showButton, true),
        buttonText: str(p.buttonText, 40),
        title:    str(p.title, 200),
        subtitle: str(p.subtitle, 300),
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
  // Phase 5-patch · breakpoint-specific child order.
  // Store as `childOrder: { tablet?: [ids], mobile?: [ids] }`.
  // Only stable child IDs that actually exist as direct children are accepted;
  // extras are stripped so a rogue payload cannot inject unrelated ids.
  const childIds = new Set(children.map(c => c.id))
  const childOrder = {}
  const coIn = node.childOrder || {}
  for (const bp of ['tablet', 'mobile']) {
    const cleaned = sanitizeChildIdOrder(coIn[bp], childIds)
    if (cleaned) childOrder[bp] = cleaned
  }
  if (spec.allowedChildren !== '*' && children.length && !Array.isArray(spec.allowedChildren)) {
    return { id: cleanId, type: spec.type, props, responsive, visibility, children: [], childOrder: {} }
  }
  if (Array.isArray(spec.allowedChildren) && spec.allowedChildren.length === 0) {
    return { id: cleanId, type: spec.type, props, responsive, visibility, children: [], childOrder: {} }
  }
  return { id: cleanId, type: spec.type, props, responsive, visibility, children, childOrder }
}

// Resolve the effective child ID order for a given breakpoint.
// Fallback: tablet inherits from desktop tree order; mobile inherits from tablet
// (which itself inherits from desktop).  Returned as an array of {id, order}
// pairs matching CSS `order` values.
export function resolveChildOrder(node, breakpoint = 'desktop') {
  const desktop = (node.children || []).map(c => c.id)
  if (breakpoint === 'desktop') return desktop
  const co = node.childOrder || {}
  if (breakpoint === 'tablet') return co.tablet || desktop
  // mobile: mobile > tablet > desktop
  return co.mobile || co.tablet || desktop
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
