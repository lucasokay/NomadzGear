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
          {/* Phase 2 · Click-to-select outline + Phase 3 · Drag handles and drop indicators. */}
          <style dangerouslySetInnerHTML={{ __html: `
            [data-block-id]{cursor:pointer;transition:outline 120ms;position:relative}
            [data-block-id]:hover{outline:1.5px dashed #A52443 !important;outline-offset:-1px}
            [data-block-id].nzb-selected{outline:2px solid #7A1028 !important;outline-offset:-1px}
            [data-block-id].nzb-dragging{opacity:0.35;outline:2px solid #A52443 !important}
            [data-block-id].nzb-drop-target{outline:2px solid #10b981 !important;outline-offset:-1px;background:rgba(16,185,129,0.08)}
            [data-block-id][data-drop-position="before"]::before,
            [data-block-id][data-drop-position="after"]::after{content:'';position:absolute;left:0;right:0;height:3px;background:#10b981;box-shadow:0 0 6px rgba(16,185,129,0.6);z-index:9998;pointer-events:none}
            [data-block-id][data-drop-position="before"]::before{top:-2px}
            [data-block-id][data-drop-position="after"]::after{bottom:-2px}
            .nzb-drag-handle{position:absolute;top:-14px;left:-14px;width:24px;height:24px;background:#7A1028;color:#fff;display:none;align-items:center;justify-content:center;border-radius:6px;cursor:grab;font-size:11px;font-weight:700;letter-spacing:0.05em;z-index:9997;box-shadow:0 2px 6px rgba(0,0,0,0.3)}
            [data-block-id]:hover>.nzb-drag-handle,[data-block-id].nzb-selected>.nzb-drag-handle{display:inline-flex}
            .nzb-drag-handle:active{cursor:grabbing}
          ` }}/>
          {/* Runtime script: click-select + native HTML5 drag + drop indicators + parent postMessage protocol. */}
          <script dangerouslySetInnerHTML={{ __html: `(function(){
            var lastSel=null,dragBlockId=null,lastDropTarget=null;
            function post(m){try{parent.postMessage(Object.assign({source:'nz-builder'},m),'*')}catch(e){}}
            function clearDropIndicators(){document.querySelectorAll('[data-drop-position]').forEach(function(el){el.removeAttribute('data-drop-position')});document.querySelectorAll('.nzb-drop-target').forEach(function(el){el.classList.remove('nzb-drop-target')})}
            // Attach a drag handle to every block wrapper (except the root section, which is not draggable).
            document.querySelectorAll('[data-block-id]').forEach(function(el,idx){
              if(idx===0)return; // root section
              el.setAttribute('draggable','true');
              var h=document.createElement('span');h.className='nzb-drag-handle';h.textContent='::';h.title='Drag to move';
              el.appendChild(h);
            });
            // Click \u2192 select
            document.addEventListener('click',function(e){
              var el=e.target.closest('[data-block-id]');if(!el)return;
              e.preventDefault();e.stopPropagation();
              if(lastSel)lastSel.classList.remove('nzb-selected');
              el.classList.add('nzb-selected');lastSel=el;
              post({type:'select',blockId:el.getAttribute('data-block-id'),blockType:el.getAttribute('data-block-type')});
            },true);
            // Prevent inner links/buttons from swallowing the click in edit mode
            document.addEventListener('mouseover',function(e){var el=e.target.closest('a,button');if(el&&el.closest('[data-block-id]'))el.style.pointerEvents='none'},true);
            // Native HTML5 drag lifecycle
            document.addEventListener('dragstart',function(e){
              var el=e.target.closest('[data-block-id]');if(!el||el===document.querySelector('[data-block-id]'))return;
              dragBlockId=el.getAttribute('data-block-id');
              el.classList.add('nzb-dragging');
              try{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/nz-block-id',dragBlockId);e.dataTransfer.setData('text/plain',dragBlockId)}catch(err){}
              post({type:'dragstart',blockId:dragBlockId});
            });
            document.addEventListener('dragover',function(e){
              // Palette-drop from parent editor: dataTransfer types include 'text/nz-new-block'
              var newType=null;try{newType=Array.from(e.dataTransfer.types||[]).indexOf('text/nz-new-block')>=0}catch(err){}
              var el=e.target.closest('[data-block-id]');if(!el){clearDropIndicators();return}
              e.preventDefault();
              clearDropIndicators();
              var targetId=el.getAttribute('data-block-id');
              if(!newType && targetId===dragBlockId)return; // cannot drop onto itself
              var rect=el.getBoundingClientRect();
              var relY=(e.clientY-rect.top)/rect.height;
              var pos='before';
              // The middle third of a container-type block means "drop INSIDE".
              var isContainer=(el.getAttribute('data-block-type')==='section'||el.getAttribute('data-block-type')==='container');
              if(isContainer && relY>0.30 && relY<0.70){pos='inside'}
              else if(relY>0.5){pos='after'}
              if(pos==='inside'){el.classList.add('nzb-drop-target')}
              else{el.setAttribute('data-drop-position',pos)}
              lastDropTarget={targetId:targetId,pos:pos,el:el};
            });
            document.addEventListener('dragleave',function(e){
              if(e.target===document||e.target.tagName==='HTML')clearDropIndicators()
            });
            document.addEventListener('drop',function(e){
              e.preventDefault();
              var isNewFromPalette=false,newType=null;
              try{newType=e.dataTransfer.getData('text/nz-new-block');if(newType)isNewFromPalette=true}catch(err){}
              var sourceId=dragBlockId;if(!sourceId){try{sourceId=e.dataTransfer.getData('text/nz-block-id')}catch(err){}}
              if(!lastDropTarget){clearDropIndicators();dragBlockId=null;return}
              if(isNewFromPalette){
                post({type:'insert-new',blockType:newType,targetId:lastDropTarget.targetId,position:lastDropTarget.pos});
              } else if(sourceId){
                post({type:'move',sourceId:sourceId,targetId:lastDropTarget.targetId,position:lastDropTarget.pos});
              }
              clearDropIndicators();dragBlockId=null;lastDropTarget=null;
            });
            document.addEventListener('dragend',function(){
              document.querySelectorAll('.nzb-dragging').forEach(function(el){el.classList.remove('nzb-dragging')});
              clearDropIndicators();dragBlockId=null;lastDropTarget=null;
            });
            // Signal ready
            post({type:'canvas-ready'});
          })();` }}/>
        </>
      )}
      <RenderTree tree={rev.tree} editable={previewMode}/>
    </div>
  )
}
