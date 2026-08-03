# Nomadz Gear · Visual Site Builder — Architecture & Roadmap

**Status**: Phase 1 complete · Phase 2 complete · Phase 3 next.
**Owner**: E1 (main agent), reviewed by Ashley.

---

## Product goal (updated)

Build a **fully visual website builder** comparable to Elementor, Webflow and
Framer.  The customer-facing website must be editable **entirely through visual
gestures** — click, drag, resize, type — not through JSON or code.

The JSON tree is an *internal implementation detail* only.  Once Phase 4 lands,
the JSON view is hidden from the normal editor and remains only as a
`?debug=1` developer surface for troubleshooting.

### Every editing action must be visual by Phase 6:

- **Drag & Drop canvas** — pull elements from the palette straight onto the
  page, drop between existing blocks, and see them appear immediately.
- **Visual element selection** — click any block on the canvas to select it,
  hover to preview, arrow keys to nudge, escape to deselect.
- **Click-to-edit text** — clicking a Heading or Paragraph immediately turns
  it into an inline contenteditable field; formatting toolbar appears above.
- **Visual resize handles** — drag corner/edge handles on Image, Container,
  Section, Spacer, Divider to resize live, with snapping to design tokens.
- **Spacing controls** — visual padding/margin box (Chrome DevTools-style)
  with drag-to-adjust; also numeric input.
- **Typography controls** — font family picker (Google + uploaded), weight,
  size, letter-spacing, line-height sliders, colour picker.
- **Header Builder** — dedicated visual editor for the global header (logo
  placement, menu, cart icon, announcement bar) with reusable header templates.
- **Footer Builder** — dedicated visual editor for the global footer with
  columns, links, newsletter, social, payment icons, copyright.
- **Responsive breakpoints** — desktop / tablet / mobile toolbar; every
  visual style can be overridden per breakpoint; hide/show per breakpoint.
- **Navigator panel** — full tree of every block on the page with drag-to-reparent,
  rename, and multi-select for bulk operations.
- **Layers panel** — flat z-index-sorted list within each Section with lock
  and hide toggles (like Photoshop layers).
- **Assets panel** — media library sidebar showing uploaded images, videos,
  SVGs, fonts; drag-drop from panel into any Image/Video block.
- **Templates** — a gallery of ready-to-use sections and full-page layouts
  the admin can drop into any page in one click.
- **Real-time preview** — canvas updates within 100 ms of any inspector change
  or drag operation; no manual "refresh preview" button anywhere in the
  primary editing flow.
- **Undo / Redo** — full history stack (200 steps) with Cmd/Ctrl-Z / Shift+Z.
- **Keyboard shortcuts** — copy/paste blocks, duplicate, delete, wrap-in-container,
  breakpoint switch, save, publish (all documented in a `?` overlay).
- **Global Design System** — one control panel for site-wide colours,
  typography, spacing, radii, shadows; every block reads from these tokens.
- **Theme Builder** — save the current design system + header + footer as a
  reusable Theme; duplicate, preview, publish; ship holiday/campaign themes.
- **Elementor-style inspector** — a right sidebar with grouped tabs
  (Content / Style / Advanced), each panel visually rich (sliders, colour
  swatches, alignment icons, dropdowns) with live preview.

### Success criterion (Phase 12)

Ashley can rebuild **any customer-facing page** — homepage, product page,
landing page — from scratch or from a template, without touching JSON or
code, in the same amount of time it would take on Elementor or Webflow.

---

## Non-negotiable safety rules

1. **Never modify existing collections** (`orders`, `customers`, `shop_products`,
   `email_messages`, `shipping_quotes`, …). Builder gets its OWN collections,
   prefixed `builder_*`.
2. **Never route around Stripe / EasyPost / Shippo / SMTP / auth.** The Builder
   is a read-only *consumer* of product & inventory data via existing APIs;
   it never writes to them.
3. **Never expose server secrets client-side.** `STRIPE_SECRET_KEY`,
   `SHIPPO_API_KEY`, `SMTP_PASS`, `IMAP_PASS`, `CLOUDINARY_API_SECRET` may only
   be read on the server.
4. **Feature-flagged everywhere.** `SITE_BUILDER_ENABLED` env → default `false`
   in production, `true` in preview.  A production deploy without the env var
   must render nothing new.
5. **Publish is explicit.** Draft & Published are two different documents
   (`revisionId` link).  No auto-publish, no auto-migrate of `/`, `/shop`,
   `/checkout` until Phase 12 opt-in.

---

## Data model

Prefix all collections with `builder_`.

### `builder_pages`
```
{
  id (uuid), title, slug, route ('/site/adventure-2026' | '/' if opted-in),
  status ('draft' | 'published' | 'archived'),
  publishedRevisionId (uuid | null),   // Foreign key to builder_revisions
  draftRevisionId (uuid | null),
  seo: { title, description, ogImage, canonical, noindex, structuredData },
  createdBy, createdAt, updatedAt, publishedAt
}
```

### `builder_revisions`  (append-only)
```
{
  id (uuid), pageId (uuid), version (int),
  tree: BlockNode,        // root Section with nested children
  themeSnapshot: {...},   // resolved theme at time of publish
  createdBy, createdAt, note
}
```

### `builder_themes`  (global design system)
```
{
  id (uuid), name, isActive: boolean,
  tokens: {
    colors: { primary, secondary, accent, background, text, muted, ... },
    typography: { headingFont, bodyFont, buttonFont, scale: {h1,h2,h3,body,caption} },
    spacing: { xs, sm, md, lg, xl, 2xl },
    radius: { sm, md, lg, full },
    shadow: { sm, md, lg },
    breakpoints: { tablet: 768, desktop: 1024, wide: 1440 },
    containerMaxWidth: 1200
  },
  createdAt, updatedAt
}
```

