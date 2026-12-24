import type { IconCorner, IconVariant } from "@oddy-ink/icons/engine";

/** One finished drawing, on its way from the UI to the canvas. */
export interface IconPayload {
  name: string;
  finish: IconVariant;
  corner: IconCorner;
  svg: string;
}

/** Sent with `parent.postMessage({ pluginMessage }, "*")`. */
export type UiMessage =
  | { type: "ready" }
  | { type: "insert"; icon: IconPayload }
  | { type: "save-settings"; settings: unknown }
  | { type: "import-test"; icons: IconPayload[] };

/** Sent with `figma.ui.postMessage()`. `settings` is whatever was stored, unchecked. */
export type MainMessage = { type: "init"; settings: unknown };

/** Layer name of an inserted icon. Frost has no Sharp form, so it never gets the suffix. */
export function layerName({ name, finish, corner }: Omit<IconPayload, "svg">): string {
  return `oddy/${name}/${finish}${corner === "sharp" && finish !== "frost" ? "-sharp" : ""}`;
}

const FINISHES: readonly unknown[] = ["outline", "filled", "duotone", "duo-stroke", "frost"];

export function isIconPayload(value: unknown): value is IconPayload {
  if (typeof value !== "object" || value === null) return false;
  const { name, finish, corner, svg } = value as Record<string, unknown>;
  return (
    typeof name === "string" &&
    /^[a-z0-9-]+$/.test(name) &&
    FINISHES.includes(finish) &&
    (corner === "rounded" || corner === "sharp") &&
    typeof svg === "string" &&
    svg.startsWith("<svg ")
  );
}
