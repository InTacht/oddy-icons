/**
 * Entry file of `@oddy-ink/icons/engine`: load the data file, search it, draw SVG
 * and square corners. The build bundles this into one module with no imports.
 */
export {
  DEFAULT_STROKE_WEIGHT,
  FROST_SWATCHES,
  ICON_STYLES,
  LINE_SWATCHES,
  SIZE_PRESETS,
  STROKE_WEIGHTS,
  buildIconIndex,
  filterIconIndicesCore,
  frostPair,
  parseIconDatasetBytes,
  renderIconBody,
  renderIconSvg,
  toStyleKey,
  toVariant,
} from "./icons";
export { Sharp, sharpBody, sharpPath, sharpRootAttrs, toSharpSvg } from "./sharp";
export type * from "./types";
