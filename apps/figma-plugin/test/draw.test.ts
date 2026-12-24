import { describe, expect, test } from "bun:test";
import { FROST_SWATCHES, renderIconSvg, type RenderIconOptions } from "@oddy-ink/icons/engine";
import { drawIcon, drawImportTest, frostHexPair, IMPORT_TEST_ICON } from "../src/draw";
import { isIconPayload, layerName } from "../src/messages";
import { DEFAULT_SETTINGS, normaliseSettings, parseHexInput, type Settings } from "../src/settings";
import { icon, library } from "./library";

const draw = (name: string, settings: Partial<Settings>) =>
  drawIcon(icon(name), { ...DEFAULT_SETTINGS, ...settings }).svg;
const engine = (name: string, options: RenderIconOptions) => renderIconSvg(icon(name), options);

describe("drawing", () => {
  test("is byte-identical to the engine for the four line finishes, Rounded and Sharp", () => {
    for (const finish of ["outline", "filled", "duotone", "duo-stroke"] as const) {
      for (const corner of ["rounded", "sharp"] as const) {
        expect(draw("wallet", { finish, corner, size: 48, strokeWidth: 1.75, lineColor: "#E5484D" })).toBe(
          engine("wallet", { style: finish, corner, size: 48, strokeWidth: 1.75, color: "#E5484D", forExport: true }),
        );
      }
    }
  });

  test("is byte-identical to the engine for Frost", () => {
    expect(draw("wallet", { finish: "frost", size: 32 })).toBe(
      engine("wallet", { style: "frost", size: 32, color: "#0B5CFF", forExport: true }),
    );
  });

  test("Frost swatches keep the engine's exact pairs", () => {
    for (const [, plate, face] of FROST_SWATCHES) expect(frostHexPair(plate)).toEqual({ plate, face });
  });

  test("other Frost colours are the engine's pair, written as hex", () => {
    // The engine gives hsl(120 100% 42%) and hsl(120 100% 80%) for pure green.
    expect(frostHexPair("#00FF00")).toEqual({ plate: "#00D600", face: "#99FF99" });
    expect(draw("wallet", { finish: "frost", frostColor: "#00FF00" })).not.toContain("hsl");
  });

  test("never leaves currentColor or page-only attributes in the SVG", () => {
    for (const { svg } of drawImportTest(icon(IMPORT_TEST_ICON), DEFAULT_SETTINGS)) {
      expect(svg).not.toMatch(/currentColor|class="gi"|aria-hidden/);
    }
  });

  test("refuses anything that is not a six-digit hex colour", () => {
    for (const bad of ['red" onload="alert(1)', "red", "#05F", "#0B5CFF ", "#0B5CFF\n", ""]) {
      expect(() => draw("wallet", { lineColor: bad })).toThrow(TypeError);
      expect(() => draw("wallet", { finish: "frost", frostColor: bad })).toThrow(TypeError);
    }
    expect(() => draw("wallet", { size: '1" x="' as unknown as number })).toThrow(TypeError);
  });

  test("refuses Frost for an icon without it", () => {
    const plain = library.raw.D.findIndex((_, i) => !library.hasFrost(i));
    expect(() => draw(library.getRecord(plain).name, { finish: "frost" })).toThrow();
  });

  test("the import test is Frost, four Rounded and four Sharp drawings", () => {
    expect(drawImportTest(icon(IMPORT_TEST_ICON), DEFAULT_SETTINGS).map(layerName)).toEqual([
      "oddy/wallet/frost",
      "oddy/wallet/outline",
      "oddy/wallet/filled",
      "oddy/wallet/duotone",
      "oddy/wallet/duo-stroke",
      "oddy/wallet/outline-sharp",
      "oddy/wallet/filled-sharp",
      "oddy/wallet/duotone-sharp",
      "oddy/wallet/duo-stroke-sharp",
    ]);
  });
});

describe("settings", () => {
  const normalise = (input: unknown, frost = true) => normaliseSettings(input, library.categories, frost);

  test("anything unreadable becomes the defaults", () => {
    for (const bad of [null, undefined, 3, "x", []]) expect(normalise(bad)).toEqual(DEFAULT_SETTINGS);
  });

  test("keeps valid values and replaces only the invalid ones", () => {
    expect(
      normalise({ category: "Nope", finish: "duotone", corner: "sharp", strokeWidth: 9, size: 48, lineColor: "red", frostColor: "#ff6400" }),
    ).toEqual({ ...DEFAULT_SETTINGS, finish: "duotone", corner: "sharp", size: 48, frostColor: "#FF6400" });
  });

  test("a stored Frost finish falls back to Outline while Frost is switched off", () => {
    expect(normalise({ finish: "frost" }, true).finish).toBe("frost");
    expect(normalise({ finish: "frost" }, false).finish).toBe("outline");
  });

  test("reads typed colours", () => {
    expect(parseHexInput(" 0b5cff ")).toBe("#0B5CFF");
    expect(parseHexInput("#05f")).toBe("#0055FF");
    for (const bad of ["", "#", "blue", "#12345", "#1234567"]) expect(parseHexInput(bad)).toBeNull();
  });
});

describe("messages", () => {
  test("names layers, and never calls Frost sharp", () => {
    expect(layerName({ name: "wallet", finish: "duo-stroke", corner: "rounded" })).toBe("oddy/wallet/duo-stroke");
    expect(layerName({ name: "wallet", finish: "frost", corner: "sharp" })).toBe("oddy/wallet/frost");
  });

  test("recognises an icon and nothing else", () => {
    const good = drawIcon(icon("wallet"), DEFAULT_SETTINGS);
    expect(isIconPayload(good)).toBe(true);
    for (const bad of [null, "x", {}, { ...good, name: "a/b" }, { ...good, finish: "x" }, { ...good, svg: 1 }]) {
      expect(isIconPayload(bad)).toBe(false);
    }
  });
});
