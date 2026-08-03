// Phase 6 · Global Design System — Token schema, sanitizer, CSS variable
// generator and baseline stylesheet.
//
// A "theme" is the SINGLE SOURCE OF TRUTH for the Visual Builder's colors,
// typography, spacing, radius, shadows and button styles.  Blocks render their
// output using CSS variables emitted by `themeStylesheet(theme)` so a global
// theme change instantly re-skins every published Builder page — with ZERO
// impact on the rest of the site (checkout / shop / admin / studio) which
// never reads these variables.

// ─────────────────────────────────────────────────────────────────────────────
// Defaults — safe, production-quality starter values based on the existing
// Nomadz Gear brand palette.  These are what a brand-new theme starts with.
// ─────────────────────────────────────────────────────────────────────────────
export const DEFAULT_TOKENS = {
  colors: {
    primary:         '#0a0a0a', // brand black
    primaryFg:       '#ffffff',
    secondary:       '#A52443', // brand crimson
    secondaryFg:     '#ffffff',
    accent:          '#7A1028', // darker crimson
    accentFg:        '#ffffff',
    background:      '#ffffff',
    foreground:      '#0a0a0a',
    muted:           '#f5f5f5',
    mutedForeground: '#666666',
    border:          '#e5e5e5',
    cardBg:          '#ffffff',
    cardFg:          '#0a0a0a',
    success:         '#10b981',
    warning:         '#f59e0b',
    danger:          '#ef4444',
  },
  typography: {
    headingFont: 'Inter, system-ui, sans-serif',
    bodyFont:    'Inter, system-ui, sans-serif',
    monoFont:    'ui-monospace, SFMono-Regular, Menlo, monospace',
    baseSize:    '16px',
    h1: { size: '48px', lineHeight: '1.15', weight: '700', letterSpacing: '-0.02em' },
    h2: { size: '36px', lineHeight: '1.2',  weight: '700', letterSpacing: '-0.01em' },
    h3: { size: '28px', lineHeight: '1.25', weight: '600', letterSpacing: '-0.005em' },
    h4: { size: '22px', lineHeight: '1.3',  weight: '600', letterSpacing: '0' },
    h5: { size: '18px', lineHeight: '1.35', weight: '600', letterSpacing: '0' },
    h6: { size: '15px', lineHeight: '1.4',  weight: '600', letterSpacing: '0.02em' },
    p:  { size: '16px', lineHeight: '1.6',  weight: '400', letterSpacing: '0' },
  },
  spacing: {
    xs:   '4px',
    sm:   '8px',
    md:   '16px',
    lg:   '24px',
    xl:   '40px',
    '2xl':'64px',
    '3xl':'96px',
  },
  radius: {
    none: '0px',
    sm:   '4px',
    md:   '8px',
    lg:   '16px',
    xl:   '24px',
    full: '9999px',
  },
  shadow: {
    sm: '0 1px 2px rgba(0,0,0,0.06)',
    md: '0 4px 12px rgba(0,0,0,0.10)',
    lg: '0 10px 30px rgba(0,0,0,0.15)',
    xl: '0 20px 50px rgba(0,0,0,0.20)',
  },
  button: {
    primary:   { bg: 'var(--nz-color-primary)',   color: 'var(--nz-color-primary-fg)',   border: 'transparent', hoverBg: 'var(--nz-color-accent)',    hoverColor: 'var(--nz-color-accent-fg)',    radius: 'var(--nz-radius-full)', paddingX: '24px', paddingY: '12px', weight: '600' },
    secondary: { bg: 'var(--nz-color-secondary)', color: 'var(--nz-color-secondary-fg)', border: 'transparent', hoverBg: 'var(--nz-color-accent)',    hoverColor: 'var(--nz-color-accent-fg)',    radius: 'var(--nz-radius-full)', paddingX: '24px', paddingY: '12px', weight: '600' },
    ghost:     { bg: 'transparent',               color: 'var(--nz-color-foreground)',   border: 'var(--nz-color-foreground)', hoverBg: 'var(--nz-color-foreground)', hoverColor: 'var(--nz-color-background)', radius: 'var(--nz-radius-full)', paddingX: '24px', paddingY: '12px', weight: '600' },
    outline:   { bg: 'transparent',               color: 'var(--nz-color-primary)',      border: 'var(--nz-color-border)',     hoverBg: 'var(--nz-color-muted)',      hoverColor: 'var(--nz-color-foreground)',   radius: 'var(--nz-radius-md)',   paddingX: '20px', paddingY: '10px', weight: '600' },
  },
  container: { maxWidth: '1200px' },
  breakpoints: { tablet: 1023, mobile: 767 }, // used by responsive renderer
}

