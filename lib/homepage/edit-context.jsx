// Live Home · React context + hook + editable helper components.
//
// The homepage renders inside <HomeOverridesProvider overrides={...} editMode>
// so any component in the tree can:
//   - useOverride('key', defaultValue)     — plain lookup
//   - <ETxt id="hero.heading" defaultText="WEAR YOUR STORY"/>
//   - <EBlk id="hero.paragraph" defaultText="Custom apparel …" as="p" ...pass through jsx props/>
//   - <EImg id="about.image" defaultSrc="/nzcamp.jpg" alt="..." .../>
//   - <ELnk id="hero.buttons.primary" defaultText="START DESIGNING" defaultHref="/studio" .../>
//
// Every helper emits `data-nz-edit-id`, `data-nz-edit-type` and
// `data-nz-editable="1"` attributes so the live-edit overlay script can
// pick them up.  These attributes are inert on the public /  render — they
// only become active when the overlay script runs (which requires
// `?edit=1` + admin cookie, enforced server-side in page.js).
'use client'
import React, { createContext, useContext, useMemo } from 'react'

const Ctx = createContext({ overrides: {}, editMode: false })

export function HomeOverridesProvider({ overrides = {}, editMode = false, children }) {
  const value = useMemo(() => ({ overrides, editMode }), [overrides, editMode])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

// Get the raw override for a key.  Returns `undefined` if no override.
export function useOverrideRaw(id) {
  const { overrides } = useContext(Ctx)
  return overrides[id]
}

// Get an override value or fall back to the caller-supplied default.
export function useOverride(id, defaultValue) {
  const { overrides } = useContext(Ctx)
  const o = overrides[id]
  if (o == null || o.value == null) return defaultValue
  return o.value
}

export function useEditMode() {
  return useContext(Ctx).editMode
}

// A helper that wraps children in the editable data-attrs.  Callers control
// the rendered element type (`as` prop) to preserve semantics.
export function ETag({ id, type = 'text', as: As = 'span', children, ...rest }) {
  const editMode = useEditMode()
  return (
    <As data-nz-edit-id={id} data-nz-edit-type={type} data-nz-editable={editMode ? '1' : undefined} {...rest}>
      {children}
    </As>
  )
}

// Text: renders the override or default inside an inline element.  Use
// `as="p"` / `as="h1"` / etc. to change the wrapper.
export function ETxt({ id, defaultText = '', as: As = 'span', children, className, style }) {
  const value = useOverride(id, defaultText)
  const editMode = useEditMode()
  return (
    <As data-nz-edit-id={id} data-nz-edit-type="text" data-nz-editable={editMode ? '1' : undefined} className={className} style={style}>
      {value}
      {/* Optional passthrough children (e.g. inline <br/>) render AFTER the value */}
      {children}
    </As>
  )
}

// HTML: like ETxt but renders the value with dangerouslySetInnerHTML.  Only
// use for content that legitimately contains HTML (e.g. a rich text field).
export function EHtml({ id, defaultHtml = '', as: As = 'span', className, style }) {
  const value = useOverride(id, defaultHtml)
  const editMode = useEditMode()
  return (
    <As data-nz-edit-id={id} data-nz-edit-type="html" data-nz-editable={editMode ? '1' : undefined}
        className={className} style={style} dangerouslySetInnerHTML={{ __html: value || '' }}/>
  )
}

// Image: swap src / alt via overrides.  All other <img> props pass through.
export function EImg({ id, defaultSrc = '', defaultAlt = '', ...rest }) {
  const src = useOverride(`${id}.src`, defaultSrc)
  const alt = useOverride(`${id}.alt`, defaultAlt)
  const editMode = useEditMode()
  // We use plain <img> so the overlay works out-of-the-box.  Callers already
  // control loading strategy via the `loading` prop.
  return <img src={src} alt={alt} data-nz-edit-id={id} data-nz-edit-type="image" data-nz-editable={editMode ? '1' : undefined} {...rest}/>
}

// Link/Button: text + href overrides for a single anchor.  `as` lets you
// render <button> instead of <a> when needed.
export function ELnk({ id, defaultText = '', defaultHref = '#', as: As = 'a', className, style, target, rel, children, onClick, ...rest }) {
  const text = useOverride(`${id}.text`, defaultText)
  const href = useOverride(`${id}.href`, defaultHref)
  const editMode = useEditMode()
  return (
    <As
      href={href}
      onClick={editMode ? (e) => { e.preventDefault() } : onClick}
      className={className}
      style={style}
      target={target}
      rel={rel}
      data-nz-edit-id={id}
      data-nz-edit-type="link"
      data-nz-editable={editMode ? '1' : undefined}
      {...rest}>
      {children || text}
    </As>
  )
}
