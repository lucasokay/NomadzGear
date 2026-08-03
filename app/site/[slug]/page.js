// Public renderer for a Builder page.  Renders ONLY published pages by slug
// unless ?preview=1&pageId=... is passed AND an admin session is present.
// This route lives at /site/<slug> — mounting on / or /shop would be a Phase 10
// migration decision, gated by explicit admin action.
import { getPage, getPageBySlug, getRevision, getActiveTheme } from '@/lib/site-builder/store'
import { RenderTree, themeCssVars } from '@/lib/site-builder/renderer'
import { isBuilderEnabled } from '@/lib/site-builder/feature-flag'
import { notFound } from 'next/navigation'
import { cookies } from 'next/headers'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }) {
  if (!isBuilderEnabled()) return { title: 'Not found' }
  const { slug } = await params
  const page = await getPageBySlug(slug)
  if (!page) return { title: 'Not found' }
  return {
    title: page.seo?.title || page.title,
    description: page.seo?.description || undefined,
    robots: page.seo?.noindex ? { index: false, follow: false } : undefined,
    openGraph: page.seo?.ogImage ? { images: [{ url: page.seo.ogImage }] } : undefined,
  }
}

export default async function BuilderSitePage({ params, searchParams }) {
  if (!isBuilderEnabled()) notFound()
  const { slug } = await params
  const sp = await searchParams
  const previewMode = sp?.preview === '1'
  const previewPageId = sp?.pageId

  let page = null
  let rev = null

  if (previewMode && previewPageId) {
    // Admin preview — must be authenticated.
    const c = await cookies()
    if (!c.get('nz_admin_session')?.value) notFound()
    page = await getPage(previewPageId)
    if (!page) notFound()
    rev = await getRevision(page.draftRevisionId || page.publishedRevisionId)
  } else {
    page = await getPageBySlug(slug)
    if (!page || page.status !== 'published' || !page.publishedRevisionId) notFound()
    rev = await getRevision(page.publishedRevisionId)
  }

  if (!rev) notFound()

  const theme = await getActiveTheme()
  const cssVars = themeCssVars(theme)

  return (
    <div style={{ minHeight: '100vh', background: 'var(--nzb-color-background,#ffffff)', color: 'var(--nzb-color-text,#0a0a0a)', fontFamily: 'var(--nzb-font-body, Inter, sans-serif)' }}>
      {cssVars && <style dangerouslySetInnerHTML={{ __html: `:root{${cssVars}}` }}/>}
      {previewMode && (
        <>
          <div style={{ position: 'sticky', top: 0, zIndex: 9999, background: '#7A1028', color: '#fff', padding: '6px 12px', fontSize: '11px', letterSpacing: '0.16em', textTransform: 'uppercase', textAlign: 'center' }}>Preview · not published to visitors</div>
          {/* Edit-mode click-tracker: outlines blocks on hover, tells parent editor which block was clicked. */}
          <style dangerouslySetInnerHTML={{ __html: `[data-block-id]{cursor:pointer;transition:outline 120ms}[data-block-id]:hover{outline:1.5px dashed #A52443 !important;outline-offset:-1px}[data-block-id].nzb-selected{outline:2px solid #7A1028 !important;outline-offset:-1px}` }}/>
          <script dangerouslySetInnerHTML={{ __html: `(function(){var lastSel=null;document.addEventListener('click',function(e){var el=e.target.closest('[data-block-id]');if(!el)return;e.preventDefault();e.stopPropagation();if(lastSel)lastSel.classList.remove('nzb-selected');el.classList.add('nzb-selected');lastSel=el;try{parent.postMessage({source:'nz-builder',type:'select',blockId:el.getAttribute('data-block-id'),blockType:el.getAttribute('data-block-type')},'*')}catch(err){}},true);document.addEventListener('mouseover',function(e){var el=e.target.closest('a,button');if(el && el.closest('[data-block-id]')){el.style.pointerEvents='none'}},true)})();` }}/>
        </>
      )}
      <RenderTree tree={rev.tree} editable={previewMode}/>
    </div>
  )
}
