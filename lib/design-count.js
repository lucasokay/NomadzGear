/**
 * Single source of truth for "how many design layers has the customer placed?".
 *
 * This lives in its own module on purpose. The deployment image used to carry a
 * build-time sed patch that deleted an inline arithmetic line from
 * app/studio/page.js and then failed to re-insert it, which produced a
 * "totalDesignCount is not defined" ReferenceError during static generation of
 * /studio. Keeping the arithmetic behind an imported helper means no single-line
 * text patch can silently remove it, and any future removal of the import is a
 * hard build error rather than a runtime crash.
 *
 * @param {unknown} frontLayers layers placed on the front of the product
 * @param {unknown} backLayers  layers placed on the back of the product
 * @returns {number} total layer count across both sides (0 when unset)
 */
export function getTotalDesignCount(frontLayers, backLayers) {
  const front = Array.isArray(frontLayers) ? frontLayers.length : 0
  const back = Array.isArray(backLayers) ? backLayers.length : 0
  return front + back
}

export default getTotalDesignCount