// ─────────────────────────────────────────────────────────────────────────────
// Sanitizers — mirror the safety used elsewhere in the Builder.  Rejects
// javascript: URIs, oversized strings, unknown fields.  Never throws.
// ─────────────────────────────────────────────────────────────────────────────
function safeColor(v, fallback = '#000000') {
  const s = String(v || '').trim()
  if (!s) return fallback
  if (s.length > 64) return fallback
  if (/^#[0-9a-f]{3,8}$/i.test(s)) return s
  if (/^rgba?\([\d.,\s%]+\)$/i.test(s)) return s
  if (/^hsla?\([\d.,\s%]+\)$/i.test(s)) return s
  // Allow references to other tokens for the button block only (safe subset).
  if (/^var\(--nz-[a-z0-9-]+(\s*,\s*[^)]*)?\)$/i.test(s)) return s
  if (s === 'transparent' || s === 'currentColor') return s
  return fallback
}
function safeLength(v, fallback) {
  const s = String(v ?? '').trim()
  if (!s) return fallback
  if (s.length > 32) return fallback
  if (/^-?\d+(\.\d+)?(px|rem|em|%|vh|vw)?$/i.test(s)) return /^-?\d+(\.\d+)?$/.test(s) ? s + 'px' : s
  if (/^var\(--nz-[a-z0-9-]+(\s*,\s*[^)]*)?\)$/i.test(s)) return s
  return fallback
}
function safeNumber(v, fallback) {
  const s = String(v ?? '').trim()
  if (!s) return fallback
  if (/^-?\d+(\.\d+)?$/.test(s)) return s
  return fallback
}
function safeWeight(v, fallback) {
  const s = String(v ?? '').trim()
  const n = parseInt(s, 10)
  if (isFinite(n) && n >= 100 && n <= 900 && n % 100 === 0) return String(n)
  if (['normal', 'bold'].includes(s.toLowerCase())) return s.toLowerCase()
  return fallback
}
function safeLetterSpacing(v, fallback) {
  const s = String(v ?? '').trim()
  if (!s) return fallback
  if (s.length > 16) return fallback
  if (/^-?\d+(\.\d+)?(px|em|rem)?$/i.test(s)) return s
  if (s === 'normal') return s
  return fallback
}
function safeFont(v, fallback) {
  const s = String(v ?? '').trim()
  if (!s) return fallback
  if (s.length > 200) return fallback
  // Only letters, digits, spaces, commas, hyphens, underscores, single/double quotes.
  if (!/^[a-z0-9\s,'"\-_]+$/i.test(s)) return fallback
  return s
}
function safeShadow(v, fallback) {
  const s = String(v ?? '').trim()
  if (!s) return fallback
  if (s.length > 300) return fallback
  if (/url\s*\(|attr\s*\(|expression|<|>|;|javascript:/i.test(s)) return fallback
  const paren = s.match(/([a-z]+)\s*\(/gi) || []
  for (const fn of paren) {
    const name = fn.replace(/\s*\($/, '').toLowerCase()
    if (!['rgb', 'rgba', 'hsl', 'hsla'].includes(name)) return fallback
  }
  if (!/^[a-z0-9\s,.\-%#()]+$/i.test(s)) return fallback
  return s
}

function sanitizeColorSet(input = {}, defaults = DEFAULT_TOKENS.colors) {
  const out = {}
  for (const k of Object.keys(defaults)) out[k] = safeColor(input[k], defaults[k])
  return out
}
function sanitizeTypeSet(input = {}, defaults = DEFAULT_TOKENS.typography) {
  const out = {
    headingFont: safeFont(input.headingFont, defaults.headingFont),
    bodyFont:    safeFont(input.bodyFont,    defaults.bodyFont),
    monoFont:    safeFont(input.monoFont,    defaults.monoFont),
    baseSize:    safeLength(input.baseSize,  defaults.baseSize),
  }
  for (const k of ['h1','h2','h3','h4','h5','h6','p']) {
    const src = input[k] || {}
    const d = defaults[k]
    out[k] = {
      size:          safeLength(src.size,          d.size),
      lineHeight:    safeNumber(src.lineHeight,    d.lineHeight),
      weight:        safeWeight(src.weight,        d.weight),
      letterSpacing: safeLetterSpacing(src.letterSpacing, d.letterSpacing),
    }
  }
  return out
}
function sanitizeSpacingSet(input = {}, defaults = DEFAULT_TOKENS.spacing) {
  const out = {}
  for (const k of Object.keys(defaults)) out[k] = safeLength(input[k], defaults[k])
  return out
}
function sanitizeRadiusSet(input = {}, defaults = DEFAULT_TOKENS.radius) {
  const out = {}
  for (const k of Object.keys(defaults)) out[k] = safeLength(input[k], defaults[k])
  return out
}
function sanitizeShadowSet(input = {}, defaults = DEFAULT_TOKENS.shadow) {
  const out = {}
  for (const k of Object.keys(defaults)) out[k] = safeShadow(input[k], defaults[k])
  return out
}
function sanitizeButtonSet(input = {}, defaults = DEFAULT_TOKENS.button) {
  const out = {}
  for (const variant of Object.keys(defaults)) {
    const src = input[variant] || {}
    const d = defaults[variant]
    out[variant] = {
      bg:         safeColor(src.bg,         d.bg),
      color:      safeColor(src.color,      d.color),
      border:     safeColor(src.border,     d.border),
      hoverBg:    safeColor(src.hoverBg,    d.hoverBg),
      hoverColor: safeColor(src.hoverColor, d.hoverColor),
      radius:     safeLength(src.radius,    d.radius),
      paddingX:   safeLength(src.paddingX,  d.paddingX),
      paddingY:   safeLength(src.paddingY,  d.paddingY),
      weight:     safeWeight(src.weight,    d.weight),
    }
  }
  return out
}
function sanitizeContainer(input = {}, defaults = DEFAULT_TOKENS.container) {
  return { maxWidth: safeLength(input.maxWidth, defaults.maxWidth) }
}
function sanitizeBreakpoints(input = {}, defaults = DEFAULT_TOKENS.breakpoints) {
  const t = parseInt(input.tablet, 10)
  const m = parseInt(input.mobile, 10)
  const tablet = (isFinite(t) && t >= 400 && t <= 1920) ? t : defaults.tablet
  const mobile = (isFinite(m) && m >= 240 && m <= 900)  ? m : defaults.mobile
  if (mobile >= tablet) return { tablet: defaults.tablet, mobile: defaults.mobile }
  return { tablet, mobile }
}

// Deep-sanitize the full token object.  Every missing field falls back to the
// default so a partial payload still yields a fully-populated theme.
export function sanitizeTokens(input = {}) {
  return {
    colors:      sanitizeColorSet(input.colors),
    typography:  sanitizeTypeSet(input.typography),
    spacing:     sanitizeSpacingSet(input.spacing),
    radius:      sanitizeRadiusSet(input.radius),
    shadow:      sanitizeShadowSet(input.shadow),
    button:      sanitizeButtonSet(input.button),
    container:   sanitizeContainer(input.container),
    breakpoints: sanitizeBreakpoints(input.breakpoints),
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CSS variable generator — emits `--nz-*` custom properties on :root.
// This is the single point where tokens become CSS.  Any block that wants to
// pick up the theme just references `var(--nz-color-primary)` etc.
// ─────────────────────────────────────────────────────────────────────────────
export function tokensToCssVars(tokens) {
  const t = sanitizeTokens(tokens || {})
  const lines = []
  const push = (k, v) => { if (v !== '' && v != null) lines.push(`${k}:${v}`) }

  // Colors
  for (const [k, v] of Object.entries(t.colors)) push(`--nz-color-${camelToKebab(k)}`, v)
  // Typography — fonts + base size
  push('--nz-font-heading', t.typography.headingFont)
  push('--nz-font-body',    t.typography.bodyFont)
  push('--nz-font-mono',    t.typography.monoFont)
  push('--nz-font-base',    t.typography.baseSize)
  // Typography — per-heading tokens
  for (const level of ['h1','h2','h3','h4','h5','h6','p']) {
    const p = t.typography[level]
    push(`--nz-${level}-size`,    p.size)
    push(`--nz-${level}-line`,    p.lineHeight)
    push(`--nz-${level}-weight`,  p.weight)
    push(`--nz-${level}-tracking`, p.letterSpacing)
  }
  // Spacing / radius / shadow
  for (const [k, v] of Object.entries(t.spacing)) push(`--nz-space-${k}`, v)
  for (const [k, v] of Object.entries(t.radius))  push(`--nz-radius-${k}`, v)
  for (const [k, v] of Object.entries(t.shadow))  push(`--nz-shadow-${k}`, v)
  // Button variants
  for (const [variant, spec] of Object.entries(t.button)) {
    for (const [k, v] of Object.entries(spec)) {
      push(`--nz-btn-${variant}-${camelToKebab(k)}`, v)
    }
  }
  // Container
  push('--nz-container', t.container.maxWidth)

  return lines.join(';')
}

// A baseline stylesheet that applies the token typography defaults to
// bare Builder-page elements.  Scoped to `.nz-themed` so it never leaks
// into the wider site (admin / shop / etc).
export function themeBaseStylesheet(tokens) {
  const t = sanitizeTokens(tokens || {})
  return `
.nz-themed{font-family:var(--nz-font-body);font-size:var(--nz-font-base);color:var(--nz-color-foreground);background:var(--nz-color-background)}
.nz-themed h1,.nz-themed h2,.nz-themed h3,.nz-themed h4,.nz-themed h5,.nz-themed h6{font-family:var(--nz-font-heading);margin:0}
.nz-themed h1{font-size:var(--nz-h1-size);line-height:var(--nz-h1-line);font-weight:var(--nz-h1-weight);letter-spacing:var(--nz-h1-tracking)}
.nz-themed h2{font-size:var(--nz-h2-size);line-height:var(--nz-h2-line);font-weight:var(--nz-h2-weight);letter-spacing:var(--nz-h2-tracking)}
.nz-themed h3{font-size:var(--nz-h3-size);line-height:var(--nz-h3-line);font-weight:var(--nz-h3-weight);letter-spacing:var(--nz-h3-tracking)}
.nz-themed h4{font-size:var(--nz-h4-size);line-height:var(--nz-h4-line);font-weight:var(--nz-h4-weight);letter-spacing:var(--nz-h4-tracking)}
.nz-themed h5{font-size:var(--nz-h5-size);line-height:var(--nz-h5-line);font-weight:var(--nz-h5-weight);letter-spacing:var(--nz-h5-tracking)}
.nz-themed h6{font-size:var(--nz-h6-size);line-height:var(--nz-h6-line);font-weight:var(--nz-h6-weight);letter-spacing:var(--nz-h6-tracking)}
.nz-themed p{font-size:var(--nz-p-size);line-height:var(--nz-p-line);font-weight:var(--nz-p-weight);letter-spacing:var(--nz-p-tracking);margin:0}
.nz-themed hr{border:0;border-top:1px solid var(--nz-color-border)}
/* Button variants — the block renderer emits <a class="nz-btn nz-btn-primary"> */
.nz-btn{display:inline-block;cursor:pointer;text-decoration:none;transition:background 160ms ease, color 160ms ease, border-color 160ms ease;border:1px solid transparent}
.nz-btn-primary{background:var(--nz-btn-primary-bg);color:var(--nz-btn-primary-color);border-color:var(--nz-btn-primary-border);border-radius:var(--nz-btn-primary-radius);padding:var(--nz-btn-primary-padding-y) var(--nz-btn-primary-padding-x);font-weight:var(--nz-btn-primary-weight)}
.nz-btn-primary:hover{background:var(--nz-btn-primary-hover-bg);color:var(--nz-btn-primary-hover-color)}
.nz-btn-secondary{background:var(--nz-btn-secondary-bg);color:var(--nz-btn-secondary-color);border-color:var(--nz-btn-secondary-border);border-radius:var(--nz-btn-secondary-radius);padding:var(--nz-btn-secondary-padding-y) var(--nz-btn-secondary-padding-x);font-weight:var(--nz-btn-secondary-weight)}
.nz-btn-secondary:hover{background:var(--nz-btn-secondary-hover-bg);color:var(--nz-btn-secondary-hover-color)}
.nz-btn-ghost{background:var(--nz-btn-ghost-bg);color:var(--nz-btn-ghost-color);border-color:var(--nz-btn-ghost-border);border-radius:var(--nz-btn-ghost-radius);padding:var(--nz-btn-ghost-padding-y) var(--nz-btn-ghost-padding-x);font-weight:var(--nz-btn-ghost-weight)}
.nz-btn-ghost:hover{background:var(--nz-btn-ghost-hover-bg);color:var(--nz-btn-ghost-hover-color)}
.nz-btn-outline,.nz-btn-link{background:var(--nz-btn-outline-bg);color:var(--nz-btn-outline-color);border-color:var(--nz-btn-outline-border);border-radius:var(--nz-btn-outline-radius);padding:var(--nz-btn-outline-padding-y) var(--nz-btn-outline-padding-x);font-weight:var(--nz-btn-outline-weight)}
.nz-btn-outline:hover,.nz-btn-link:hover{background:var(--nz-btn-outline-hover-bg);color:var(--nz-btn-outline-hover-color)}
`.trim()
}

function camelToKebab(s) {
  return String(s).replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
}

// Default full theme document to seed a brand-new install.
export function makeDefaultTheme(name = 'Nomadz Default') {
  return {
    name: String(name).slice(0, 100),
    status: 'draft',
    isActive: false,
    tokens: sanitizeTokens(DEFAULT_TOKENS),
  }
}
