/**
 * The one place where repo scripts load the drawing engine.
 *
 * The paths are variables, so the scripts typecheck on a branch that does not
 * have the engine yet. Loading it there fails with a clear message instead.
 */
import type { IconLibraryIndex, IconRecord, RenderIconOptions } from "../packages/icons/src/types";

export interface Engine {
  parseIconDatasetBytes(bytes: Uint8Array): Promise<IconLibraryIndex>;
  renderIconSvg(icon: IconRecord, options?: RenderIconOptions): string;
  toSharpSvg(svg: string): string;
}

const ICONS_MODULE: string = "../packages/icons/src/icons";
const SHARP_MODULE: string = "../packages/icons/src/sharp";

export async function loadEngine(): Promise<Engine> {
  const [icons, sharp] = await Promise.all([import(ICONS_MODULE), import(SHARP_MODULE)]);
  const engine: Engine = {
    parseIconDatasetBytes: icons.parseIconDatasetBytes,
    renderIconSvg: icons.renderIconSvg,
    toSharpSvg: sharp.toSharpSvg,
  };
  for (const [name, value] of Object.entries(engine)) {
    if (typeof value !== "function") throw new Error(`The drawing engine does not export ${name}()`);
  }
  return engine;
}
