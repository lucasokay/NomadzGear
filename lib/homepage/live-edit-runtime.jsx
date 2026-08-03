// Live Home · overlay client runtime.
//
// Injected into `/?edit=1` when an admin cookie is present.  Attaches
// hover outlines + click handlers to every element carrying
// `data-nz-editable="1"` and forwards actions to the parent editor iframe
// via postMessage.
//
// PROTOCOL (parent ←→ iframe):
//   iframe → parent: { source:'nz-live-edit', type:'ready' }
//   iframe → parent: { source:'nz-live-edit', type:'select', editId, editType, rect, currentValue }
//   iframe → parent: { source:'nz-live-edit', type:'clear' }
//   parent → iframe: { source:'nz-live-edit', type:'apply', editId, editType, value }  → live-updates DOM
//   parent → iframe: { source:'nz-live-edit', type:'reload' }
//
// The runtime NEVER mutates the DOM outside its own overlay divs — text and
// image edits are applied optimistically (so the admin sees instant
// feedback) but a full reload after Save writes-through the true render.

'use client'
import { useEffect } from 'react'

export default function LiveEditRuntime() {
  useEffect(() => {
    if (typeof window === 'undefined') return
    // Create a floating outline element that follows the currently-hovered
    // editable target.  Position: fixed + pointer-events: none so it never
    // interferes with the underlying page interactions.
    const hover = document.createElement('div')
    hover.setAttribute('data-nz-edit-overlay', 'hover')
    Object.assign(hover.style, {
      position: 'fixed', pointerEvents: 'none', boxSizing: 'border-box',
      border: '2px dashed rgba(165, 36, 67, 0.85)',
      background: 'rgba(165, 36, 67, 0.05)',
      transition: 'all 90ms ease',
      zIndex: '2147483646',
      display: 'none',
    })
    const label = document.createElement('div')
    Object.assign(label.style, {
      position: 'absolute', top: '-22px', left: '0',
      background: '#A52443', color: '#fff', padding: '2px 8px',
      font: '600 10px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif',
      letterSpacing: '0.14em', textTransform: 'uppercase', whiteSpace: 'nowrap',
      borderRadius: '4px', maxWidth: '340px', overflow: 'hidden', textOverflow: 'ellipsis',
    })
    hover.appendChild(label)
    document.body.appendChild(hover)

    // Solid outline for the current selected element.
    const sel = document.createElement('div')
    sel.setAttribute('data-nz-edit-overlay', 'selected')
    Object.assign(sel.style, {
      position: 'fixed', pointerEvents: 'none', boxSizing: 'border-box',
      border: '2px solid #A52443',
      boxShadow: '0 0 0 3px rgba(165,36,67,0.15)',
      transition: 'all 90ms ease',
      zIndex: '2147483647',
      display: 'none',
    })
    document.body.appendChild(sel)

    // Hint tooltip while dragging outlines around.
    const hint = document.createElement('div')
    Object.assign(hint.style, {
      position: 'fixed', bottom: '12px', left: '50%', transform: 'translateX(-50%)',
      background: 'rgba(15,15,15,0.92)', color: '#fff', padding: '8px 14px',
      font: '500 12px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif',
      borderRadius: '999px', zIndex: '2147483645', pointerEvents: 'none',
      border: '1px solid rgba(255,255,255,0.15)',
      backdropFilter: 'blur(6px)',
    })
    hint.textContent = 'Live edit mode · hover to preview · click to edit · Esc to deselect'
    document.body.appendChild(hint)

    let selectedEl = null

    function findEditable(t) {
      let n = t
      while (n && n !== document.body) {
        if (n.nodeType === 1 && n.getAttribute && n.getAttribute('data-nz-editable') === '1') return n
        n = n.parentNode
      }
      return null
    }
    function position(overlay, el) {
      const r = el.getBoundingClientRect()
      overlay.style.top    = r.top + 'px'
      overlay.style.left   = r.left + 'px'
      overlay.style.width  = r.width + 'px'
      overlay.style.height = r.height + 'px'
      overlay.style.display = 'block'
    }

    function currentValue(el) {
      const t = el.getAttribute('data-nz-edit-type') || 'text'
      if (t === 'image') {
        // <img> tags
        return { src: el.getAttribute('src') || '', alt: el.getAttribute('alt') || '' }
      }
      if (t === 'link') {
        // Anchor + text
        return { text: el.textContent || '', href: el.getAttribute('href') || '' }
      }
      if (t === 'html') {
        return { html: el.innerHTML || '' }
      }
      return { text: el.textContent || '' }
    }

    function post(payload) {
      try { window.parent && window.parent.postMessage({ source: 'nz-live-edit', ...payload }, '*') } catch (_) { /* noop */ }
    }

    function onMove(e) {
      const el = findEditable(e.target)
      if (el) {
        position(hover, el)
        label.textContent = el.getAttribute('data-nz-edit-id') || 'element'
      } else {
        hover.style.display = 'none'
      }
    }
    function onLeave() { hover.style.display = 'none' }
    function onClick(e) {
      const el = findEditable(e.target)
      if (!el) return
      e.preventDefault(); e.stopPropagation()
      selectedEl = el
      position(sel, el)
      const editId = el.getAttribute('data-nz-edit-id')
      const editType = el.getAttribute('data-nz-edit-type') || 'text'
      post({ type: 'select', editId, editType, currentValue: currentValue(el), rect: el.getBoundingClientRect().toJSON?.() || null })
    }
    function onScroll() {
      if (selectedEl && document.contains(selectedEl)) position(sel, selectedEl)
    }
    function onEsc(e) {
      if (e.key === 'Escape') {
        selectedEl = null
        sel.style.display = 'none'
        post({ type: 'clear' })
      }
    }

    function onMessage(ev) {
      const d = ev.data || {}
      if (d.source !== 'nz-live-edit') return
      if (d.type === 'apply' && d.editId) {
        // Optimistic DOM patch so the admin sees change instantly.  A full
        // reload after Save will make the change canonical.
        const target = document.querySelector(`[data-nz-edit-id="${CSS.escape(d.editId)}"]`)
        if (!target) return
        if (d.editType === 'image') {
          if (d.value?.src != null) target.setAttribute('src', d.value.src)
          if (d.value?.alt != null) target.setAttribute('alt', d.value.alt)
        } else if (d.editType === 'link') {
          if (d.value?.href != null) target.setAttribute('href', d.value.href)
          if (d.value?.text != null) target.textContent = d.value.text
        } else if (d.editType === 'html') {
          if (d.value?.html != null) target.innerHTML = d.value.html
        } else {
          if (d.value?.text != null) target.textContent = d.value.text
        }
        if (selectedEl === target) position(sel, target)
      }
      if (d.type === 'reload') window.location.reload()
      if (d.type === 'deselect') { selectedEl = null; sel.style.display = 'none' }
    }

    document.addEventListener('mousemove', onMove, true)
    document.addEventListener('mouseleave', onLeave)
    document.addEventListener('click', onClick, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    window.addEventListener('keydown', onEsc)
    window.addEventListener('message', onMessage)
    post({ type: 'ready' })

    return () => {
      document.removeEventListener('mousemove', onMove, true)
      document.removeEventListener('mouseleave', onLeave)
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
      window.removeEventListener('keydown', onEsc)
      window.removeEventListener('message', onMessage)
      hover.remove(); sel.remove(); hint.remove()
    }
  }, [])

  return null
}
