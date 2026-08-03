// Phase 7 · Public `/` route.
// Server component wrapper that decides between:
//   1) The MIGRATED Builder homepage (`builder_site.activeHomePageId` + header/footer)
//   2) The LEGACY React homepage (`<HomeLegacy/>` — the previous /app/app/page.js content)
//
// The Builder path only runs when BOTH `SITE_BUILDER_ENABLED` and
// `HOMEPAGE_BUILDER_ENABLED` are truthy AND an `activeHomePageId` exists AND
// that page has a published revision.  Otherwise the legacy component renders
// exactly like before — this is the safety net promised to the user.
import { isBuilderEnabled, isHomepageBuilderEnabled } from '@/lib/site-builder/feature-flag'
import { getSiteChrome, getActiveTheme, ensureDefaultTheme } from '@/lib/site-builder/store'
import { RenderTree, themeCssVars, themeBaseline, generateResponsiveStylesheet } from '@/lib/site-builder/renderer'
import { sanitizeTree } from '@/lib/site-builder/blocks'
import { prefetchShopData } from '@/lib/site-builder/shop-data'
import { prefetchSectionData } from '@/lib/site-builder/section-data'
import HomeLegacy from './home-legacy'

export const dynamic = 'force-dynamic'

export async function generateMetadata() {
  const base = {
    title: 'Nomadz Gear — Premium Custom Apparel · St. Louis',
    description: 'Custom apparel made easy. Design premium T-shirts, tote bags, and canvas wallets, professionally printed in St. Louis.',
  }
  if (!isBuilderEnabled() || !isHomepageBuilderEnabled()) return base
  try {
    const chrome = await getSiteChrome()
    const home = chrome.home
    if (home?.page?.seo) {
      const seo = home.page.seo
      return {
        title: seo.title || base.title,
        description: seo.description || base.description,
        robots: seo.noindex ? { index: false, follow: false } : undefined,
        openGraph: seo.ogImage ? { images: [{ url: seo.ogImage }] } : undefined,
      }
    }
  } catch (e) { /* fall back to base metadata */ }
  return base
}

export default async function RootPage() {
  // Fast path: builder off → serve legacy homepage untouched.
  if (!isBuilderEnabled() || !isHomepageBuilderEnabled()) {
    return <HomeLegacy/>
  }
  let chrome = null
  try { chrome = await getSiteChrome() } catch (e) { chrome = null }
  const home = chrome?.home
  if (!home?.page || !home?.revision) {
    // Feature flag ON but no active homepage configured — legacy renders.
    return <HomeLegacy/>
  }

  // Theme scaffolding — identical logic to /site/[slug] so header/footer/home
  // inherit the same design tokens.
  const theme = await getActiveTheme() || await ensureDefaultTheme()
  const cssVars = themeCssVars(theme)
  const baseline = themeBaseline(theme)
  const cleanTree = sanitizeTree(home.revision.tree)
  const responsiveCss = generateResponsiveStylesheet(cleanTree, theme)

  const headerTree = chrome?.header?.revision?.tree || null
  const footerTree = chrome?.footer?.revision?.tree || null
  const responsiveHeaderCss = headerTree ? generateResponsiveStylesheet(sanitizeTree(headerTree), theme) : ''
  const responsiveFooterCss = footerTree ? generateResponsiveStylesheet(sanitizeTree(footerTree), theme) : ''

  // Phase 8 · pre-fetch shop data for any product-grid / featured-products /
  // collection-grid blocks found in the tree.  Merged across header + body +
  // footer so a single trip to Mongo covers everything on the page.
  const [shopHome, shopHeader, shopFooter] = await Promise.all([
    prefetchShopData(cleanTree),
    headerTree ? prefetchShopData(sanitizeTree(headerTree)) : Promise.resolve({ products: {}, categories: {} }),
    footerTree ? prefetchShopData(sanitizeTree(footerTree)) : Promise.resolve({ products: {}, categories: {} }),
  ])
  const shopData = {
    products:   { ...shopHome.products,   ...shopHeader.products,   ...shopFooter.products },
    categories: { ...shopHome.categories, ...shopHeader.categories, ...shopFooter.categories },
  }

  // Phase 9 · resolve reusable global sections referenced anywhere on the page
  // (header + body + footer).  Public render never leaks draft trees.
  const sectionData = await prefetchSectionData([
    cleanTree,
    headerTree ? sanitizeTree(headerTree) : null,
    footerTree ? sanitizeTree(footerTree) : null,
  ].filter(Boolean), { preview: false })

  return (
    <div className="nz-themed" style={{ minHeight: '100vh', background: 'var(--nz-color-background,#0a0a0a)', color: 'var(--nz-color-foreground,#ffffff)', fontFamily: 'var(--nz-font-body, Inter, sans-serif)' }}>
      {cssVars && <style dangerouslySetInnerHTML={{ __html: `:root{${cssVars}}` }}/>}
      {baseline && <style dangerouslySetInnerHTML={{ __html: baseline }}/>}
      {responsiveCss && <style dangerouslySetInnerHTML={{ __html: responsiveCss }}/>}
      {responsiveHeaderCss && <style dangerouslySetInnerHTML={{ __html: responsiveHeaderCss }}/>}
      {responsiveFooterCss && <style dangerouslySetInnerHTML={{ __html: responsiveFooterCss }}/>}
      {headerTree && <header className="nz-builder-header"><RenderTree tree={headerTree} editable={false} shopData={shopData} sectionData={sectionData}/></header>}
      <main><RenderTree tree={home.revision.tree} editable={false} shopData={shopData} sectionData={sectionData}/></main>
      {footerTree && <footer className="nz-builder-footer"><RenderTree tree={footerTree} editable={false} shopData={shopData} sectionData={sectionData}/></footer>}
    </div>
  )
}