### `builder_media`, `builder_globals`, `builder_templates`

See docs/SITE_BUILDER_SCHEMA.md (added in Phase 6) for full field lists.

---

## Block tree schema

```
BlockNode = {
  id: uuid,
  type: 'section' | 'container' | 'columns' | 'heading' | 'text' | 'button' | 'image' | 'spacer' | 'divider' | 'html' | 'product_grid' | ...,
  props: {                    // block-specific, validated by Zod schema per type
    // e.g. for heading: { text, level (1-6), align, color }
  },
  responsive: {                // per-breakpoint overrides
    desktop: { ... },
    tablet:  { ... },
    mobile:  { ... }
  },
  visibility: { desktop: true, tablet: true, mobile: true },
  animation: { type: 'none'|'fadeIn'|... , delay, duration } | null,
  children: BlockNode[]
}
```

---

## Rendering pipeline

1. Public request to `/site/[slug]` hits an SSR page that loads the published
   revision, resolves the active theme, and calls `renderBlockTree(tree, theme)`.
2. `renderBlockTree` is a pure server function returning React nodes.
3. `<head>` injects: SEO meta, theme CSS variables, structured data.
4. Result: fully static HTML; no client-side layout thrash.

## Editor pipeline

- Editor at `/admin/site-builder/[pageId]`.
- **Canvas** is an iframe pointing at `/site/[slug]?preview=1&pageId=<id>&t=<ts>`.
  In preview mode the iframe renderer wraps every block with `data-block-id`
  outlines and posts click events back to the editor over `postMessage`.
- **Palette** on the left; **Inspector** on the right.
- Every inspector change or drag mutates the local tree, triggers a debounced
  auto-save (900 ms), and re-renders the iframe on the next tick.
- Publish copies `draftRevisionId → publishedRevisionId` atomically.

---

## Phase status

| Phase | Scope | Status |
|---|---|---|
| **1** | Foundation · DB collections, feature flag, block registry, SSR renderer, page CRUD API, admin list, public `/site/[slug]` route | ✅ Done |
| **2** | Block palette + click-to-select inspector + auto-save + device toolbar + layers panel + revision history | ✅ Done |
| **3** | Drag & drop (@dnd-kit) canvas + reorder + wrap-in-container + resize handles for Image/Section/Spacer/Divider | 🚧 Next |
| **4** | Inline click-to-edit text (contenteditable + formatting toolbar); JSON view moves to `?debug=1` only | Queued |
| **5** | Responsive breakpoint overrides (per-property desktop/tablet/mobile values, style resolver in renderer) | Queued |
| **6** | Global Design System · theme tokens editor + CSS variable injection + Theme Builder (duplicate/publish themes) | Queued |
| **7** | Header Builder + Footer Builder (dedicated visual editors for `builder_globals` header/footer, slot injection into existing pages when opted in) | Queued |
| **8** | Product Grid, Product Carousel, Collections blocks (READ-ONLY from existing product API); Newsletter, FAQ, Testimonials, Icon, HTML blocks | Queued |
| **9** | Templates gallery · pre-built sections & pages the admin drops in with one click | Queued |
| **10** | Undo/Redo (200-step history) + keyboard shortcuts + copy/paste blocks + wrap-in-container command | Queued |
| **11** | Assets Panel · media library sidebar with drag-drop into Image blocks, folders, alt-text editor, unused-media detection | Queued |
| **12** | Migration · import existing `/`, `/shop`, `/product/[slug]` into Builder pages so their layout is fully visual too; role-based permissions; import/export packs | Queued |
| **13** | AI Draft Assistant (OpenAI drafts blocks, admin approves before publish) | Later |

---

## Completed in Phase 1

- ✅ Architecture plan doc (this file)
- ✅ Feature flag utility (`lib/site-builder/feature-flag.js`)
- ✅ Block registry with 8 blocks (Section, Container, Heading, Text, Button,
  Image, Spacer, Divider) + Zod-lite prop sanitizer
- ✅ SSR renderer (`lib/site-builder/renderer.jsx`)
- ✅ Mongo data access layer (`lib/site-builder/store.js`)
- ✅ Admin CRUD API (`/api/admin/builder/*`)
- ✅ Admin `/admin/site-builder` list page + create/duplicate/delete
- ✅ Public `/site/[slug]` renderer (published-only, 404 for others)
- ✅ Preview mode for admins
- ✅ Revision history (append-only) + restore
- ✅ Zero impact on existing pages

## Completed in Phase 2

- ✅ Block palette (grid of 8 block types with icons — click to add)
- ✅ Layers panel (mini-tree of the page structure)
- ✅ Elementor-style Inspector (right sidebar) with typed inputs per block
  (heading text/level/align/colour/size, button label/URL/variant/size,
  image URL/alt/dimensions, etc.)
- ✅ Click-to-select on the canvas (iframe outlines + postMessage protocol)
- ✅ Device toolbar (desktop / tablet / mobile canvas widths — 100% / 768 / 390)
- ✅ Auto-save (900 ms debounce) with "Saving…" / "Saved" indicator
- ✅ Move up / move down / duplicate / delete block from Inspector
- ✅ Visibility toggles per breakpoint from Inspector
- ✅ Revision history panel (collapsible)
- ✅ JSON view removed from primary editor (returns only via `?debug=1` in Phase 4)

## Coming in Phase 3 (next session)

- Full drag & drop from palette to canvas (@dnd-kit)
- Drag existing blocks up/down/into containers to reorder & reparent
- Visual resize handles on Image, Section, Spacer, Divider
- Drag-drop indicators in the iframe (green insertion line)
- Multi-select with shift-click
- Wrap-in-container quick action
