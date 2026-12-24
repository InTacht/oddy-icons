/**
 * Figma's SVG import keeps Frost's clip path but drops its blur filter, so the
 * soft glow along the top edge arrives as a hard band. This puts the blur back
 * as a Figma layer blur on the same layer the filter was on.
 */

/** Every oddy icon is drawn on a 24 unit grid. */
const GRID = 24;

/** The blur's standard deviation in grid units, read from the drawing, or 0 when it has none. */
export function svgBlurDeviation(svg: string): number {
  const match = /<feGaussianBlur\b[^>]*\bstdDeviation="([0-9.]+)"/.exec(svg);
  const value = match ? Number(match[1]) : 0;
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** A Figma layer blur radius is about twice an SVG standard deviation, in canvas pixels. */
export function layerBlurRadius(deviation: number, iconWidth: number): number {
  return 2 * deviation * (iconWidth / GRID);
}

const isMask = (node: SceneNode) => "isMask" in node && node.isMask;

/**
 * Blurs what sits beside the clip path's mask, which is where the drawing had
 * its filter. Returns how many layers were blurred: 0 means the import did not
 * have the expected shape and the icon was left as Figma made it.
 */
export function restoreFrostBlur(icon: FrameNode, svg: string): number {
  const deviation = svgBlurDeviation(svg);
  if (!deviation) return 0;
  const radius = layerBlurRadius(deviation, icon.width);
  let blurred = 0;
  for (const group of icon.findAll(() => true)) {
    if (!("children" in group) || !group.children.some(isMask)) continue;
    for (const layer of group.children) {
      if (isMask(layer) || !("effects" in layer)) continue;
      if (layer.effects.some((effect) => effect.type === "LAYER_BLUR")) continue;
      layer.effects = [...layer.effects, { type: "LAYER_BLUR", radius, visible: true } as Effect];
      blurred++;
    }
  }
  return blurred;
}
