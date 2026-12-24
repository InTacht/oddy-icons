import { SIZE_PRESETS, STROKE_WEIGHTS, type IconCorner, type IconVariant } from "@oddy-ink/icons/engine";

export interface Settings {
  category: string;
  finish: IconVariant;
  corner: IconCorner;
  strokeWidth: number;
  size: number;
  /** Colour of the four line finishes, as `#RRGGBB`. */
  lineColor: string;
  /** Rear plate of Frost, as `#RRGGBB`. The front face is worked out from it. */
  frostColor: string;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  category: "All",
  finish: "outline",
  corner: "rounded",
  strokeWidth: 1.25,
  size: 24,
  lineColor: "#000000",
  frostColor: "#0B5CFF",
};

const FINISHES: readonly IconVariant[] = ["outline", "filled", "duotone", "duo-stroke", "frost"];
const CORNERS: readonly IconCorner[] = ["rounded", "sharp"];

/** The engine writes colours into the SVG unescaped, so nothing else may reach it. */
export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

/** Reads what someone typed: `0b5cff`, `#0B5CFF` or `#05f`. Null when it is not a colour. */
export function parseHexInput(text: string): string | null {
  const digits = text.trim().replace(/^#/, "");
  const long = /^[0-9a-f]{3}$/i.test(digits) ? [...digits].map((c) => c + c).join("") : digits;
  const hex = `#${long.toUpperCase()}`;
  return isHexColor(hex) ? hex : null;
}

/** Keeps every valid value of `input` and replaces the rest with defaults. */
export function normaliseSettings(
  input: unknown,
  categories: readonly string[],
  frostEnabled: boolean,
): Settings {
  const given = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const oneOf = <T>(value: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.includes(value as T) ? (value as T) : fallback;
  const hex = (value: unknown, fallback: string) => (isHexColor(value) ? value.toUpperCase() : fallback);
  const d = DEFAULT_SETTINGS;
  return {
    category: oneOf(given.category, categories, d.category),
    finish: oneOf(given.finish, frostEnabled ? FINISHES : FINISHES.filter((f) => f !== "frost"), d.finish),
    corner: oneOf(given.corner, CORNERS, d.corner),
    strokeWidth: oneOf<number>(given.strokeWidth, STROKE_WEIGHTS, d.strokeWidth),
    size: oneOf<number>(given.size, SIZE_PRESETS, d.size),
    lineColor: hex(given.lineColor, d.lineColor),
    frostColor: hex(given.frostColor, d.frostColor),
  };
}
