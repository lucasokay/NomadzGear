# Nomadz Gear · Visual Site Builder — Architecture Plan

**Status**: Phase 1 (Foundation) — in progress.
**Owner**: E1 (main agent), reviewed by Ashley.

## Non-negotiable safety rules

1. **Never modify existing collections** (`orders`, `customers`, `shop_products`, `email_messages`, `shipping_quotes`, …). Builder gets its OWN collections, prefixed `builder_*`.
2. **Never route around Stripe / EasyPost / SMTP / auth.** The Builder is a read-only *consumer* of product & inventory data via existing APIs; it never writes to them.
3. **Never expose server secrets client-side.** `STRIPE_SECRET_KEY`, `SHIPPO_API_KEY`, `SMTP_PASS`, `IMAP_PASS`, `CLOUDINARY_API_SECRET` may only be read on the server.
4. **Feature-flagged everywhere.**  `SITE_BUILDER_ENABLED` env → default `false` in production, `true` in preview.  A production deploy without the env var must render nothing new.
5. **Publish is explicit.** Draft & Published are two different documents (`revisionId` link).  No auto-publish, no auto-migrate of `/`, `/shop`, `/checkout`.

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

### `builder_themes` (global design system)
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

### `builder_media`
```
{
  id (uuid), url (Cloudinary secure_url), publicId,
  format, width, height, bytes, folder, alt,
  createdBy, createdAt
}
```

### `builder_globals` (shared header/footer/blocks)
```
{
  id (uuid), key ('header_default' | 'footer_default' | ...),
  tree: BlockNode, status, ...
}
```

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

## Rendering pipeline

1. Public request to `/site/[slug]` hits an SSR page that:
   - Loads `builder_pages` by slug where `status='published'`.
   - Loads referenced revision from `builder_revisions.id = publishedRevisionId`.
   - Loads the active theme (or the theme snapshot inside the revision — snapshot wins).
2. `renderBlockTree(tree, theme)` — pure server function, returns React nodes.
3. Head inject: SEO meta, theme CSS variables, structured data.
4. Result: fully static HTML; no client-side layout thrash.

## Editor pipeline (Phase 2+)

- Editor at `/admin/site-builder/[pageId]/edit`.
- Canvas is an iframe pointing at `/site/[slug]?edit=1&token=<hmac>` — the token unlocks a set of `data-block-id` outlines on each block so the parent can hit-test clicks.
- postMessage protocol between editor shell & canvas: `SELECT`, `HOVER`, `UPDATE_PROPS`, `RELOAD`.
- Every edit writes to the *draft* revision only. Publish is a single button that copies `draftRevisionId → publishedRevisionId`.

## Phase 1 (this session)

- ✅ Plan doc
- ✅ Feature flag utility
- ✅ Block registry (Section, Heading, Text, Image, Button, Spacer, Divider) with Zod-lite validation
- ✅ SSR renderer
- ✅ CRUD API for pages / revisions / media
- ✅ Admin sidebar entry `Site Builder`
- ✅ Admin list page (create / duplicate / delete draft pages)
- ✅ Public `/site/[slug]` renders published pages
- ✅ Basic JSON-edit editor stub (real drag & drop in Phase 3)
- ✅ Zero impact on existing pages when flag is off

## Later phases

See top of file for phase list.
