// Public renderer for a Builder page.  Renders ONLY published pages by slug
// unless ?preview=1&pageId=... is passed AND an admin session is present.
// This route lives at /site/<slug> — mounting on / or /shop would be a Phase 10
// migration decision, gated by explicit admin action.
import { getPage, getPageBySlug, getRevision, getActiveTheme, ensureDefaultTheme } from '@/lib/site-builder/store'
import { RenderTree, themeCssVars, themeBaseline, generateResponsiveStylesheet } from '@/lib/site-builder/renderer'
import { sanitizeTree } from '@/lib/site-builder/blocks'
import { prefetchShopData } from '@/lib/site-builder/shop-data'
import { prefetchSectionData } from '@/lib/site-builder/section-data'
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
    // Phase 7 · Header/footer pages are Builder chrome, not public pages.
    // Reject direct public access so /site/_header doesn't leak them.
    if (page.type === 'header' || page.type === 'footer') notFound()
    rev = await getRevision(page.publishedRevisionId)
  }

  if (!rev) notFound()

  const theme = await getActiveTheme() || await ensureDefaultTheme()
  const cssVars = themeCssVars(theme)
  const baseline = themeBaseline(theme)
  // Phase 5 · Responsive stylesheet.  Sanitize first so ids match wrappers.
  const cleanTree = sanitizeTree(rev.tree)
  const responsiveCss = generateResponsiveStylesheet(cleanTree, theme)
  // Phase 8 · pre-fetch shop data for shop blocks (product-grid,
  // featured-products, collection-grid).  Empty map if none present.
  const shopData = await prefetchShopData(cleanTree)
  // Phase 9 · pre-fetch reusable global section trees.  Preview uses drafts.
  const sectionData = await prefetchSectionData(cleanTree, { preview: previewMode })

  return (
    <div className="nz-themed" style={{ minHeight: '100vh', background: 'var(--nz-color-background,#ffffff)', color: 'var(--nz-color-foreground,#0a0a0a)', fontFamily: 'var(--nz-font-body, Inter, sans-serif)' }}>
      {cssVars && <style dangerouslySetInnerHTML={{ __html: `:root{${cssVars}}` }}/>}
      {baseline && <style dangerouslySetInnerHTML={{ __html: baseline }}/>}
      {responsiveCss && <style dangerouslySetInnerHTML={{ __html: responsiveCss }}/>}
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
            /* Phase 4 · Inline editing state */
            [data-block-id].nzb-editing{outline:2.5px solid #10b981 !important;outline-offset:-1px;background:rgba(16,185,129,0.04);cursor:text !important}
            [data-block-id].nzb-editing [contenteditable]{outline:none;cursor:text;caret-color:#7A1028;min-height:1em;white-space:pre-wrap}
            [data-block-id].nzb-editing>.nzb-drag-handle{display:none !important}
            .nzb-edit-hint{position:absolute;top:-22px;right:-2px;background:#10b981;color:#fff;font-size:10px;letter-spacing:0.08em;text-transform:uppercase;font-weight:700;padding:2px 6px;border-radius:4px;z-index:9998;pointer-events:none;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.3)}
          ` }}/>
          {/* Runtime script: click-select + native HTML5 drag + inline text edit + parent postMessage protocol. */}
          <script dangerouslySetInnerHTML={{ __html: `(function(){
            var lastSel=null,dragBlockId=null,lastDropTarget=null,editingEl=null,editingOriginal=null,editableChild=null;
            function post(m){try{parent.postMessage(Object.assign({source:'nz-builder'},m),'*')}catch(e){}}
            function clearDropIndicators(){document.querySelectorAll('[data-drop-position]').forEach(function(el){el.removeAttribute('data-drop-position')});document.querySelectorAll('.nzb-drop-target').forEach(function(el){el.classList.remove('nzb-drop-target')})}
            // Attach a drag handle to every block wrapper (except the root section, which is not draggable).
            document.querySelectorAll('[data-block-id]').forEach(function(el,idx){
              if(idx===0)return; // root section
              el.setAttribute('draggable','true');
              var h=document.createElement('span');h.className='nzb-drag-handle';h.textContent='::';h.title='Drag to move';
              el.appendChild(h);
            });
            // ─────────── Phase 4 · Inline text editing ───────────
            // Only heading & text blocks are editable inline.
            function isTextEditable(el){var t=el&&el.getAttribute&&el.getAttribute('data-block-type');return t==='heading'||t==='text'}
            function findInnerText(el){
              // Heading blocks render <h1..h6>; text blocks render <p>.  Use the
              // first matching child of the wrapper.
              var t=el.getAttribute('data-block-type');
              if(t==='heading')return el.querySelector('h1,h2,h3,h4,h5,h6');
              if(t==='text')return el.querySelector('p');
              return null;
            }
            function commitEdit(save){
              if(!editingEl||!editableChild)return;
              var id=editingEl.getAttribute('data-block-id');
              // .textContent strips ALL HTML — only plain text goes to the server.
              // This is our client-side XSS/malformed-markup guard.  React on the
              // server also escapes text on render, so this is defence-in-depth.
              var newText=String(editableChild.textContent||'').replace(/\\u200B/g,'');
              editableChild.removeAttribute('contenteditable');
              editableChild.blur();
              editingEl.classList.remove('nzb-editing');
              // Restore draggable on the wrapper
              editingEl.setAttribute('draggable','true');
              // Remove the edit hint badge if any
              var hint=editingEl.querySelector('.nzb-edit-hint');if(hint)hint.remove();
              if(save && newText!==editingOriginal){
                post({type:'text-change',blockId:id,text:newText});
              } else if(!save){
                // Restore original DOM immediately (parent editor also owns state,
                // but doing this here avoids a flicker until iframe reloads).
                editableChild.textContent=editingOriginal;
              }
              post({type:'editing-end',blockId:id,saved:!!save});
              editingEl=null;editableChild=null;editingOriginal=null;
            }
            function startEdit(el){
              if(!isTextEditable(el))return;
              if(editingEl){commitEdit(true)}
              var inner=findInnerText(el);if(!inner)return;
              editingEl=el;editableChild=inner;editingOriginal=String(inner.textContent||'');
              el.classList.add('nzb-editing');
              // While editing we disable draggable so text selection works.
              el.setAttribute('draggable','false');
              inner.setAttribute('contenteditable','true');
              inner.setAttribute('spellcheck','true');
              // Hint badge for clarity
              var hint=document.createElement('span');hint.className='nzb-edit-hint';hint.textContent=el.getAttribute('data-block-type')==='heading'?'Enter=save · Esc=cancel':'Enter=newline · ⌘/Ctrl+Enter=save · Esc=cancel';
              el.appendChild(hint);
              inner.focus();
              // Place cursor at end
              try{var r=document.createRange();r.selectNodeContents(inner);r.collapse(false);var sel=window.getSelection();sel.removeAllRanges();sel.addRange(r)}catch(e){}
              post({type:'editing-start',blockId:el.getAttribute('data-block-id')});
            }
            document.addEventListener('dblclick',function(e){
              var el=e.target.closest('[data-block-id]');if(!el)return;
              if(!isTextEditable(el))return;
              e.preventDefault();e.stopPropagation();
              startEdit(el);
            },true);
            document.addEventListener('keydown',function(e){
              if(!editingEl||!editableChild)return;
              // Esc → cancel
              if(e.key==='Escape'){e.preventDefault();commitEdit(false);return}
              // Cmd/Ctrl+Enter → save
              if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();commitEdit(true);return}
              // Enter behavior:  heading = save & exit; text = insert newline
              if(e.key==='Enter'&&!e.shiftKey){
                var t=editingEl.getAttribute('data-block-type');
                if(t==='heading'){e.preventDefault();commitEdit(true);return}
                // For text, allow default newline (browsers insert <br> or \\n)
              }
            },true);
            document.addEventListener('mousedown',function(e){
              if(!editingEl)return;
              // Click OUTSIDE the currently edited block → save & exit.
              if(!editingEl.contains(e.target)){commitEdit(true)}
            },true);
            // Prevent accidental drag while editing (belt-and-braces — the
            // draggable=false attribute above already covers most cases).
            document.addEventListener('dragstart',function(e){
              if(editingEl && (editingEl.contains(e.target) || e.target===editingEl)){e.preventDefault();return false}
            },true);
            // ─────────── End Phase 4 ───────────
            // Click \u2192 select
            document.addEventListener('click',function(e){
              // Ignore clicks that happen inside an actively-edited block.
              if(editingEl && editingEl.contains(e.target))return;
              var el=e.target.closest('[data-block-id]');if(!el)return;
              e.preventDefault();e.stopPropagation();
              if(lastSel)lastSel.classList.remove('nzb-selected');
              el.classList.add('nzb-selected');lastSel=el;
              post({type:'select',blockId:el.getAttribute('data-block-id'),blockType:el.getAttribute('data-block-type')});
            },true);
            document.addEventListener('mouseover',function(e){var el=e.target.closest('a,button');if(el&&el.closest('[data-block-id]'))el.style.pointerEvents='none'},true);
            document.addEventListener('dragstart',function(e){
              if(editingEl)return; // never start drag from an editing block
              var el=e.target.closest('[data-block-id]');if(!el||el===document.querySelector('[data-block-id]'))return;
              dragBlockId=el.getAttribute('data-block-id');
              el.classList.add('nzb-dragging');
              try{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/nz-block-id',dragBlockId);e.dataTransfer.setData('text/plain',dragBlockId)}catch(err){}
              post({type:'dragstart',blockId:dragBlockId});
            });
            document.addEventListener('dragover',function(e){
              var newType=null;try{newType=Array.from(e.dataTransfer.types||[]).indexOf('text/nz-new-block')>=0}catch(err){}
              var el=e.target.closest('[data-block-id]');if(!el){clearDropIndicators();return}
              e.preventDefault();
              clearDropIndicators();
              var targetId=el.getAttribute('data-block-id');
              if(!newType && targetId===dragBlockId)return;
              var rect=el.getBoundingClientRect();
              var relY=(e.clientY-rect.top)/rect.height;
              var pos='before';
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
            post({type:'canvas-ready'});
          })();` }}/>
        </>
      )}
      <RenderTree tree={rev.tree} editable={previewMode} shopData={shopData} sectionData={sectionData}/>
    </div>
  )
}
