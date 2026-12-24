import { describe, expect, test } from "bun:test";
import { parseIconDatasetBytes, renderIconBody, renderIconSvg } from "./icons";
import { toSharpSvg } from "./sharp";
import type { IconStyleKey } from "./types";

const library = await parseIconDatasetBytes(
  await Bun.file(new URL("../../../data/source.bin.gz", import.meta.url)).bytes(),
);
const LINE: IconStyleKey[] = ["linear", "filled", "duotone", "duostroke"];

describe("corner option", () => {
  test("sharp equals the Sharp transform of the Rounded drawing, for every line variant", () => {
    let compared = 0;
    const bad: string[] = [];
    for (let i = 0; i < library.totalBase; i++) {
      const d = library.getRecord(i);
      for (const style of LINE) {
        const viaOption = renderIconSvg(d, { style, corner: "sharp" });
        const viaTransform = toSharpSvg(renderIconSvg(d, { style }));
        if (viaOption !== viaTransform && bad.length < 5) bad.push(`${d.name}/${style}`);
        compared++;
      }
    }
    expect(bad).toEqual([]);
    expect(compared).toBe(library.totalBase * 4);
  });

  test("Frost ignores the corner option", () => {
    let frost = 0;
    for (let i = 0; i < library.totalBase; i++) {
      if (!library.hasFrost(i)) continue;
      const d = library.getRecord(i);
      expect(renderIconSvg(d, { style: "frost", corner: "sharp" })).toBe(renderIconSvg(d, { style: "frost" }));
      frost++;
    }
    expect(frost).toBe(library.totalFrost);
  });

  test("sharp changes the root line caps and joins", () => {
    const d = library.getRecord(library.nameToIndex.get("wallet")!);
    const { attrs } = renderIconBody(d, { corner: "sharp" });
    expect(attrs["stroke-linecap"]).toBe("square");
    expect(attrs["stroke-linejoin"]).toBe("miter");
    expect(renderIconBody(d).attrs["stroke-linecap"]).toBe("round");
  });
});
