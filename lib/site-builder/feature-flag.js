// Central feature-flag helper for the Visual Site Builder.
// Preview: default ON.  Production: default OFF unless SITE_BUILDER_ENABLED=true.
export function isBuilderEnabled() {
  const raw = String(process.env.SITE_BUILDER_ENABLED || '').toLowerCase().trim()
  if (raw === 'true' || raw === '1' || raw === 'on' || raw === 'yes') return true
  if (raw === 'false' || raw === '0' || raw === 'off' || raw === 'no') return false
  // No explicit value → preview ON, production OFF.
  const base = String(process.env.NEXT_PUBLIC_BASE_URL || '').toLowerCase()
  const isProdHost = base.includes('nomadzgear.com') && !base.includes('preview')
  return !isProdHost
}

// Client-safe read of the flag (does NOT expose env vars).  Used inside pages.
export function readBuilderFlagFromEnv() { return isBuilderEnabled() }
