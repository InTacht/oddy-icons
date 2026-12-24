import {
  frostPair,
  renderIconSvg,
  type IconRecord,
  type IconVariant,
  type RenderIconOptions,
} from "@oddy-ink/icons/engine";
import type { IconPayload } from "./messages";
import { isHexColor, type Settings } from "./settings";

/** `hsl(220 100% 52%)`, as the engine writes it, to `#RRGGBB`. Hex passes through. */
function toHex(color: string): string {
  const m = color.match(/^hsl\((\d+) (\d+)% (\d+)%\)$/);
  if (!m && isHexColor(color)) return color.toUpperCase();
  if (!m) throw new Error(`Unexpected colour from the engine: ${color}`);
  const [h, s, l] = [Number(m[1]), Number(m[2]) / 100, Number(m[3]) / 100];
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const value = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`.toUpperCase();
}

/**
 * Plate and face for one chosen Frost colour. The engine describes colours other
 * than its swatches as `hsl(...)`, which not every SVG importer reads, so the
 * plugin always passes hex.
 */
export function frostHexPair(color: string): { plate: string; face: string } {
  if (!isHexColor(color)) throw new TypeError("Expected a colour such as #0B5CFF");
  const [plate, face] = frostPair(color);
  return { plate: toHex(plate), face: toHex(face) };
}

/** Engine options for the current settings. `forExport` keeps `currentColor` out of the SVG. */
export function renderOptions(settings: Settings): RenderIconOptions {
  const { finish, corner, size, strokeWidth, lineColor, frostColor } = settings;
  if (!isHexColor(lineColor)) throw new TypeError("Expected a colour such as #0B5CFF");
  if (!Number.isFinite(size) || !Number.isFinite(strokeWidth)) throw new TypeError("Expected a number");
  if (finish === "frost") {
    const pair = frostHexPair(frostColor);
    return { style: finish, size, color: pair.plate, ...pair, forExport: true };
  }
  return { style: finish, corner, size, strokeWidth, color: lineColor, forExport: true };
}

/** Draws one icon for the canvas. Throws when Frost is asked of an icon without it. */
export function drawIcon(icon: IconRecord, settings: Settings): IconPayload {
  const { finish, corner } = settings;
  if (finish === "frost" && !icon.hasFrost) throw new Error(`${icon.name} has no Frost`);
  return { name: icon.name, finish, corner, svg: renderIconSvg(icon, renderOptions(settings)) };
}

/**
 * The drawing used by the import test. Its line finishes use masks, a mask inside
 * a mask and a clip path; its Frost has a clear glow along the top edge.
 */
export const IMPORT_TEST_ICON = "wallet";

const LINE_FINISHES: readonly IconVariant[] = ["outline", "filled", "duotone", "duo-stroke"];

/** Frost and the four Rounded finishes, then the four Sharp ones. */
export function drawImportTest(icon: IconRecord, settings: Settings): IconPayload[] {
  const draw = (finish: IconVariant, corner: Settings["corner"]) =>
    drawIcon(icon, { ...settings, finish, corner, size: 128 });
  return [
    draw("frost", "rounded"),
    ...LINE_FINISHES.map((finish) => draw(finish, "rounded")),
    ...LINE_FINISHES.map((finish) => draw(finish, "sharp")),
  ];
}
