// Client-safe subset of /lib/site-builder/blocks.js.
// Only exports pure metadata + nesting rules; NO Mongo, no server logic.
// The full block registry lives in ./blocks.js and is used server-side.

const CHILDREN_MAP = {
  section:  '*',   // any child
  container:'*',   // any child
  heading:  [],
  text:     [],
  button:   [],
  image:    [],
  spacer:   [],
  divider:  [],
  logo:     [],
  'nav-menu': [],
  'icon-bar': [],
  'social-icons': [],
  'legacy-slot': [],
  'product-grid': [],
  'featured-products': [],
  'collection-grid': [],
  'global-section': [],
}

export function canNest(parentType, childType) {
  const allowed = CHILDREN_MAP[parentType]
  const childOk = CHILDREN_MAP.hasOwnProperty(childType)
  if (!allowed || !childOk) return false
  if (allowed === '*') return true
  if (Array.isArray(allowed)) {
    if (allowed.length === 0) return false
    return allowed.includes(childType)
  }
  return false
}

export function isContainerType(type) {
  const allowed = CHILDREN_MAP[type]
  return allowed === '*' || (Array.isArray(allowed) && allowed.length > 0)
}
