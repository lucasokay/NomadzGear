// Nomadz Gear · Shipping label normalizer.
// Takes any PDF URL that Shippo hands back (which can be Letter/A4/4x6,
// portrait/landscape) and returns a server-generated 4"×6" thermal-printer
// PDF (288 × 432 points) that is ALWAYS upright, centred, no clipping,
// with vector text + barcodes preserved (no rasterisation).
//
// Two rotation cases we normalise:
//   • Landscape source (srcW > srcH) — rotate 90° CW so content is upright.
//   • Portrait Letter (612×792) / A4 (595×842) — Shippo places a 6"×4"
//     landscape label onto the top of a portrait page, so we treat these
//     sources like landscape and rotate 90° CW as well.
//   • Portrait 4x6 (≈288×432) or portrait content — leave as-is.

import { PDFDocument, degrees } from 'pdf-lib'

const TARGET_W = 288 // 4in × 72pt/in
const TARGET_H = 432 // 6in × 72pt/in

function classifySource(w, h) {
  const isLandscape      = w > h
  const isLetterPortrait = Math.abs(w - 612) < 5 && Math.abs(h - 792) < 5
  const isA4Portrait     = Math.abs(w - 595) < 5 && Math.abs(h - 842) < 5
  // Letter / A4 portrait pages from Shippo hold a landscape 6×4 label.
  return { isLandscape, needsRotate: isLandscape || isLetterPortrait || isA4Portrait }
}

export async function normalizeShippoLabelToThermal(labelUrl) {
  if (!labelUrl) throw new Error('normalizeShippoLabelToThermal: labelUrl is required')

  const res = await fetch(labelUrl, { cache: 'no-store' })
  if (!res.ok) throw new Error(`Failed to download source label (${res.status})`)
  const contentType = res.headers.get('content-type') || ''
  if (!contentType.toLowerCase().includes('pdf')) {
    const bytes = new Uint8Array(await res.arrayBuffer())
    return wrapRawImageInto4x6(bytes, contentType)
  }
  const srcBytes = new Uint8Array(await res.arrayBuffer())
  const srcDoc = await PDFDocument.load(srcBytes, { updateMetadata: false })
  const srcPage = srcDoc.getPage(0)

  const rawSize = srcPage.getSize()
  const rot = srcPage.getRotation().angle % 360
  const rotated = rot === 90 || rot === 270
  const srcW = rotated ? rawSize.height : rawSize.width
  const srcH = rotated ? rawSize.width  : rawSize.height

  const { needsRotate } = classifySource(srcW, srcH)

  const targetDoc = await PDFDocument.create()
  targetDoc.setTitle('Nomadz Gear · 4x6 Thermal Label')
  targetDoc.setCreator('nomadzgear.com — Manual Shipping Label')
  targetDoc.setProducer('pdf-lib + Shippo')
  const page = targetDoc.addPage([TARGET_W, TARGET_H])
  const embedded = await targetDoc.embedPage(srcPage)

  const MARGIN = 4
  const availW = TARGET_W - MARGIN * 2
  const availH = TARGET_H - MARGIN * 2

  // Dimensions of the content AFTER any rotation
  const contentW = needsRotate ? srcH : srcW
  const contentH = needsRotate ? srcW : srcH
  const scale    = Math.min(availW / contentW, availH / contentH)
  const finalW   = contentW * scale
  const finalH   = contentH * scale
  const offsetX  = (TARGET_W - finalW) / 2
  const offsetY  = (TARGET_H - finalH) / 2

  if (needsRotate) {
    // 90° counter-clockwise rotation in pdf-lib's math convention.  This
    // is what produces upright output when the Shippo label is a landscape
    // 6"×4" placed on a portrait Letter/A4 page (top of page becomes the
    // right edge of the thermal print).  pdf-lib rotates around (x, y);
    // for CCW rotation the drawn origin has to be moved to the right
    // edge of the target box so the rotated content aligns bottom-left
    // at (offsetX, offsetY).
    page.drawPage(embedded, {
      x: offsetX + finalW,
      y: offsetY,
      xScale: scale,
      yScale: scale,
      rotate: degrees(90),
    })
  } else {
    page.drawPage(embedded, {
      x: offsetX,
      y: offsetY,
      xScale: scale,
      yScale: scale,
    })
  }

  return await targetDoc.save({ useObjectStreams: false })
}

async function wrapRawImageInto4x6(bytes, contentType) {
  const doc = await PDFDocument.create()
  const page = doc.addPage([TARGET_W, TARGET_H])
  const img = /png/i.test(contentType) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
  const { needsRotate } = classifySource(img.width, img.height)
  const contentW = needsRotate ? img.height : img.width
  const contentH = needsRotate ? img.width  : img.height
  const scale = Math.min((TARGET_W - 8) / contentW, (TARGET_H - 8) / contentH)
  const finalW = contentW * scale
  const finalH = contentH * scale
  const offsetX = (TARGET_W - finalW) / 2
  const offsetY = (TARGET_H - finalH) / 2
  if (needsRotate) {
    page.drawImage(img, {
      x: offsetX + finalW,
      y: offsetY,
      width: img.width * scale,
      height: img.height * scale,
      rotate: degrees(90),
    })
  } else {
    page.drawImage(img, { x: offsetX, y: offsetY, width: finalW, height: finalH })
  }
  return await doc.save({ useObjectStreams: false })
}

export async function inspectThermalPdf(bytes) {
  const doc = await PDFDocument.load(bytes)
  const pages = doc.getPages()
  return {
    pageCount: pages.length,
    width: pages[0]?.getWidth() || 0,
    height: pages[0]?.getHeight() || 0,
  }
}
